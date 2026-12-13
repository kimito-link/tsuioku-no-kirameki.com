import { describe, it, expect } from 'vitest';
import {
  applyFollowEntriesToBag,
  applyResolvedProfilesToBag,
  createProfileCacheChainWriter
} from './profileCacheChainWriter.js';
import {
  KEY_COMMENTER_FOLLOW_CACHE,
  KEY_PROFILE_RESOLVE_STATE,
  KEY_USER_COMMENT_PROFILE_CACHE
} from './storageKeys.js';
import {
  normalizeUserCommentProfileMap,
  upsertUserCommentProfileFromEntry
} from './userCommentProfileCache.js';

const P = KEY_USER_COMMENT_PROFILE_CACHE;
const av = (uid) => `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/0/${uid}.jpg`;

/** get/set のたびに一度 macrotask へ譲る、chrome.storage.local 相当の非同期ストア。 */
function makeYieldingStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return {
    data,
    /** @param {string[]} keys */
    get: async (keys) => {
      await tick();
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await tick();
      Object.assign(data, structuredClone(items));
    }
  };
}

/** content-entry の persistCommentRowsChain と同じ形の直列チェーン。 */
function makeChain() {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  return {
    /** @type {<T>(job: () => Promise<T>) => Promise<T>} */
    enqueue(job) {
      const run = tail.then(job);
      tail = run.catch(() => {});
      return /** @type {any} */ (run);
    }
  };
}

/** コメント記録(persistCommentRowsImpl)が記録チェーンの中でやる、地図の読み直し→足す→書く。 */
function persistUpsert(store, chain, entry) {
  return chain.enqueue(async () => {
    const bag = await store.get([P]);
    const map = normalizeUserCommentProfileMap(bag[P]);
    upsertUserCommentProfileFromEntry(map, entry, {});
    await store.set({ [P]: map });
  });
}

const nick = (store, uid) => /** @type {any} */ (store.data[P])?.[uid]?.nickname;
const avatar = (store, uid) => /** @type {any} */ (store.data[P])?.[uid]?.avatarUrl;

