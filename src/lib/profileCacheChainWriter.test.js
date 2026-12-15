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

// ─────────────────────────────────────────────────────────────────────────────
// 2026-12-14: 名前・アイコンの控えに「書かなくてよいときは書かない」「並んだ入室は1回の書き込みにまとまる」
//   「どう入り乱れても誰の名前も消えない」ことを固定する。動作は変えていない。
// ─────────────────────────────────────────────────────────────────────────────

/** set の回数を数えるストア(makeYieldingStore を包む)。 */
function makeCountingStore(initial = {}) {
  const inner = makeYieldingStore(initial);
  const counts = { get: 0, set: 0 };
  return {
    data: inner.data,
    counts,
    /** @param {string[]} keys */
    get: (keys) => {
      counts.get += 1;
      return inner.get(keys);
    },
    /** @param {Record<string, unknown>} items */
    set: (items) => {
      counts.set += 1;
      return inner.set(items);
    }
  };
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('createProfileCacheChainWriter: 書く回数と入り乱れ', () => {
  it('★記録チェーンが詰まっている間の入室は、1回の読み書きにまとまり、全員の名前が残る', async () => {
    const store = makeCountingStore();
    const chain = makeChain();
    /** @type {() => void} */
    let release = () => {};
    // 先に重い記録が1件並んでいる(storage が詰まっている想定)。
    const blocker = chain.enqueue(() => new Promise((r) => { release = () => r(undefined); }));
    const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
    const jobs = Array.from({ length: 10 }, (_, i) => w.upsertProfiles([{ userId: String(i + 1), nickname: `入室${i + 1}` }], {}));
    // 並んでいる間に呼ばれた分は同じ1件に相乗りする
    expect(new Set(jobs).size).toBe(1);
    await new Promise((r) => setTimeout(r, 0)); // 重い記録が走り出す(release が差し替わる)まで待つ
    expect(store.counts.get).toBe(0); // まだ詰まっている間は読まない
    release();
    await blocker;
    await Promise.all(jobs);
    expect(store.counts.get).toBe(1);
    expect(store.counts.set).toBe(1);
    expect(Array.from({ length: 10 }, (_, i) => nick(store, String(i + 1)))).toEqual(Array.from({ length: 10 }, (_, i) => `入室${i + 1}`));
  });

  it('もう同じ名前を覚えている人の入室は書かない', async () => {
    const store = makeCountingStore();
    const w = createProfileCacheChainWriter({ ...store, enqueue: makeChain().enqueue });
    await w.upsertProfiles([{ userId: '5', nickname: 'ごう' }], {});
    expect(store.counts.set).toBe(1);
    const again = await w.upsertProfiles([{ userId: '5', nickname: 'ごう' }], {});
    expect(again).toBeNull();
    expect(store.counts.set).toBe(1);
  });

  it('ID の無い入室・空の入室は書かない', async () => {
    const store = makeCountingStore();
    const w = createProfileCacheChainWriter({ ...store, enqueue: makeChain().enqueue });
    expect(await w.upsertProfiles([], {})).toBeNull();
    expect(await w.upsertProfiles([{ userId: '', nickname: '匿名さん' }], {})).toBeNull();
    expect(store.counts.set).toBe(0);
  });

  it('rmw: 足す物が無い(null・空)ときは書かずに null を返す', async () => {
    const store = makeCountingStore({ [P]: { 1: { nickname: 'x' } } });
    const w = createProfileCacheChainWriter({ ...store, enqueue: makeChain().enqueue });
    expect(await w.rmw([P], () => null)).toBeNull();
    expect(await w.rmw([P], () => ({}))).toBeNull();
    expect(store.counts.set).toBe(0);
  });

  it('★入室・コメント記録・フォロー取得・解決がどう入り乱れても、誰の名前もフォロー情報も消えない', async () => {
    for (const seed of [1, 2, 3]) {
      const store = makeYieldingStore();
      const chain = makeChain();
      const w = createProfileCacheChainWriter({ ...store, enqueue: chain.enqueue });
      const rnd = seededRandom(seed);
      const at = 1_800_000_000_000;
      /** @type {Promise<unknown>[]} */
      const jobs = [];
      for (let i = 1; i <= 24; i += 1) {
        const uid = String(i);
        const kind = Math.floor(rnd() * 4);
        if (kind === 0) jobs.push(w.upsertProfiles([{ userId: uid, nickname: `N${uid}` }], {}));
        else if (kind === 1) jobs.push(persistUpsert(store, chain, { userId: uid, nickname: `N${uid}` }));
        else if (kind === 2) {
          jobs.push(
            w.rmw([P, KEY_COMMENTER_FOLLOW_CACHE, KEY_PROFILE_RESOLVE_STATE], (bag) =>
              applyResolvedProfilesToBag(bag, {
                results: [{ uid, status: 200, at, profile: { userId: uid, nickname: `N${uid}`, followerCount: i, followeeCount: 0 } }],
                ctx: {},
                now: at
              })
            )
          );
        } else {
          jobs.push(w.upsertProfiles([{ userId: uid, nickname: `N${uid}` }], {}));
          jobs.push(w.rmw([KEY_COMMENTER_FOLLOW_CACHE], (bag) => applyFollowEntriesToBag(bag, [{ uid, entry: { followerCount: i, followeeCount: 0, fetchedAt: at } }])));
        }
        if (rnd() < 0.3) await new Promise((r) => setTimeout(r, 0));
      }
      await Promise.all(jobs);
      const names = Array.from({ length: 24 }, (_, k) => nick(store, String(k + 1)));
      expect(names, `seed=${seed}`).toEqual(Array.from({ length: 24 }, (_, k) => `N${k + 1}`));
      const follow = /** @type {any} */ (store.data[KEY_COMMENTER_FOLLOW_CACHE]) || {};
      for (const uid of Object.keys(follow)) expect(follow[uid].followerCount, `seed=${seed} uid=${uid}`).toBe(Number(uid));
    }
  });
});

describe('applyResolvedProfilesToBag / applyFollowEntriesToBag: 書かなくてよいときと、失敗した人', () => {
  it('解決結果が空なら何も書かない(null)', () => {
    expect(applyResolvedProfilesToBag({}, { results: [], ctx: {}, now: 1 })).toBeNull();
    expect(applyResolvedProfilesToBag({}, /** @type {any} */ ({ ctx: {}, now: 1 }))).toBeNull();
  });

  it('★取得に失敗した人は解決状態だけ書き、覚えている名前・アイコンの控えには触れない', () => {
    const at = 1_800_000_000_000;
    const bag = { [P]: { 9: { nickname: '前から覚えている人', avatarUrl: av(9) } } };
    const save = applyResolvedProfilesToBag(bag, {
      results: [{ uid: '9', status: 503, at, profile: null }],
      ctx: {},
      now: at
    });
    expect(save && P in save).toBe(false);
    expect(save && KEY_COMMENTER_FOLLOW_CACHE in save).toBe(false);
    expect(/** @type {any} */ (save)[KEY_PROFILE_RESOLVE_STATE]['9']).toMatchObject({ retryCount: 1 });
    expect(bag[P][9].nickname).toBe('前から覚えている人');
  });

  it('commentsKey のコメントが配列でなければ(壊れた値)そのキーは書かない', () => {
    const save = applyResolvedProfilesToBag(
      { nls_comments_lv1: 'broken' },
      {
        results: [{ uid: '55', status: 200, at: 1, profile: { userId: '55', nickname: '解決した人' } }],
        ctx: {},
        commentsKey: 'nls_comments_lv1',
        now: 1
      }
    );
    expect(save && 'nls_comments_lv1' in save).toBe(false);
    expect(/** @type {any} */ (save)[P]['55'].nickname).toBe('解決した人');
  });

  it('フォローの取得結果が空・配列でないときは何も書かない', () => {
    expect(applyFollowEntriesToBag({}, [])).toBeNull();
    expect(applyFollowEntriesToBag({}, /** @type {any} */ (null))).toBeNull();
  });
});
