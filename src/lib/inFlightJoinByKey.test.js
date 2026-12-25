import { describe, expect, it, vi } from 'vitest';
import { createInFlightJoinByKey } from './inFlightJoinByKey.js';

const deferred = () => {
  /** @type {(v?: any) => void} */ let resolve = () => {};
  /** @type {(e?: any) => void} */ let reject = () => {};
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('createInFlightJoinByKey', () => {
  it('同じ key が走っている間は、2 回目は新しく始めず同じ Promise を返す', async () => {
    const join = createInFlightJoinByKey();
    const d = deferred();
    const fn = vi.fn(() => d.promise);
    const a = join('k', fn);
    const b = join('k', fn);
    expect(b).toBe(a);
    d.resolve(1);
    expect(await a).toBe(1);
    expect(await b).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('別の key が挟まっても、元の key の 2 回目は合流する', async () => {
    const join = createInFlightJoinByKey();
    const d1 = deferred();
    const d2 = deferred();
    const f1 = vi.fn(() => d1.promise);
    const f2 = vi.fn(() => d2.promise);
    const a = join('a', f1);
    join('b', f2);
    const a2 = join('a', f1);
    expect(a2).toBe(a);
    d1.resolve();
    d2.resolve();
    await Promise.all([a, a2]);
    expect(f1).toHaveBeenCalledTimes(1);
    expect(f2).toHaveBeenCalledTimes(1);
  });

  it('終わったあとは(失敗でも)次の呼び出しがまた新しく始まる', async () => {
    const join = createInFlightJoinByKey();
    const fn = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(2);
    await expect(join('k', fn)).rejects.toThrow('x');
    expect(await join('k', fn)).toBe(2);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