describe('createProfileCacheChainWriter', () => {
  it('視聴者入室が立て続けに来ても、全員の名前が残る', async () => {
    const store = makeYieldingStore();
    const w = createProfileCacheChainWriter({ ...store, enqueue: makeChain().enqueue });
    await Promise.all(
      ['1', '2', '3'].map((uid) => w.upsertProfiles([{ userId: uid, nickname: `U${uid}` }], {}))
    );
    expect(['1', '2', '3'].map((u) => nick(store, u))).toEqual(['U1', 'U2', 'U3']);
  });

  it('入室とコメント記録が同時でも、どちらの名前も消えない', async () => {
    const store = makeYieldingStore();
    const chain = makeChain();
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    await Promise.all([
      persistUpsert(store, chain, { userId: '10', nickname: 'コメントした人' }),
      w.upsertProfiles([{ userId: '20', nickname: '入室した人' }], {}),
      persistUpsert(store, chain, { userId: '30', nickname: 'もう一人' })
    ]);
    expect([nick(store, '10'), nick(store, '20'), nick(store, '30')]).toEqual([
      'コメントした人',
      '入室した人',
      'もう一人'
    ]);
  });

  it('プロフィール解決の通信中にコメント記録が覚えたアイコンを、解決の書き込みで消さない', async () => {
    const store = makeYieldingStore();
    const chain = makeChain();
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    // 解決は通信の前に地図を読んでいた(旧実装はこの古い地図を書き戻していた)。
    await store.get([P]);
    // 通信の間に、コメント記録が別の人のアイコンを覚える。
    await persistUpsert(store, chain, { userId: '77', nickname: 'あとから来た人', avatarUrl: av(77) });
    // 通信が終わって解決結果を書く。
    await w.rmw([P, KEY_COMMENTER_FOLLOW_CACHE, KEY_PROFILE_RESOLVE_STATE], (bag) =>
      applyResolvedProfilesToBag(bag, {
        results: [
          { uid: '55', status: 200, at: Date.now(), profile: { userId: '55', nickname: '解決した人', avatarUrl: av(55) } }
        ],
        ctx: {},
        now: Date.now()
      })
    );
    expect(avatar(store, '77')).toBe(av(77));
    expect(avatar(store, '55')).toBe(av(55));
    expect(/** @type {any} */ (store.data[KEY_PROFILE_RESOLVE_STATE])['55'].status).toBe('resolved');
  });

  it('解決が取ったアイコンを、並んでいたコメント記録が古い地図で上書きしない(白い丸が残らない)', async () => {
    const store = makeYieldingStore();
    const chain = makeChain();
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    await Promise.all([
      w.rmw([P, KEY_COMMENTER_FOLLOW_CACHE, KEY_PROFILE_RESOLVE_STATE], (bag) =>
        applyResolvedProfilesToBag(bag, {
          results: [{ uid: '55', status: 200, at: Date.now(), profile: { userId: '55', nickname: 'X', avatarUrl: av(55) } }],
          ctx: {},
          now: Date.now()
        })
      ),
      persistUpsert(store, chain, { userId: '77', nickname: 'Y' })
    ]);
    expect(avatar(store, '55')).toBe(av(55));
    expect(nick(store, '77')).toBe('Y');
  });

  it('解決とフォロー取得が同時に書いても、両方のフォロー情報が残る', async () => {
    const store = makeYieldingStore();
    const w = createProfileCacheChainWriter({ ...store, enqueue: makeChain().enqueue });
    const at = Date.now();
    await Promise.all([
      w.rmw([P, KEY_COMMENTER_FOLLOW_CACHE, KEY_PROFILE_RESOLVE_STATE], (bag) =>
        applyResolvedProfilesToBag(bag, {
          results: [
            { uid: '101', status: 200, at, profile: { userId: '101', nickname: 'A', followerCount: 5, followeeCount: 1 } }
          ],
          ctx: {},
          now: at
        })
      ),
      w.rmw([KEY_COMMENTER_FOLLOW_CACHE], (bag) =>
        applyFollowEntriesToBag(bag, [{ uid: '202', entry: { followerCount: 9, followeeCount: 2, fetchedAt: at } }])
      )
    ]);
    const follow = /** @type {any} */ (store.data[KEY_COMMENTER_FOLLOW_CACHE]);
    expect(Object.keys(follow).sort()).toEqual(['101', '202']);
  });

  it('チャンク化前の配信だけ、読み直した最新のコメント配列へ名前を反映する', () => {
    const save = applyResolvedProfilesToBag(
      { nls_comments_lv1: [{ id: 'a', userId: '55', text: 'x' }, { id: 'b', userId: '9', text: 'y' }] },
      {
        results: [{ uid: '55', status: 200, at: Date.now(), profile: { userId: '55', nickname: '解決した人' } }],
        ctx: {},
        commentsKey: 'nls_comments_lv1',
        now: Date.now()
      }
    );
    const rows = /** @type {any[]} */ (save?.nls_comments_lv1);
    expect(rows).toHaveLength(2);
    expect(rows[0].nickname).toBe('解決した人');
  });

  it('チャンクから読んだ配信(commentsKey なし)では本体キーを書かない', () => {
    const save = applyResolvedProfilesToBag(
      { nls_comments_lv1: [{ id: 'a', userId: '55', text: 'x' }] },
      {
        results: [{ uid: '55', status: 200, at: Date.now(), profile: { userId: '55', nickname: '解決した人' } }],
        ctx: {},
        commentsKey: null,
        now: Date.now()
      }
    );
    expect(save && 'nls_comments_lv1' in save).toBe(false);
    expect(/** @type {any} */ (save)[P]['55'].nickname).toBe('解決した人');
  });

  it('読む前に失敗しても入室の相乗り口は詰まらず、足し損ねた分は次で書く', async () => {
    const store = makeYieldingStore();
    let fail = true;
    const w = createProfileCacheChainWriter({
      get: (keys) => (fail ? Promise.reject(new Error('stall')) : store.get(keys)),
      set: store.set,
      enqueue: makeChain().enqueue
    });
    await expect(w.upsertProfiles([{ userId: '1', nickname: 'A' }], {})).rejects.toThrow('stall');
    fail = false;
    await w.upsertProfiles([{ userId: '2', nickname: 'B' }], {});
    expect([nick(store, '1'), nick(store, '2')]).toEqual(['A', 'B']);
  });
});
