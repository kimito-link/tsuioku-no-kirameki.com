import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  PROFILE_CACHE_WRITE_MSG,
  applyProfileCacheWrite,
  createProfileCacheClient,
  createProfileCacheOwner,
  profileRowsChanged,
  profileRowsFromEntries,
} from './profileCacheOwner.js';
import { KEY_COMMENTER_FOLLOW_CACHE as F, KEY_USER_COMMENT_PROFILE_CACHE as P } from './storageKeys.js';
import { USER_COMMENT_PROFILE_CACHE_MAX } from './userCommentProfileCache.js';

const av = (uid) => `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/0/${uid}.jpg`;
const now = Date.now();
const follow = (uid, followerCount, fetchedAt = now) => ({ uid, entry: { followerCount, fetchedAt } });

/** 読み書きのたびに順番を譲る保存場所(chrome.storage.local と同じ非同期) */
function makeStore(data = {}) {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const store = {
    data,
    sets: 0,
    get: async (keys) => {
      await tick();
      return structuredClone(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])));
    },
    set: async (items) => {
      await tick();
      store.sets += 1;
      Object.assign(data, structuredClone(items));
    },
  };
  return store;
}
const sendTo = (owner) => async (msg) => ({ ok: true, wrote: await owner.apply(msg) });

describe('名前・顔とフォロワー数の控えの書き手(裏方1人)', () => {
  it('横の欄と視聴ページ2つが同時に覚えても、誰の名前もフォロワー数も消えない', async () => {
    const store = makeStore({ [P]: { 1: { nickname: '前からいる人', updatedAt: now } } });
    const send = sendTo(createProfileCacheOwner(store));
    const screens = [1, 2, 3].map(() => createProfileCacheClient({ sendMessage: send }));
    await Promise.all(Array.from({ length: 30 }, (_, i) => screens[i % 3].add({
      profiles: [{ uid: String(100 + i), nickname: `N${i}` }],
      follows: [follow(String(100 + i), i)],
    })));
    expect(Object.keys(store.data[P])).toHaveLength(31);
    expect(store.data[P][1].nickname).toBe('前からいる人');
    expect(Object.keys(store.data[F])).toHaveLength(30);
    expect(store.sets).toBeLessThan(30);
  });

  it('古い控えしか知らない画面が送っても、あとから覚えた顔は残る', () => {
    const bag = { [P]: { 55: { nickname: 'X', avatarUrl: av(55), updatedAt: now } } };
    expect(applyProfileCacheWrite(bag, { profiles: [{ uid: '55', nickname: 'X', at: now + 5 }] }, now)).toBeNull();
  });

  it('フォロワー数は新しく取ったほうを残す', () => {
    const bag = { [F]: { 5: { followerCount: 10, fetchedAt: now } } };
    expect(applyProfileCacheWrite(bag, { follows: [follow('5', 3, now - 1000)] }, now)).toBeNull();
    expect(applyProfileCacheWrite(bag, { follows: [follow('5', 12, now + 1)] }, now)[F][5].followerCount).toBe(12);
  });

  it('上限を超えたら最後に見たのが古い人から外し、外れる人だけなら書かない', () => {
    const full = Object.fromEntries(Array.from({ length: USER_COMMENT_PROFILE_CACHE_MAX }, (_, i) => [String(i + 1), { nickname: `N${i}`, updatedAt: now - 1000 }]));
    expect(applyProfileCacheWrite({ [P]: full }, { profiles: [{ uid: '99999', nickname: '古い人', at: now - 5000 }] }, now)).toBeNull();
    const out = applyProfileCacheWrite({ [P]: full }, { profiles: [{ uid: '99999', nickname: '新しい人', at: now }] }, now)[P];
    expect(Object.keys(out)).toHaveLength(USER_COMMENT_PROFILE_CACHE_MAX);
    expect(out[99999].nickname).toBe('新しい人');
  });

  it('他サービスの画面の分は、ニコ生の控えと混ぜない', async () => {
    const store = makeStore();
    const owner = createProfileCacheOwner(store);
    await Promise.all([
      owner.apply({ profiles: [{ uid: '1', nickname: 'ニコ生' }] }),
      owner.apply({ profiles: [{ uid: '2', nickname: 'Twitch' }], keyPrefix: 'ytm:' }),
    ]);
    expect(Object.keys(store.data[P])).toEqual(['1']);
    expect(Object.keys(store.data[`ytm:${P}`])).toEqual(['2']);
    expect(store.sets).toBe(1);
  });

  it('保存に失敗しても列は止まらず、次の分を書く', async () => {
    const store = makeStore();
    const set = store.set;
    store.set = vi.fn(set).mockRejectedValueOnce(new Error('quota'));
    const owner = createProfileCacheOwner(store);
    await expect(owner.apply({ profiles: [{ uid: '1', nickname: 'A' }] })).rejects.toThrow('quota');
    expect(await owner.apply({ profiles: [{ uid: '2', nickname: 'B' }] })).toBe(true);
  });
});

