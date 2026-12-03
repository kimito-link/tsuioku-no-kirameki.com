import { describe, it, expect, vi } from 'vitest';
import { createSingleFlightByKey } from './singleFlightByKey.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

describe('createSingleFlightByKey extra', () => {
  it('初期状態は joinCount が 0 で、異なるインスタンスは独立している', async () => {
    const a = createSingleFlightByKey();
    const b = createSingleFlightByKey();
    expect(a.joinCount()).toBe(0);
    expect(b.joinCount()).toBe(0);

    const dA = deferred();
    const dB = deferred();
    const fnA = vi.fn(() => dA.promise);
    const fnB = vi.fn(() => dB.promise);

    const pA = a.run('syn-key-1', fnA);
    const pB = b.run('syn-key-1', fnB);
    expect(fnA).toHaveBeenCalledTimes(1);
    expect(fnB).toHaveBeenCalledTimes(1);
    expect(pA).not.toBe(pB);

    // a 側で合流しても b 側の joinCount は増えない
    expect(a.run('syn-key-1', fnA)).toBe(pA);
    expect(a.joinCount()).toBe(1);
    expect(b.joinCount()).toBe(0);

    dA.resolve('syn-value-a');
    dB.resolve('syn-value-b');
    await expect(pA).resolves.toBe('syn-value-a');
    await expect(pB).resolves.toBe('syn-value-b');
  });

  it('同じ key の進行中は fn を呼ばず同じ promise を返し joinCount が増える', async () => {
    const sf = createSingleFlightByKey();
    const d = deferred();
    const fn = vi.fn(() => d.promise);
    const otherFn = vi.fn(() => deferred().promise);

    const p1 = sf.run('syn-room-1', fn);
    expect(fn).toHaveBeenCalledTimes(1);

    const p2 = sf.run('syn-room-1', otherFn);
    const p3 = sf.run('syn-room-1', otherFn);
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);
    expect(otherFn).not.toHaveBeenCalled();
    expect(sf.joinCount()).toBe(2);

    d.resolve('syn-result-1');
    await expect(p1).resolves.toBe('syn-result-1');
    await expect(p2).resolves.toBe('syn-result-1');
    await expect(p3).resolves.toBe('syn-result-1');
    expect(sf.joinCount()).toBe(2);
  });

  it('違う key では新しく実行され inflight が置き換わる', async () => {
    const sf = createSingleFlightByKey();
    const d1 = deferred();
    const d2 = deferred();
    const fn1 = vi.fn(() => d1.promise);
    const fn2 = vi.fn(() => d2.promise);

    const p1 = sf.run('syn-key-a', fn1);
    const p2 = sf.run('syn-key-b', fn2);
    expect(fn1).toHaveBeenCalledTimes(1);
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(p2).not.toBe(p1);
    expect(sf.joinCount()).toBe(0);

    // 置き換え後は新しい key に合流し、古い key は新規実行になる
    expect(sf.run('syn-key-b', fn1)).toBe(p2);
    expect(sf.joinCount()).toBe(1);

    const d3 = deferred();
    const fn3 = vi.fn(() => d3.promise);
    const p3 = sf.run('syn-key-a', fn3);
    expect(fn3).toHaveBeenCalledTimes(1);
    expect(p3).not.toBe(p1);

    d1.resolve('syn-old-a');
    d2.resolve('syn-b');
    d3.resolve('syn-new-a');
    await expect(p1).resolves.toBe('syn-old-a');
    await expect(p2).resolves.toBe('syn-b');
    await expect(p3).resolves.toBe('syn-new-a');
  });

  it('resolve 後は同じ key で再実行され joinCount はリセットされない', async () => {
    const sf = createSingleFlightByKey();
    const d1 = deferred();
    const fn1 = vi.fn(() => d1.promise);
    const p1 = sf.run('syn-key-r', fn1);
    expect(sf.run('syn-key-r', fn1)).toBe(p1);
    expect(sf.joinCount()).toBe(1);

    d1.resolve(42);
    await expect(p1).resolves.toBe(42);
    await flush();

    const d2 = deferred();
    const fn2 = vi.fn(() => d2.promise);
    const p2 = sf.run('syn-key-r', fn2);
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(p2).not.toBe(p1);
    expect(sf.joinCount()).toBe(1);

    d2.resolve(43);
    await expect(p2).resolves.toBe(43);
  });

  it('reject 後は同じ key で再実行され、合流した呼び出しも同じ理由で reject される', async () => {
    const sf = createSingleFlightByKey();
    const d1 = deferred();
    const err = new Error('syn-error-1');
    const fn1 = vi.fn(() => d1.promise);

    const p1 = sf.run('syn-key-e', fn1);
    const p2 = sf.run('syn-key-e', fn1);
    expect(p2).toBe(p1);
    expect(sf.joinCount()).toBe(1);

    d1.reject(err);
    await expect(p1).rejects.toBe(err);
    await expect(p2).rejects.toBe(err);
    await flush();

    const d2 = deferred();
    const fn2 = vi.fn(() => d2.promise);
    const p3 = sf.run('syn-key-e', fn2);
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(p3).not.toBe(p1);

    d2.resolve('syn-recovered');
    await expect(p3).resolves.toBe('syn-recovered');
  });

  it('即座に reject する fn でも次回は再実行される', async () => {
    const sf = createSingleFlightByKey();
    const err = new Error('syn-immediate-error');
    const fnBad = vi.fn(() => Promise.reject(err));
    await expect(sf.run('syn-key-imm', fnBad)).rejects.toBe(err);
    await flush();

    const fnGood = vi.fn(() => Promise.resolve('syn-ok'));
    await expect(sf.run('syn-key-imm', fnGood)).resolves.toBe('syn-ok');
    expect(fnBad).toHaveBeenCalledTimes(1);
    expect(fnGood).toHaveBeenCalledTimes(1);
  });

  it('古い実行が後から resolve しても新しい inflight を消さない', async () => {
    const sf = createSingleFlightByKey();
    const dOld = deferred();
    const dNew = deferred();
    const fnOld = vi.fn(() => dOld.promise);
    const fnNew = vi.fn(() => dNew.promise);

    const pOld = sf.run('syn-key-old', fnOld);
    const pNew = sf.run('syn-key-new', fnNew);
    expect(pNew).not.toBe(pOld);

    dOld.resolve('syn-old-done');
    await expect(pOld).resolves.toBe('syn-old-done');
    await flush();

    // 新しい実行はまだ進行中なので合流する
    const fnExtra = vi.fn(() => deferred().promise);
    expect(sf.run('syn-key-new', fnExtra)).toBe(pNew);
    expect(fnExtra).not.toHaveBeenCalled();
    expect(sf.joinCount()).toBe(1);

    dNew.resolve('syn-new-done');
    await expect(pNew).resolves.toBe('syn-new-done');
  });

  it('古い実行が後から reject しても新しい inflight を消さない', async () => {
    const sf = createSingleFlightByKey();
    const dOld = deferred();
    const dNew = deferred();
    const pOld = sf.run('syn-key-old2', () => dOld.promise);
    const pNew = sf.run('syn-key-new2', () => dNew.promise);

    const err = new Error('syn-old-error');
    dOld.reject(err);
    await expect(pOld).rejects.toBe(err);
    await flush();

    expect(sf.run('syn-key-new2', () => deferred().promise)).toBe(pNew);
    expect(sf.joinCount()).toBe(1);

    dNew.resolve('syn-new2-done');
    await expect(pNew).resolves.toBe('syn-new2-done');
  });

  it('空文字列 key は有効な key として合流し、空白や全角空白とは別 key になる', async () => {
    const sf = createSingleFlightByKey();
    const d = deferred();
    const fn = vi.fn(() => d.promise);
    const p1 = sf.run('', fn);
    expect(sf.run('', fn)).toBe(p1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sf.joinCount()).toBe(1);
    d.resolve('syn-empty');
    await expect(p1).resolves.toBe('syn-empty');
    await flush();

    const dSpace = deferred();
    const dFullSpace = deferred();
    const pSpace = sf.run(' ', () => dSpace.promise);
    const pFull = sf.run('　', () => dFullSpace.promise);
    expect(pFull).not.toBe(pSpace);
    dSpace.resolve('syn-space');
    dFullSpace.resolve('syn-full-space');
    await expect(pSpace).resolves.toBe('syn-space');
    await expect(pFull).resolves.toBe('syn-full-space');
  });

  it('null と undefined は互いに別 key で、それぞれ同値同士では合流する', async () => {
    const sf = createSingleFlightByKey();
    const dNull = deferred();
    const fnNull = vi.fn(() => dNull.promise);
    const pNull = sf.run(null, fnNull);
    expect(sf.run(null, fnNull)).toBe(pNull);
    expect(sf.joinCount()).toBe(1);

    const dUndef = deferred();
    const fnUndef = vi.fn(() => dUndef.promise);
    const pUndef = sf.run(undefined, fnUndef);
    expect(fnUndef).toHaveBeenCalledTimes(1);
    expect(pUndef).not.toBe(pNull);
    expect(sf.run(undefined, fnUndef)).toBe(pUndef);
    expect(sf.joinCount()).toBe(2);

    dNull.resolve('syn-null');
    dUndef.resolve('syn-undefined');
    await expect(pNull).resolves.toBe('syn-null');
    await expect(pUndef).resolves.toBe('syn-undefined');
  });

  it('NaN key は === で一致しないため合流せず毎回新規実行になる', async () => {
    const sf = createSingleFlightByKey();
    const d1 = deferred();
    const d2 = deferred();
    const fn1 = vi.fn(() => d1.promise);
    const fn2 = vi.fn(() => d2.promise);
    const p1 = sf.run(NaN, fn1);
    const p2 = sf.run(NaN, fn2);
    expect(fn1).toHaveBeenCalledTimes(1);
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(p2).not.toBe(p1);
    expect(sf.joinCount()).toBe(0);
    d1.resolve('syn-nan-1');
    d2.resolve('syn-nan-2');
    await expect(p1).resolves.toBe('syn-nan-1');
    await expect(p2).resolves.toBe('syn-nan-2');
  });

  it('0 と -0 は合流し、数値・文字列・BigInt の 1 は互いに別 key になる', async () => {
    const sf = createSingleFlightByKey();
    const dZero = deferred();
    const fnZero = vi.fn(() => dZero.promise);
    const pZero = sf.run(0, fnZero);
    expect(sf.run(-0, fnZero)).toBe(pZero);
    expect(sf.joinCount()).toBe(1);
    dZero.resolve('syn-zero');
    await expect(pZero).resolves.toBe('syn-zero');
    await flush();

    const dNum = deferred();
    const dStr = deferred();
    const dBig = deferred();
    const pNum = sf.run(1, () => dNum.promise);
    const pStr = sf.run('1', () => dStr.promise);
    const pBig = sf.run(1n, () => dBig.promise);
    expect(pStr).not.toBe(pNum);
    expect(pBig).not.toBe(pStr);
    expect(sf.joinCount()).toBe(1);
    dNum.resolve('syn-num');
    dStr.resolve('syn-str');
    dBig.resolve('syn-big');
    await expect(pNum).resolves.toBe('syn-num');
    await expect(pStr).resolves.toBe('syn-str');
    await expect(pBig).resolves.toBe('syn-big');
  });

  it('オブジェクト key は参照が同じときだけ合流し、Symbol key も同様である', async () => {
    const sf = createSingleFlightByKey();
    const keyObj = { id: 'syn-obj-1' };
    const d1 = deferred();
    const fn = vi.fn(() => d1.promise);
    const p1 = sf.run(keyObj, fn);
    expect(sf.run(keyObj, fn)).toBe(p1);
    expect(sf.joinCount()).toBe(1);

    const d2 = deferred();
    const fn2 = vi.fn(() => d2.promise);
    const p2 = sf.run({ id: 'syn-obj-1' }, fn2);
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(p2).not.toBe(p1);
    d1.resolve('syn-obj-a');
    d2.resolve('syn-obj-b');
    await expect(p1).resolves.toBe('syn-obj-a');
    await expect(p2).resolves.toBe('syn-obj-b');
    await flush();

    const sym = Symbol('syn-sym');
    const d3 = deferred();
    const fn3 = vi.fn(() => d3.promise);
    const p3 = sf.run(sym, fn3);
    expect(sf.run(sym, fn3)).toBe(p3);
    const d4 = deferred();
    const p4 = sf.run(Symbol('syn-sym'), () => d4.promise);
    expect(p4).not.toBe(p3);
    d3.resolve('syn-sym-a');
    d4.resolve('syn-sym-b');
    await expect(p3).resolves.toBe('syn-sym-a');
    await expect(p4).resolves.toBe('syn-sym-b');
  });

  it('大文字小文字・全角英字・絵文字 key は区別され、同一文字列では合流する', async () => {
    const sf = createSingleFlightByKey();
    const cases = [
      ['KEY', 'syn-upper'],
      ['key', 'syn-lower'],
      ['ＫＥＹ', 'syn-fullwidth'],
      ['🔑', 'syn-emoji'],
      ['🔑️', 'syn-emoji-vs16'],
      ['👨‍👩‍👧', 'syn-emoji-zwj'],
      ['あ', 'syn-hiragana'],
      ['ア', 'syn-katakana'],
    ];
    for (const [key, value] of cases) {
      const d = deferred();
      const fn = vi.fn(() => d.promise);
      const p = sf.run(key, fn);
      expect(sf.run(key, fn)).toBe(p);
      expect(fn).toHaveBeenCalledTimes(1);
      d.resolve(value);
      await expect(p).resolves.toBe(value);
      await flush();
    }
    expect(sf.joinCount()).toBe(cases.length);
  });

  it('巨大な key と巨大な解決値でも合流と受け渡しができる', async () => {
    const sf = createSingleFlightByKey();
    const hugeKey = `syn-${'x'.repeat(10000)}-🔑`;
    const hugeValue = 'y'.repeat(100000);
    const d = deferred();
    const fn = vi.fn(() => d.promise);
    const p1 = sf.run(hugeKey, fn);
    expect(sf.run(hugeKey, fn)).toBe(p1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sf.joinCount()).toBe(1);
    d.resolve(hugeValue);
    const got = await p1;
    expect(got).toBe(hugeValue);
    expect(got.length).toBe(100000);
  });

  it('解決値はそのまま返る: undefined / null / 0 / false / BigInt / オブジェクト参照', async () => {
    const sf = createSingleFlightByKey();
    const obj = { id: 'syn-value-obj' };
    const values = [undefined, null, 0, false, '', 9007199254740993n, obj];
    for (let i = 0; i < values.length; i += 1) {
      const key = `syn-value-${i}`;
      await expect(sf.run(key, () => Promise.resolve(values[i]))).resolves.toBe(values[i]);
      await flush();
    }
    expect(sf.joinCount()).toBe(0);
  });

  it('fn が同期的に throw した場合はそのまま throw し、inflight は残らず再実行できる', async () => {
    const sf = createSingleFlightByKey();
    const err = new Error('syn-sync-throw');
    const fnBad = vi.fn(() => {
      throw err;
    });
    expect(() => sf.run('syn-key-throw', fnBad)).toThrow(err);
    expect(fnBad).toHaveBeenCalledTimes(1);
    expect(sf.joinCount()).toBe(0);

    const fnGood = vi.fn(() => Promise.resolve('syn-after-throw'));
    await expect(sf.run('syn-key-throw', fnGood)).resolves.toBe('syn-after-throw');
    expect(fnGood).toHaveBeenCalledTimes(1);
  });

  it('fn が null / undefined の場合は TypeError で throw し、次回実行を妨げない', async () => {
    const sf = createSingleFlightByKey();
    expect(() => sf.run('syn-key-nofn', null)).toThrow(TypeError);
    expect(() => sf.run('syn-key-nofn', undefined)).toThrow(TypeError);
    expect(() => sf.run('syn-key-nofn')).toThrow(TypeError);
    expect(sf.joinCount()).toBe(0);
    await expect(
      sf.run('syn-key-nofn', () => Promise.resolve('syn-nofn-ok')),
    ).resolves.toBe('syn-nofn-ok');
  });

  it('引数なしの run は fn がないため TypeError になる', () => {
    const sf = createSingleFlightByKey();
    expect(() => sf.run()).toThrow(TypeError);
    expect(sf.joinCount()).toBe(0);
  });
});