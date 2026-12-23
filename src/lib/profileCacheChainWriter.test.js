import { describe, expect, it } from 'vitest';
import { applyResolvedProfilesToBag, createProfileCacheChainWriter, resolvedProfileRows } from './profileCacheChainWriter.js';
import { KEY_PROFILE_RESOLVE_STATE } from './storageKeys.js';

const av = (uid) => `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/0/${uid}.jpg`;
const resolved = (uid, nickname, extra = {}) => ({ uid, status: 200, at: 1_800_000_000_000, profile: { userId: uid, nickname, ...extra } });
const now = 1_800_000_000_000;

describe('createProfileCacheChainWriter', () => {
  it('記録チェーンの中で読み直すので、並んでいた記録の分を消さない', async () => {
    const data = { rows: ['a'] };
    let tail = Promise.resolve();
    const enqueue = (job) => {
      const run = tail.then(job);
      tail = run.catch(() => {});
      return run;
    };
    const w = createProfileCacheChainWriter({
      get: async () => structuredClone(data),
      set: async (o) => { Object.assign(data, o); },
      enqueue,
    });
    await Promise.all([
      enqueue(async () => { data.rows = [...data.rows, 'b']; }),
      w.rmw(['rows'], (bag) => ({ rows: [...bag.rows, 'c'] })),
    ]);
    expect(data.rows).toEqual(['a', 'b', 'c']);
  });

  it('rmw: 足す物が無い(null・空)ときは書かずに null を返す', async () => {
    let sets = 0;
    const w = createProfileCacheChainWriter({ get: async () => ({}), set: async () => { sets += 1; }, enqueue: (job) => job() });
    expect(await w.rmw(['x'], () => null)).toBeNull();
    expect(await w.rmw(['x'], () => ({}))).toBeNull();
    expect(sets).toBe(0);
  });
});

describe('取得した名前・顔・フォロワー数の書き分け', () => {
  it('名前・顔とフォロワー数は裏方へ送る差分にする。配信者の顔は別の人に付けない', () => {
    const rows = resolvedProfileRows([
      resolved('55', '解決した人', { avatarUrl: av(55), followerCount: 5 }),
      resolved('56', '顔を取り違えた人', { avatarUrl: av(1) }),
      { uid: '57', status: 503, at: now, profile: null },
    ], { broadcasterUid: '1', broadcasterIconUrl: av(1) });
    expect(rows.profiles).toMatchObject([
      { uid: '55', nickname: '解決した人', avatarUrl: av(55) },
      { uid: '56', nickname: '顔を取り違えた人' },
    ]);
    expect(rows.profiles[1].avatarUrl).toBeUndefined();
    expect(rows.follows).toMatchObject([{ uid: '55', entry: { followerCount: 5 } }]);
  });

  it('解決結果が空なら何も書かない(null)', () => {
    expect(applyResolvedProfilesToBag({}, { results: [], ctx: {}, now })).toBeNull();
    expect(applyResolvedProfilesToBag({}, /** @type {any} */ ({ ctx: {}, now }))).toBeNull();
  });

  it('取得に失敗した人は、解決状態だけ書く', () => {
    const save = applyResolvedProfilesToBag({}, { results: [{ uid: '9', status: 503, at: now, profile: null }], ctx: {}, now });
    expect(Object.keys(save)).toEqual([KEY_PROFILE_RESOLVE_STATE]);
    expect(save[KEY_PROFILE_RESOLVE_STATE]['9']).toMatchObject({ retryCount: 1 });
  });

  it('チャンク化前の配信だけ、読み直した最新のコメント配列へ名前を反映する', () => {
    const bag = { nls_comments_lv1: [{ id: 'a', userId: '55', text: 'x' }, { id: 'b', userId: '9', text: 'y' }] };
    const input = { results: [resolved('55', '解決した人')], ctx: {}, now };
    const rows = applyResolvedProfilesToBag(bag, { ...input, commentsKey: 'nls_comments_lv1' }).nls_comments_lv1;
    expect(rows.map((r) => r.nickname)).toEqual(['解決した人', undefined]);
    expect(applyResolvedProfilesToBag(bag, { ...input, commentsKey: null })).not.toHaveProperty('nls_comments_lv1');
  });

  it('commentsKey のコメントが配列でなければ(壊れた値)そのキーは書かない', () => {
    const save = applyResolvedProfilesToBag({ nls_comments_lv1: 'broken' }, { results: [resolved('55', 'X')], ctx: {}, commentsKey: 'nls_comments_lv1', now });
    expect(save).not.toHaveProperty('nls_comments_lv1');
  });
});
