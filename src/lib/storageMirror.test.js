import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_MIRROR_WAIT_MS, createStorageMirror, waitAtMost } from './storageMirror.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('createStorageMirror', () => {
  it('読むのは最初の1回だけで、あとは変化の知らせで直す', async () => {
    const read = vi.fn(async () => ({ on: true, other: 1 }));
    const m = createStorageMirror(['on'], read);
    expect(await m.get()).toEqual({ on: true });
    m.apply({ on: { newValue: false }, other: { newValue: 2 } });
    expect(await m.get()).toEqual({ on: false });
    m.apply({ on: {} });
    expect(await m.get()).toEqual({});
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('storage が返ってこなくても先へ進み、2回目からは待たない', async () => {
    /** @type {(v: any) => void} */
    let answer = () => {};
    const m = createStorageMirror(['on'], () => new Promise((r) => { answer = r; }));
    const first = m.get();
    await vi.advanceTimersByTimeAsync(STORAGE_MIRROR_WAIT_MS);
    expect(await first).toEqual({});
    expect(await m.get()).toEqual({}); // 時計を進めなくても返る
    answer({ on: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(await m.get()).toEqual({ on: false });
  });

  it('読んでいる間に届いた知らせを、古い読み取りで戻さない', async () => {
    /** @type {(v: any) => void} */
    let answer = () => {};
    const m = createStorageMirror(['on'], () => new Promise((r) => { answer = r; }));
    const first = m.get();
    m.apply({ on: { newValue: false } });
    answer({ on: true });
    expect(await first).toEqual({ on: false });
  });

  it('読み取りが失敗したら、次に聞かれたときに読み直す', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ on: false });
    const m = createStorageMirror(['on'], read);
    expect(await m.get()).toEqual({});
    expect(await m.get()).toEqual({ on: false });
  });
});

describe('waitAtMost', () => {
  it('間に合えばその値、返ってこない・失敗したときは undefined', async () => {
    expect(await waitAtMost(Promise.resolve(3), 100)).toBe(3);
    expect(await waitAtMost(Promise.reject(new Error('x')), 100)).toBeUndefined();
    const stuck = waitAtMost(new Promise(() => {}), 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await stuck).toBeUndefined();
  });
});
