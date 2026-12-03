import { describe, it, expect, vi } from 'vitest';
import { createShortLivedMemo } from './shortLivedMemo.js';

function makeClock(start = 0) {
  let t = start;
  return {
    now: () => t,
    set: (v) => {
      t = v;
    },
    advance: (d) => {
      t += d;
    },
  };
}

function makeCountingFn() {
  let n = 0;
  const fn = vi.fn(async (k) => {
    n += 1;
    return `syn-value:${k}:${n}`;
  });
  return { fn, count: () => n };
}

describe('createShortLivedMemo', () => {
  it('同じキーは ttlMs の内側では使い回され、fn は 1 回だけ呼ばれる', async () => {
    const clock = makeClock(1000);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('syn-key-1')).resolves.toBe('syn-value:syn-key-1:1');
    await expect(memo.get('syn-key-1')).resolves.toBe('syn-value:syn-key-1:1');
    clock.set(1099);
    await expect(memo.get('syn-key-1')).resolves.toBe('syn-value:syn-key-1:1');

    expect(count()).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('syn-key-1');
    expect(memo.stats()).toEqual({ calls: 3, hits: 2 });
  });

  it('ヒットしたときはまったく同じ Promise が返る', async () => {
    const clock = makeClock(0);
    const { fn } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    const p1 = memo.get('syn-same-promise');
    const p2 = memo.get('syn-same-promise');
    expect(p2).toBe(p1);
    await expect(p1).resolves.toBe('syn-value:syn-same-promise:1');

    const p3 = memo.get('syn-same-promise');
    expect(p3).toBe(p1);
    expect(memo.stats()).toEqual({ calls: 3, hits: 2 });
  });

  it('答えを待っている間の重複呼び出しもまとめられる', async () => {
    const clock = makeClock(0);
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const fn = vi.fn(async (k) => {
      await gate;
      return `syn-pending:${k}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    const p1 = memo.get('syn-pending-key');
    const p2 = memo.get('syn-pending-key');
    const p3 = memo.get('syn-pending-key');
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);

    await Promise.resolve();
    await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(1);

    release();
    await expect(p1).resolves.toBe('syn-pending:syn-pending-key');
    await expect(p2).resolves.toBe('syn-pending:syn-pending-key');
    expect(memo.stats()).toEqual({ calls: 3, hits: 2 });
  });

  it('ttlMs ちょうどでは切れ、外側でも再び呼ばれる（ヒットでは寿命が延びない）', async () => {
    const clock = makeClock(1000);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:1');
    clock.set(1090);
    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:1');
    // 最初の取得からちょうど 100ms。直前にヒットしても延びない
    clock.set(1100);
    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:2');
    clock.set(1199);
    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:2');
    clock.set(1200);
    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:3');
    clock.set(9999);
    await expect(memo.get('syn-boundary')).resolves.toBe('syn-value:syn-boundary:4');

    expect(count()).toBe(4);
    expect(memo.stats()).toEqual({ calls: 6, hits: 2 });
  });

  it('ttlMs を省略すると既定の 400ms が使われる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { now: clock.now });

    await expect(memo.get('syn-default-ttl')).resolves.toBe('syn-value:syn-default-ttl:1');
    clock.set(399);
    await expect(memo.get('syn-default-ttl')).resolves.toBe('syn-value:syn-default-ttl:1');
    clock.set(400);
    await expect(memo.get('syn-default-ttl')).resolves.toBe('syn-value:syn-default-ttl:2');

    expect(count()).toBe(2);
    expect(memo.stats()).toEqual({ calls: 3, hits: 1 });
  });

  it('ttlMs が null / undefined のときも既定の 400ms になる', async () => {
    for (const ttlMs of [null, undefined]) {
      const clock = makeClock(0);
      const { fn, count } = makeCountingFn();
      const memo = createShortLivedMemo(fn, { ttlMs, now: clock.now });

      await memo.get('syn-nullish-ttl');
      clock.set(399);
      await memo.get('syn-nullish-ttl');
      expect(count()).toBe(1);
      clock.set(400);
      await memo.get('syn-nullish-ttl');
      expect(count()).toBe(2);
    }
  });

  it('ttlMs が文字列の数値なら数値として解釈される', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: '100', now: clock.now });

    await memo.get('syn-string-ttl');
    clock.set(99);
    await memo.get('syn-string-ttl');
    expect(count()).toBe(1);
    clock.set(100);
    await memo.get('syn-string-ttl');
    expect(count()).toBe(2);
  });

  it('ttlMs が 0 のときは同じ時刻でも使い回されない', async () => {
    const clock = makeClock(5000);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 0, now: clock.now });

    await expect(memo.get('syn-zero-ttl')).resolves.toBe('syn-value:syn-zero-ttl:1');
    await expect(memo.get('syn-zero-ttl')).resolves.toBe('syn-value:syn-zero-ttl:2');
    await expect(memo.get('syn-zero-ttl')).resolves.toBe('syn-value:syn-zero-ttl:3');

    expect(count()).toBe(3);
    expect(memo.stats()).toEqual({ calls: 3, hits: 0 });
  });

  it('ttlMs が負数のときは 0 に丸められ、使い回されない', async () => {
    const clock = makeClock(5000);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: -250, now: clock.now });

    await expect(memo.get('syn-negative-ttl')).resolves.toBe('syn-value:syn-negative-ttl:1');
    await expect(memo.get('syn-negative-ttl')).resolves.toBe('syn-value:syn-negative-ttl:2');

    expect(count()).toBe(2);
    expect(memo.stats()).toEqual({ calls: 2, hits: 0 });
  });

  it('ttlMs が NaN のときは比較が常に false になり使い回されない', async () => {
    const clock = makeClock(5000);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: NaN, now: clock.now });

    await memo.get('syn-nan-ttl');
    await memo.get('syn-nan-ttl');

    expect(count()).toBe(2);
    expect(memo.stats()).toEqual({ calls: 2, hits: 0 });
  });

  it('違うキーは別々に呼ばれ、別々に使い回される', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('syn-a')).resolves.toBe('syn-value:syn-a:1');
    await expect(memo.get('syn-b')).resolves.toBe('syn-value:syn-b:2');
    await expect(memo.get('syn-a')).resolves.toBe('syn-value:syn-a:1');
    await expect(memo.get('syn-b')).resolves.toBe('syn-value:syn-b:2');

    expect(count()).toBe(2);
    expect(fn.mock.calls.map((c) => c[0])).toEqual(['syn-a', 'syn-b']);
    expect(memo.stats()).toEqual({ calls: 4, hits: 2 });
  });

  it('key の null / undefined / 空文字はすべて空文字キーに寄せられる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get(null)).resolves.toBe('syn-value::1');
    await expect(memo.get(undefined)).resolves.toBe('syn-value::1');
    await expect(memo.get('')).resolves.toBe('syn-value::1');
    await expect(memo.get()).resolves.toBe('syn-value::1');

    expect(count()).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('');
    expect(memo.stats()).toEqual({ calls: 4, hits: 3 });
  });

  it('key の数値・真偽値・BigInt・NaN は文字列化されて fn に渡る', async () => {
    const clock = makeClock(0);
    const seen = [];
    const fn = vi.fn(async (k) => {
      seen.push(k);
      return `syn-typed:${k}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get(123)).resolves.toBe('syn-typed:123');
    await expect(memo.get('123')).resolves.toBe('syn-typed:123');
    await expect(memo.get(0)).resolves.toBe('syn-typed:0');
    await expect(memo.get('0')).resolves.toBe('syn-typed:0');
    await expect(memo.get(-0)).resolves.toBe('syn-typed:0');
    await expect(memo.get(-42)).resolves.toBe('syn-typed:-42');
    await expect(memo.get(1.5)).resolves.toBe('syn-typed:1.5');
    await expect(memo.get(true)).resolves.toBe('syn-typed:true');
    await expect(memo.get('true')).resolves.toBe('syn-typed:true');
    await expect(memo.get(false)).resolves.toBe('syn-typed:false');
    await expect(memo.get(10n)).resolves.toBe('syn-typed:10');
    await expect(memo.get(10)).resolves.toBe('syn-typed:10');
    await expect(memo.get(NaN)).resolves.toBe('syn-typed:NaN');
    await expect(memo.get('NaN')).resolves.toBe('syn-typed:NaN');

    expect(seen).toEqual(['123', '0', '-42', '1.5', 'true', 'false', '10', 'NaN']);
    expect(memo.stats()).toEqual({ calls: 14, hits: 6 });
  });

  it('key のオブジェクトや配列や Symbol も文字列化される', async () => {
    const clock = makeClock(0);
    const seen = [];
    const fn = vi.fn(async (k) => {
      seen.push(k);
      return `syn-obj:${k}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get({})).resolves.toBe('syn-obj:[object Object]');
    await expect(memo.get({ syn: 1 })).resolves.toBe('syn-obj:[object Object]');
    await expect(memo.get([])).resolves.toBe('syn-obj:');
    await expect(memo.get(['syn-x', 'syn-y'])).resolves.toBe('syn-obj:syn-x,syn-y');
    await expect(memo.get(Symbol('syn-mark'))).resolves.toBe('syn-obj:Symbol(syn-mark)');

    expect(seen).toEqual(['[object Object]', '', 'syn-x,syn-y', 'Symbol(syn-mark)']);
    expect(memo.stats()).toEqual({ calls: 5, hits: 1 });
  });

  it('全角文字のキーは半角のキーとは別物として扱われる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('ABC123')).resolves.toBe('syn-value:ABC123:1');
    await expect(memo.get('ＡＢＣ１２３')).resolves.toBe('syn-value:ＡＢＣ１２３:2');
    await expect(memo.get('ＡＢＣ１２３')).resolves.toBe('syn-value:ＡＢＣ１２３:2');
    await expect(memo.get('あいうえお')).resolves.toBe('syn-value:あいうえお:3');
    await expect(memo.get('あいうえお')).resolves.toBe('syn-value:あいうえお:3');

    expect(count()).toBe(3);
    expect(memo.stats()).toEqual({ calls: 5, hits: 2 });
  });

  it('絵文字を含むキーもそのままキーになり、違う絵文字は別キーになる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('🚀')).resolves.toBe('syn-value:🚀:1');
    await expect(memo.get('🚀')).resolves.toBe('syn-value:🚀:1');
    await expect(memo.get('🚀✨')).resolves.toBe('syn-value:🚀✨:2');
    await expect(memo.get('✨')).resolves.toBe('syn-value:✨:3');
    await expect(memo.get('👨‍👩‍👧')).resolves.toBe('syn-value:👨‍👩‍👧:4');
    await expect(memo.get('👨‍👩‍👧')).resolves.toBe('syn-value:👨‍👩‍👧:4');

    expect(count()).toBe(4);
    expect(memo.stats()).toEqual({ calls: 6, hits: 2 });
  });

  it('空白だけのキーや前後に空白のあるキーは空文字とは別キーになる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await memo.get('');
    await memo.get(' ');
    await memo.get('  syn-key  ');
    await memo.get('syn-key');
    await memo.get(' ');
    await memo.get('syn-key');

    expect(count()).toBe(4);
    expect(fn.mock.calls.map((c) => c[0])).toEqual(['', ' ', '  syn-key  ', 'syn-key']);
    expect(memo.stats()).toEqual({ calls: 6, hits: 2 });
  });

  it('巨大なキーでもそのまま扱われ、使い回しも効く', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    const hugeKey = `syn-huge-${'x'.repeat(10000)}`;
    const first = await memo.get(hugeKey);
    expect(first.startsWith('syn-value:syn-huge-')).toBe(true);
    expect(first.length).toBe('syn-value:'.length + hugeKey.length + ':1'.length);
    await expect(memo.get(hugeKey)).resolves.toBe(first);
    await expect(memo.get(`${hugeKey}y`)).resolves.not.toBe(first);

    expect(count()).toBe(2);
    expect(memo.stats()).toEqual({ calls: 3, hits: 1 });
  });

  it('巨大な値・全角や絵文字を含む値もそのまま返り、使い回される', async () => {
    const clock = makeClock(0);
    const hugeValue = `${'あ'.repeat(5000)}🚀✨`;
    const fn = vi.fn(async () => hugeValue);
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    const v1 = await memo.get('syn-huge-value');
    expect(v1).toBe(hugeValue);
    expect(v1.length).toBe(hugeValue.length);
    await expect(memo.get('syn-huge-value')).resolves.toBe(hugeValue);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('fn が undefined / null / 0 / 空文字を返しても使い回される', async () => {
    const clock = makeClock(0);
    const values = new Map([
      ['syn-undefined', undefined],
      ['syn-null', null],
      ['syn-zero', 0],
      ['syn-empty', ''],
    ]);
    const fn = vi.fn(async (k) => values.get(k));
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('syn-undefined')).resolves.toBeUndefined();
    await expect(memo.get('syn-undefined')).resolves.toBeUndefined();
    await expect(memo.get('syn-null')).resolves.toBeNull();
    await expect(memo.get('syn-null')).resolves.toBeNull();
    await expect(memo.get('syn-zero')).resolves.toBe(0);
    await expect(memo.get('syn-zero')).resolves.toBe(0);
    await expect(memo.get('syn-empty')).resolves.toBe('');
    await expect(memo.get('syn-empty')).resolves.toBe('');

    expect(fn).toHaveBeenCalledTimes(4);
    expect(memo.stats()).toEqual({ calls: 8, hits: 4 });
  });

  it('maxKeys を超えると最古のキーが捨てられる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now, maxKeys: 2 });

    await memo.get('syn-old-1');
    await memo.get('syn-old-2');
    await expect(memo.get('syn-old-1')).resolves.toBe('syn-value:syn-old-1:1');
    expect(count()).toBe(2);

    // 3 件目で最古の syn-old-1 が捨てられる
    await memo.get('syn-old-3');
    expect(count()).toBe(3);
    await expect(memo.get('syn-old-2')).resolves.toBe('syn-value:syn-old-2:2');
    await expect(memo.get('syn-old-3')).resolves.toBe('syn-value:syn-old-3:3');
    await expect(memo.get('syn-old-1')).resolves.toBe('syn-value:syn-old-1:4');
    expect(count()).toBe(4);
  });

  it('maxKeys を省略すると既定の 8 件まで残り、9 件目で最古が捨てられる', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    for (let i = 1; i <= 8; i += 1) {
      await memo.get(`syn-slot-${i}`);
    }
    expect(count()).toBe(8);
    for (let i = 1; i <= 8; i += 1) {
      await memo.get(`syn-slot-${i}`);
    }
    expect(count()).toBe(8);

    await memo.get('syn-slot-9');
    expect(count()).toBe(9);
    // syn-slot-2 はまだ残っていることを先に確かめる
    await expect(memo.get('syn-slot-2')).resolves.toBe('syn-value:syn-slot-2:2');
    expect(count()).toBe(9);
    // 最古の syn-slot-1 だけが捨てられている
    await memo.get('syn-slot-1');
    expect(count()).toBe(10);
  });

  it('maxKeys が 0 や負数なら 1 に丸められ、常に最新の 1 件だけが残る', async () => {
    for (const maxKeys of [0, -3]) {
      const clock = makeClock(0);
      const { fn, count } = makeCountingFn();
      const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now, maxKeys });

      await memo.get('syn-only-a');
      await memo.get('syn-only-b');
      await expect(memo.get('syn-only-b')).resolves.toBe('syn-value:syn-only-b:2');
      await memo.get('syn-only-a');
      expect(count()).toBe(3);
    }
  });

  it('maxKeys が小数なら size との単純比較で効く（2.5 なら 3 件目で最古が落ちる）', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now, maxKeys: 2.5 });

    await memo.get('syn-frac-1');
    await memo.get('syn-frac-2');
    await memo.get('syn-frac-1');
    expect(count()).toBe(2);
    await memo.get('syn-frac-3');
    expect(count()).toBe(3);
    await memo.get('syn-frac-2');
    expect(count()).toBe(3);
    await memo.get('syn-frac-1');
    expect(count()).toBe(4);
  });

  it('maxKeys が NaN のときは上限比較が常に false になり何も捨てられない', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now, maxKeys: NaN });

    for (let i = 1; i <= 10; i += 1) {
      await memo.get(`syn-nan-max-${i}`);
    }
    expect(count()).toBe(10);
    for (let i = 1; i <= 10; i += 1) {
      await memo.get(`syn-nan-max-${i}`);
    }
    expect(count()).toBe(10);
    expect(memo.stats()).toEqual({ calls: 20, hits: 10 });
  });

  it('reject した答えは使い回されず、次回は呼び直される', async () => {
    const clock = makeClock(0);
    let attempts = 0;
    const fn = vi.fn(async (k) => {
      attempts += 1;
      if (attempts === 1) throw new Error('syn-failure-1');
      return `syn-recovered:${k}:${attempts}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    await expect(memo.get('syn-flaky')).rejects.toThrow('syn-failure-1');
    await expect(memo.get('syn-flaky')).resolves.toBe('syn-recovered:syn-flaky:2');
    await expect(memo.get('syn-flaky')).resolves.toBe('syn-recovered:syn-flaky:2');

    expect(fn).toHaveBeenCalledTimes(2);
    expect(memo.stats()).toEqual({ calls: 3, hits: 1 });
  });

  it('同期待ちの重複が reject したときも、次回は呼び直される', async () => {
    const clock = makeClock(0);
    let attempts = 0;
    const fn = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('syn-failure-concurrent');
      return 'syn-after-failure';
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    const p1 = memo.get('syn-flaky-concurrent');
    const p2 = memo.get('syn-flaky-concurrent');
    expect(p2).toBe(p1);
    await expect(p1).rejects.toThrow('syn-failure-concurrent');
    await expect(p2).rejects.toThrow('syn-failure-concurrent');

    await expect(memo.get('syn-flaky-concurrent')).resolves.toBe('syn-after-failure');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(memo.stats()).toEqual({ calls: 3, hits: 1 });
  });

  it('fn が同期的に throw しても reject として扱われ、使い回されない', async () => {
    const clock = makeClock(0);
    let attempts = 0;
    const fn = vi.fn((k) => {
      attempts += 1;
      if (attempts === 1) throw new Error('syn-sync-failure');
      return Promise.resolve(`syn-sync-ok:${k}`);
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    await expect(memo.get('syn-sync')).rejects.toThrow('syn-sync-failure');
    await expect(memo.get('syn-sync')).resolves.toBe('syn-sync-ok:syn-sync');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('あるキーの reject は他のキーのキャッシュを消さない', async () => {
    const clock = makeClock(0);
    const fn = vi.fn(async (k) => {
      if (k === 'syn-bad') throw new Error('syn-bad-failure');
      return `syn-good-value:${k}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    await expect(memo.get('syn-good')).resolves.toBe('syn-good-value:syn-good');
    await expect(memo.get('syn-bad')).rejects.toThrow('syn-bad-failure');
    await expect(memo.get('syn-good')).resolves.toBe('syn-good-value:syn-good');
    await expect(memo.get('syn-bad')).rejects.toThrow('syn-bad-failure');

    expect(fn).toHaveBeenCalledTimes(3);
    expect(memo.stats()).toEqual({ calls: 4, hits: 1 });
  });

  it('期限切れ後に reject した新しい答えも使い回されず、その次は呼び直される', async () => {
    const clock = makeClock(0);
    let attempts = 0;
    const fn = vi.fn(async () => {
      attempts += 1;
      if (attempts === 2) throw new Error('syn-expired-failure');
      return `syn-attempt-${attempts}`;
    });
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await expect(memo.get('syn-expire-flaky')).resolves.toBe('syn-attempt-1');
    clock.set(100);
    await expect(memo.get('syn-expire-flaky')).rejects.toThrow('syn-expired-failure');
    clock.set(101);
    await expect(memo.get('syn-expire-flaky')).resolves.toBe('syn-attempt-3');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('clear すると全キーが捨てられ、次回は呼び直される', async () => {
    const clock = makeClock(0);
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    await memo.get('syn-clear-a');
    await memo.get('syn-clear-b');
    await memo.get('syn-clear-a');
    expect(count()).toBe(2);

    memo.clear();
    await expect(memo.get('syn-clear-a')).resolves.toBe('syn-value:syn-clear-a:3');
    await expect(memo.get('syn-clear-b')).resolves.toBe('syn-value:syn-clear-b:4');
    expect(count()).toBe(4);
  });

  it('clear は空でも安全で、stats はリセットされない', async () => {
    const clock = makeClock(0);
    const { fn } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 1000, now: clock.now });

    expect(memo.stats()).toEqual({ calls: 0, hits: 0 });
    memo.clear();
    memo.clear();
    expect(memo.stats()).toEqual({ calls: 0, hits: 0 });

    await memo.get('syn-clear-stats');
    await memo.get('syn-clear-stats');
    expect(memo.stats()).toEqual({ calls: 2, hits: 1 });

    memo.clear();
    expect(memo.stats()).toEqual({ calls: 2, hits: 1 });

    await memo.get('syn-clear-stats');
    expect(memo.stats()).toEqual({ calls: 3, hits: 1 });
  });

  it('stats は calls と hits だけを返し、ミスでは hits が増えない', async () => {
    const clock = makeClock(0);
    const { fn } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    expect(memo.stats()).toEqual({ calls: 0, hits: 0 });
    await memo.get('syn-stats-1');
    expect(memo.stats()).toEqual({ calls: 1, hits: 0 });
    await memo.get('syn-stats-2');
    expect(memo.stats()).toEqual({ calls: 2, hits: 0 });
    await memo.get('syn-stats-1');
    await memo.get('syn-stats-2');
    expect(memo.stats()).toEqual({ calls: 4, hits: 2 });
    clock.set(100);
    await memo.get('syn-stats-1');
    expect(memo.stats()).toEqual({ calls: 5, hits: 2 });
    expect(Object.keys(memo.stats()).sort()).toEqual(['calls', 'hits']);
  });

  it('stats の戻り値を書き換えても内部の集計には影響しない', async () => {
    const clock = makeClock(0);
    const { fn } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 100, now: clock.now });

    await memo.get('syn-stats-copy');
    const snapshot = memo.stats();
    snapshot.calls = 9999;
    snapshot.hits = 9999;
    expect(memo.stats()).toEqual({ calls: 1, hits: 0 });
  });

  it('複数のメモは互いに影響しない', async () => {
    const clock = makeClock(0);
    const a = makeCountingFn();
    const b = makeCountingFn();
    const memoA = createShortLivedMemo(a.fn, { ttlMs: 100, now: clock.now });
    const memoB = createShortLivedMemo(b.fn, { ttlMs: 100, now: clock.now });

    await memoA.get('syn-shared-key');
    await memoB.get('syn-shared-key');
    expect(a.count()).toBe(1);
    expect(b.count()).toBe(1);

    memoA.clear();
    await memoA.get('syn-shared-key');
    await memoB.get('syn-shared-key');
    expect(a.count()).toBe(2);
    expect(b.count()).toBe(1);
    expect(memoA.stats()).toEqual({ calls: 2, hits: 0 });
    expect(memoB.stats()).toEqual({ calls: 2, hits: 1 });
  });

  it('now を省略すると実時計でも短時間の再呼び出しはヒットする', async () => {
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn, { ttlMs: 60000 });

    await memo.get('syn-real-clock');
    await memo.get('syn-real-clock');
    expect(count()).toBe(1);
    expect(memo.stats()).toEqual({ calls: 2, hits: 1 });
  });

  it('opts 自体を省略しても既定値で動作する', async () => {
    const { fn, count } = makeCountingFn();
    const memo = createShortLivedMemo(fn);

    await expect(memo.get('syn-no-opts')).resolves.toBe('syn-value:syn-no-opts:1');
    await expect(memo.get('syn-no-opts')).resolves.toBe('syn-value:syn-no-opts:1');
    expect(count()).toBe(1);
    expect(memo.stats()).toEqual({ calls: 2, hits: 1 });
  });
});