describe('画面側の送り口', () => {
  it('送っている間に増えた分は1回にまとめ、同じ中身は送り直さない', async () => {
    const send = vi.fn(async () => { await new Promise((r) => setTimeout(r, 0)); return { ok: true }; });
    const client = createProfileCacheClient({ sendMessage: send });
    const first = client.add({ profiles: [{ uid: '1', nickname: 'A' }] });
    await Promise.resolve();
    await Promise.resolve();
    const rest = [2, 3, 4].map((i) => client.add({ profiles: [{ uid: String(i), nickname: 'B' }] }));
    await Promise.all([first, ...rest]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await client.add({ profiles: [{ uid: '1', nickname: 'A' }] })).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    client.reset();
    await client.add({ profiles: [{ uid: '1', nickname: 'A' }] });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('送れなかった分は false を返し、次に足すときに一緒に送る', async () => {
    const send = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValue({ ok: true });
    const client = createProfileCacheClient({ sendMessage: send, retryDelaysMs: [] });
    expect(await client.add({ profiles: [{ uid: '1', nickname: 'A' }] })).toBe(false);
    expect(await client.add({ profiles: [{ uid: '2', nickname: 'B' }] })).toBe(true);
    expect(send.mock.lastCall[0]).toMatchObject({ type: PROFILE_CACHE_WRITE_MSG, profiles: [{ uid: '1' }, { uid: '2' }] });
  });

  it('同じ控えを自分でも書く記録と同じ列に並べると、入室・解決・フォロー取得・記録がどう入り乱れても消えない', async () => {
    const store = makeStore({ [P]: {} });
    const owner = createProfileCacheOwner(store);
    let chain = Promise.resolve();
    const enqueue = (job) => {
      const run = chain.then(job);
      chain = run.catch(() => {});
      return run;
    };
    const client = createProfileCacheClient({ sendMessage: sendTo(owner), enqueue });
    // 記録(persistCommentRowsImpl)と同じく、控えを丸ごと読んで丸ごと書く
    const record = (uid) => enqueue(async () => {
      const bag = await store.get([P]);
      await new Promise((r) => setTimeout(r, 3));
      await store.set({ [P]: { ...bag[P], [uid]: { nickname: `記録${uid}`, updatedAt: now } } });
    });
    const jobs = [];
    for (let i = 0; i < 8; i += 1) {
      jobs.push(record(`r${i}`), client.add({ profiles: [{ uid: String(i + 1), nickname: `入室${i}` }], follows: [follow(String(i + 1), i)] }));
      await new Promise((r) => setTimeout(r, i % 3));
    }
    await Promise.all(jobs);
    expect(Object.keys(store.data[P])).toHaveLength(16);
    expect(Object.keys(store.data[F])).toHaveLength(8);
  });

  it('保存されている控えと違う人だけを送る。ID の無い人は送らない', () => {
    const local = { 1: { nickname: 'A', updatedAt: 1 }, 2: { nickname: 'B', avatarUrl: av(2), updatedAt: 2 } };
    expect(profileRowsChanged(local, { 1: { nickname: 'A', updatedAt: 9 }, 2: { nickname: 'B', updatedAt: 2 } }))
      .toEqual([{ uid: '2', nickname: 'B', avatarUrl: av(2), at: 2 }]);
    expect(profileRowsFromEntries([{ userId: '', nickname: '匿名さん' }])).toEqual([]);
  });

  it('視聴ページの送り口は、記録と同じ列に並べている', () => {
    const src = readFileSync('src/extension/content-entry.js', 'utf8');
    expect(src).toMatch(/createProfileCacheClient\(\{[^}]*enqueue: enqueueAfterPersist/);
    expect(src).toMatch(/enqueueAfterPersist = [\s\S]{0,80}persistCommentRowsChain\.then/);
  });

  it('裏方が読み込まれている', () => {
    expect(readFileSync('extension/background.js', 'utf8')).toContain("importScripts('dist/profile-cache-sw.js')");
    expect(readFileSync('scripts/build.mjs', 'utf8')).toContain("outfile: 'extension/dist/profile-cache-sw.js'");
  });
});
