import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  PROFILE_CACHE_WRITE_MSG,
  applyProfileCacheWrite,
  createProfileCacheClient,
  createProfileCacheOwner,
  PROFILE_NEW_MAX,
  PROFILE_NEW_MAX_MS,
  PROFILE_WRITE_FREE_PEOPLE,
  PROFILE_WRITE_GAP_MS,
  profileRowsChanged,
  profileRowsFromEntries,
} from './profileCacheOwner.js';
import { KEY_COMMENTER_FOLLOW_CACHE as F, KEY_USER_COMMENT_PROFILE_CACHE as P, KEY_USER_COMMENT_PROFILE_NEW as N } from './storageKeys.js';
import { profileRawFromBag } from './profileCacheRaw.js';
import { OWNER_TIMEOUT_MS } from './ownerMessage.js';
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
    const out = applyProfileCacheWrite({ [P]: full }, { profiles: [{ uid: '99999', nickname: '新しい人', at: now }] }, now, true)[P];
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

  it('控えが大きいあいだは間隔を空けて、待つ間に届いた人を1回にまとめる', async () => {
    const people = Object.fromEntries(Array.from({ length: PROFILE_WRITE_FREE_PEOPLE }, (_, i) => [String(i + 1), { nickname: `N${i}`, updatedAt: now }]));
    const store = makeStore({ [P]: people });
    /** @type {number[]} */
    const waits = [];
    let clock = now;
    const owner = createProfileCacheOwner({
      ...store,
      now: () => clock,
      wait: async (ms) => { waits.push(ms); await new Promise((r) => setTimeout(r, 5)); clock += ms; },
    });
    await owner.apply({ profiles: [{ uid: '9001', nickname: 'A' }] });
    const first = owner.apply({ profiles: [{ uid: '9002', nickname: 'B' }] });
    await new Promise((r) => setTimeout(r, 0));
    const second = owner.apply({ profiles: [{ uid: '9003', nickname: 'C' }] });
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(waits).toEqual([PROFILE_WRITE_GAP_MS]);
    const all = profileRawFromBag(store.data);
    expect([all[1], all[9002], all[9003]].map((p) => p.nickname)).toEqual(['N0', 'B', 'C']);
    expect(store.sets).toBe(2);
    expect(PROFILE_WRITE_GAP_MS * 2).toBeLessThan(OWNER_TIMEOUT_MS);
  });

  it('大きい控えには触らず、覚えた人だけを小さい鍵へ書く。人数か時間を超えたら移して空にする', async () => {
    const people = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [String(i + 1), { nickname: `N${i}`, updatedAt: now }]));
    const store = makeStore({ [P]: people });
    let clock = now;
    const owner = createProfileCacheOwner({ ...store, now: () => clock, wait: async (ms) => { clock += ms; } });
    const learn = (from, count) => owner.apply({ profiles: Array.from({ length: count }, (_, i) => ({ uid: String(from + i), nickname: `新${from + i}` })) });
    await learn(9000, 3);
    expect(Object.keys(store.data[N])).toHaveLength(3);
    expect(Object.keys(store.data[P])).toHaveLength(3000);
    await learn(9100, PROFILE_NEW_MAX);
    expect(store.data[N]).toEqual({});
    expect(Object.keys(store.data[P])).toHaveLength(3003 + PROFILE_NEW_MAX);
    await learn(9500, 1);
    clock += PROFILE_NEW_MAX_MS + 1;
    await learn(9501, 1);
    expect(store.data[N]).toEqual({});
    expect(store.data[P][9500].nickname).toBe('新9500');
    expect(store.data[P][9501].nickname).toBe('新9501');
  });

  it('小さい鍵にいる人の顔をあとから覚えても、先に覚えた名前は消えない', async () => {
    const people = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [String(i + 1), { nickname: `N${i}`, updatedAt: now }]));
    const store = makeStore({ [P]: people });
    const owner = createProfileCacheOwner({ ...store, wait: async () => {} });
    await owner.apply({ profiles: [{ uid: '9001', nickname: 'A' }] });
    await owner.apply({ profiles: [{ uid: '9001', avatarUrl: av(9001) }] });
    expect(store.data[N][9001]).toMatchObject({ nickname: 'A', avatarUrl: av(9001) });
  });

  it('返事が遅くて同じ中身が送り直されても、書き込みは増えない', async () => {
    const store = makeStore();
    const owner = createProfileCacheOwner(store);
    const write = { profiles: [{ uid: '1', nickname: 'A', avatarUrl: av(1), at: now }], follows: [follow('1', 7)] };
    expect(await owner.apply(write)).toBe(true);
    expect(await owner.apply(write)).toBe(false);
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

  it('送れずに戻す間に「名前だけ」の行が届いても、先に覚えた顔は残る', async () => {
    let fail = () => {};
    const send = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { fail = () => r(undefined); }))
      .mockResolvedValue({ ok: true });
    const client = createProfileCacheClient({ sendMessage: send, retryDelaysMs: [] });
    const first = client.add({ profiles: [{ uid: '1', avatarUrl: 'https://example.test/1.jpg' }] });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const second = client.add({ profiles: [{ uid: '1', nickname: 'A' }] });
    fail();
    expect(await first).toBe(false);
    await second;
    expect(send.mock.lastCall[0].profiles).toEqual([{ uid: '1', nickname: 'A', avatarUrl: 'https://example.test/1.jpg' }]);
  });

  it('送れずに戻すとき、届き直した行に時刻が無ければ前の時刻を残す', async () => {
    let fail = () => {};
    const send = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { fail = () => r(undefined); }))
      .mockResolvedValue({ ok: true });
    const client = createProfileCacheClient({ sendMessage: send, retryDelaysMs: [] });
    const first = client.add({ profiles: [{ uid: '1', nickname: 'A', at: 5 }] });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const second = client.add({ profiles: [{ uid: '1', avatarUrl: av(1) }] });
    fail();
    await first;
    await second;
    expect(send.mock.lastCall[0].profiles[0].at).toBe(5);
  });

  it('★送っている間に控えを消したら、送れなかった分を戻さない', async () => {
    let fail = () => {};
    const send = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { fail = () => r(undefined); }))
      .mockResolvedValue({ ok: true });
    const client = createProfileCacheClient({ sendMessage: send, retryDelaysMs: [] });
    const first = client.add({ profiles: [{ uid: '1', nickname: 'A' }] });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    client.reset();
    fail();
    await first;
    await client.add({ profiles: [{ uid: '2', nickname: 'B' }] });
    expect(send.mock.lastCall[0].profiles.map((r) => r.uid)).toEqual(['2']);
  });

  it('保存されている控えと違う人だけを送る。ID の無い人は送らない', () => {
    const local = { 1: { nickname: 'A', updatedAt: 1 }, 2: { nickname: 'B', avatarUrl: av(2), updatedAt: 2 } };
    expect(profileRowsChanged(local, { 1: { nickname: 'A', updatedAt: 9 }, 2: { nickname: 'B', updatedAt: 2 } }))
      .toEqual([{ uid: '2', nickname: 'B', avatarUrl: av(2), at: 2 }]);
    expect(profileRowsFromEntries([{ userId: '', nickname: '匿名さん' }])).toEqual([]);
  });

  it('記録(persistCommentRowsImpl)は控えを自分で書かず、行を書いたあとで覚えた人だけを送り、返事を待たない', () => {
    const src = readFileSync('src/extension/content-entry.js', 'utf8');
    const at = src.indexOf('async function persistCommentRowsImpl(');
    const body = src.slice(at, src.indexOf('\n}\n', at));
    expect(body).toContain('void profileCacheClient.add({ profiles: profileRowsChanged(');
    expect(body.indexOf('profileCacheClient.add(')).toBeGreaterThan(body.indexOf('chunkCommentWrite.writes'));
    expect(body).not.toMatch(/\[KEY_USER_COMMENT_PROFILE_CACHE\]:/);
  });

  it('裏方が読み込まれている', () => {
    expect(readFileSync('extension/background.js', 'utf8')).toContain("importScripts('dist/profile-cache-sw.js')");
    expect(readFileSync('scripts/build.mjs', 'utf8')).toContain("outfile: 'extension/dist/profile-cache-sw.js'");
  });
});
