import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBIndex } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

// 記録が大きいとき、保存のたびに全件を数え直さない(8万件で1回 約0.35秒・その間は次の保存も待つ)。

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('../../../extension-youtube/src/ytIdbStore.js');
}

const rows = (from, n) => Array.from({ length: n }, (_, i) => ({ id: `c${from + i}`, name: 'なな', text: `t${from + i}` }));

describe('大きい記録の件数の控え', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('5,000件を超えたら数え直さずに、返す件数は本当の件数と合う', async () => {
    const s = await freshStore();
    expect((await s.appendYtStreamCommentsIdb('big', rows(0, 5000))).totalCount).toBe(5000);
    const count = vi.spyOn(IDBIndex.prototype, 'count');
    // 重複は数に入れない
    expect((await s.appendYtStreamCommentsIdb('big', rows(4998, 5))).totalCount).toBe(5003);
    expect((await s.appendYtStreamCommentsIdb('big', [])).totalCount).toBe(5003);
    expect((await s.appendYtStreamCommentsIdb('big', rows(5003, 450))).totalCount).toBe(5453);
    expect(count).not.toHaveBeenCalled();
    expect(await s.countYtStreamComments('big')).toBe(5453);
  }, 30000);

  it('消したあとと、1分たったあとは数え直す', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('big', rows(0, 5000));
    expect(await s.deleteYtCommentsByPks('big', ['big::c0', 'big::c1'])).toBe(4998);
    expect((await s.appendYtStreamCommentsIdb('big', rows(5000, 4))).totalCount).toBe(5002);
    const count = vi.spyOn(IDBIndex.prototype, 'count');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    expect((await s.appendYtStreamCommentsIdb('big', rows(5004, 1))).totalCount).toBe(5003);
    expect(count).toHaveBeenCalledTimes(1);
  }, 30000);

  it('小さい記録は毎回数える', async () => {
    const s = await freshStore();
    await s.appendYtStreamCommentsIdb('small', rows(0, 10));
    const count = vi.spyOn(IDBIndex.prototype, 'count');
    expect((await s.appendYtStreamCommentsIdb('small', rows(10, 1))).totalCount).toBe(11);
    expect(count).toHaveBeenCalledTimes(1);
  });
});
