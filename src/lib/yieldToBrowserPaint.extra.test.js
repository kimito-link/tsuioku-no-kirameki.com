import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { yieldToBrowserPaint, YIELD_PAINT_TIMEOUT_MS } from './yieldToBrowserPaint.js';

describe('yieldToBrowserPaint.extra', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function track(promise) {
    const state = { settled: false, count: 0, value: Symbol('unset') };
    promise.then((v) => {
      state.settled = true;
      state.count += 1;
      state.value = v;
    });
    return state;
  }

  it('YIELD_PAINT_TIMEOUT_MS is 32', () => {
    expect(YIELD_PAINT_TIMEOUT_MS).toBe(32);
    expect(typeof YIELD_PAINT_TIMEOUT_MS).toBe('number');
    expect(Number.isFinite(YIELD_PAINT_TIMEOUT_MS)).toBe(true);
  });

  it('resolves with undefined after 32ms and not at 31ms when requestAnimationFrame is undefined', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);

    const state = track(yieldToBrowserPaint());

    await vi.advanceTimersByTimeAsync(31);
    expect(state.settled).toBe(false);
    expect(state.count).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);
    expect(state.value).toBeUndefined();
  });

  it('resolves with undefined after 32ms and not at 31ms when requestAnimationFrame throws', async () => {
    vi.stubGlobal('requestAnimationFrame', () => {
      throw new Error('synthetic-raf-throw');
    });

    const state = track(yieldToBrowserPaint());

    await vi.advanceTimersByTimeAsync(31);
    expect(state.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);
    expect(state.value).toBeUndefined();
  });

  it('resolves with undefined after 32ms and not at 31ms when requestAnimationFrame is null', async () => {
    vi.stubGlobal('requestAnimationFrame', null);

    const state = track(yieldToBrowserPaint());

    await vi.advanceTimersByTimeAsync(31);
    expect(state.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.value).toBeUndefined();
  });

  it('resolves without waiting 32ms when requestAnimationFrame calls back immediately, calling rAF twice nested', async () => {
    let calls = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      calls += 1;
      cb();
      return calls;
    });

    const promise = yieldToBrowserPaint();
    // Both nested calls happen synchronously with an immediate stub.
    expect(calls).toBe(2);

    const state = track(promise);
    const value = await promise;
    expect(value).toBeUndefined();
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);
    expect(calls).toBe(2);

    // The pending timeout firing later must not resolve again.
    await vi.advanceTimersByTimeAsync(32);
    expect(state.count).toBe(1);
    expect(calls).toBe(2);
  });

  it('resolves after 32ms when requestAnimationFrame never calls its callback', async () => {
    let calls = 0;
    vi.stubGlobal('requestAnimationFrame', () => {
      calls += 1;
      return calls;
    });

    const state = track(yieldToBrowserPaint());
    expect(calls).toBe(1);

    await vi.advanceTimersByTimeAsync(31);
    expect(state.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);
    expect(state.value).toBeUndefined();
    expect(calls).toBe(1);
  });

  it('resolves after 32ms when outer rAF calls back but inner rAF stalls', async () => {
    let calls = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      calls += 1;
      if (calls === 1) cb();
      return calls;
    });

    const state = track(yieldToBrowserPaint());
    expect(calls).toBe(2);

    await vi.advanceTimersByTimeAsync(31);
    expect(state.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.value).toBeUndefined();
  });

  it('resolves only once even when both rAF and the timer finish', async () => {
    let rafCallback;
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      if (rafCallback === undefined) {
        rafCallback = cb;
        return 1;
      }
      // Inner rAF: invoke finish directly.
      cb();
      return 2;
    });

    const state = track(yieldToBrowserPaint());

    // Fire outer callback, which triggers inner callback -> finish.
    expect(typeof rafCallback).toBe('function');
    rafCallback();
    await Promise.resolve();
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);

    // Timer also fires, but the done guard prevents a second resolution.
    await vi.advanceTimersByTimeAsync(YIELD_PAINT_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.count).toBe(1);
    expect(state.value).toBeUndefined();
  });

  it('resolves only once when the timer fires before a late rAF callback', async () => {
    const callbacks = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      callbacks.push(cb);
      return callbacks.length;
    });

    const state = track(yieldToBrowserPaint());

    await vi.advanceTimersByTimeAsync(32);
    expect(state.settled).toBe(true);
    expect(state.count).toBe(1);

    // Late rAF chain must not resolve again.
    callbacks[0]();
    expect(callbacks).toHaveLength(2);
    callbacks[1]();
    await Promise.resolve();
    expect(state.count).toBe(1);
  });

  it('returns a Promise in every environment', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const promise = yieldToBrowserPaint();
    expect(promise).toBeInstanceOf(Promise);
    await vi.advanceTimersByTimeAsync(32);
    await expect(promise).resolves.toBeUndefined();
  });

  it('supports concurrent calls independently when requestAnimationFrame is undefined', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);

    const states = [
      track(yieldToBrowserPaint()),
      track(yieldToBrowserPaint()),
      track(yieldToBrowserPaint()),
    ];

    await vi.advanceTimersByTimeAsync(31);
    expect(states.every((s) => !s.settled)).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(states.every((s) => s.settled && s.count === 1 && s.value === undefined)).toBe(true);
  });

  it('supports concurrent calls with an immediate requestAnimationFrame', async () => {
    let calls = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      calls += 1;
      cb();
      return calls;
    });

    const values = await Promise.all([
      yieldToBrowserPaint(),
      yieldToBrowserPaint(),
      yieldToBrowserPaint(),
    ]);

    expect(values).toEqual([undefined, undefined, undefined]);
    expect(calls).toBe(6);
  });

  const ignoredArgs = [
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'empty-string', value: '' },
    { label: 'zero', value: 0 },
    { label: 'negative-number', value: -1 },
    { label: 'huge-number', value: Number.MAX_SAFE_INTEGER },
    { label: 'infinity', value: Number.POSITIVE_INFINITY },
    { label: 'nan', value: Number.NaN },
    { label: 'boolean-true', value: true },
    { label: 'synthetic-object', value: { id: 'synthetic-001', label: 'test-only' } },
    { label: 'synthetic-array', value: ['synthetic-a', 'synthetic-b'] },
    { label: 'fullwidth-text', value: 'ＡＢＣａｂｃ１２３！？' },
    { label: 'emoji-text', value: '🎨✨🧪📝' },
    { label: 'mixed-fullwidth-emoji', value: 'テスト🎨Ａ１' },
    { label: 'huge-string', value: 'a'.repeat(10000) },
    { label: 'huge-fullwidth-string', value: 'あ'.repeat(5000) },
    { label: 'huge-emoji-string', value: '🎨'.repeat(2000) },
  ];

  it.each(ignoredArgs)(
    'ignores extra argument ($label) and resolves via timeout when rAF stalls',
    async ({ value }) => {
      vi.stubGlobal('requestAnimationFrame', () => 1);

      const state = track(yieldToBrowserPaint(value));

      await vi.advanceTimersByTimeAsync(31);
      expect(state.settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(state.settled).toBe(true);
      expect(state.value).toBeUndefined();
    },
  );

  it.each(ignoredArgs)(
    'ignores extra argument ($label) and resolves early with an immediate rAF',
    async ({ value }) => {
      let calls = 0;
      vi.stubGlobal('requestAnimationFrame', (cb) => {
        calls += 1;
        cb();
        return calls;
      });

      await expect(yieldToBrowserPaint(value)).resolves.toBeUndefined();
      expect(calls).toBe(2);
    },
  );

  it('does not throw synchronously when requestAnimationFrame throws', () => {
    vi.stubGlobal('requestAnimationFrame', () => {
      throw new Error('synthetic-raf-error-🎨');
    });

    expect(() => yieldToBrowserPaint()).not.toThrow();
  });

  it('does not throw synchronously for a non-function requestAnimationFrame', async () => {
    vi.stubGlobal('requestAnimationFrame', 'not-a-function-ＡＢＣ');

    let promise;
    expect(() => {
      promise = yieldToBrowserPaint();
    }).not.toThrow();

    const state = track(promise);
    await vi.advanceTimersByTimeAsync(32);
    expect(state.settled).toBe(true);
    expect(state.value).toBeUndefined();
  });
});