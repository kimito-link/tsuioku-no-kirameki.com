import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRefreshCoalescer } from './refreshCoalescer.js';

// src/lib/refreshCoalescer.extra.test.js
// Synthetic fixtures only. Expectations are grounded in refreshCoalescer.js:
// - gapMs = Number.isFinite(opts.gapMs) ? Math.max(0, opts.gapMs) : 100
// - setTimer defaults to setTimeout, gap is only awaited between runs, only when gapMs > 0
// - request() while active sets dirty and returns the same running promise
// - loop() clears dirty before each run, remembers only the first error,
//   continues while dirty, sets active=false before throwing the first error

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(times = 10) {
  for (let i = 0; i < times; i += 1) {
    await Promise.resolve();
  }
}

// Injected timer that records ms and fires immediately.
function immediateTimer() {
  const calls = [];
  const setTimer = vi.fn((fn, ms) => {
    calls.push(ms);
    fn();
    return calls.length;
  });
  return { calls, setTimer };
}

// Injected timer that records ms and fires only when the test says so.
function manualTimer() {
  const calls = [];
  const pending = [];
  const setTimer = vi.fn((fn, ms) => {
    calls.push(ms);
    pending.push(fn);
    return pending.length;
  });
  const fireNext = () => {
    const fn = pending.shift();
    if (fn) fn();
  };
  return { calls, pending, setTimer, fireNext };
}

describe('createRefreshCoalescer - basic coalescing', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('isRunning is false initially, true synchronously after request, false after completion, and run runs once for a single request', async () => {
    const run = vi.fn(() => Promise.resolve());
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    expect(c.isRunning()).toBe(false);
    const p = c.request();
    expect(c.isRunning()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    await expect(p).resolves.toBeUndefined();
    expect(c.isRunning()).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('many requests during a run coalesce to exactly 2 runs in total', async () => {
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p1 = c.request();
    const extras = [];
    for (let i = 0; i < 10; i += 1) extras.push(c.request());
    expect(c.isRunning()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);

    gate.resolve(undefined);
    await expect(p1).resolves.toBeUndefined();
    await Promise.all(extras);
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });

  it('1000 requests during a run still coalesce to exactly 2 runs', async () => {
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p1 = c.request();
    for (let i = 0; i < 1000; i += 1) c.request();
    gate.resolve(undefined);
    await p1;
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('coalesced requests return the same promise object as the first request', async () => {
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p1 = c.request();
    const p2 = c.request();
    const p3 = c.request();
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);
    gate.resolve(undefined);
    await p1;
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('coalesced promise resolves only after the last (second) run finishes, not after the first', async () => {
    const first = deferred();
    const second = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? first.promise : second.promise;
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    let settled = false;
    c.request();
    const p2 = c.request();
    p2.then(() => {
      settled = true;
    });

    first.resolve(undefined);
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(2);
    expect(settled).toBe(false);
    expect(c.isRunning()).toBe(true);

    second.resolve(undefined);
    await expect(p2).resolves.toBeUndefined();
    expect(settled).toBe(true);
    expect(c.isRunning()).toBe(false);
  });

  it('a request after completion starts a fresh run', async () => {
    const run = vi.fn(() => Promise.resolve());
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    await c.request();
    expect(run).toHaveBeenCalledTimes(1);
    expect(c.isRunning()).toBe(false);

    const p = c.request();
    expect(c.isRunning()).toBe(true);
    await p;
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });

  it('requests during the second run cause a third run, still coalesced to one extra', async () => {
    const gates = [deferred(), deferred(), deferred()];
    let calls = 0;
    const run = vi.fn(() => {
      const gate = gates[calls];
      calls += 1;
      return gate ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p1 = c.request();
    c.request(); // dirty for run 2
    gates[0].resolve(undefined);
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(2);

    c.request(); // dirty for run 3, during run 2
    c.request();
    gates[1].resolve(undefined);
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(3);

    gates[2].resolve(undefined);
    await p1;
    expect(run).toHaveBeenCalledTimes(3);
    expect(c.isRunning()).toBe(false);
  });

  it('a request arriving during the gap does not create a third run and is satisfied by the second run', async () => {
    const timer = manualTimer();
    const run = vi.fn(() => Promise.resolve());
    const c = createRefreshCoalescer(run, { gapMs: 30, setTimer: timer.setTimer });

    const p = c.request();
    c.request(); // dirty for run 2
    await flushMicrotasks();
    // First run finished, now waiting in gap before run 2.
    expect(run).toHaveBeenCalledTimes(1);
    expect(timer.calls).toEqual([30]);
    expect(c.isRunning()).toBe(true);

    c.request(); // during gap: dirty is cleared just before run 2 starts
    timer.fireNext();
    await expect(p).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });
});

describe('createRefreshCoalescer - gapMs and setTimer', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gapMs 0: injected timer is never called even for a coalesced run', async () => {
    const timer = immediateTimer();
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0, setTimer: timer.setTimer });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await p;
    expect(run).toHaveBeenCalledTimes(2);
    expect(timer.setTimer).not.toHaveBeenCalled();
  });

  it.each([-1, -100, -0.5, Number.MIN_SAFE_INTEGER])(
    'negative gapMs (%s) is treated as 0: injected timer is never called',
    async (gapMs) => {
      const timer = immediateTimer();
      const gate = deferred();
      let calls = 0;
      const run = vi.fn(() => {
        calls += 1;
        return calls === 1 ? gate.promise : Promise.resolve();
      });
      const c = createRefreshCoalescer(run, { gapMs, setTimer: timer.setTimer });

      const p = c.request();
      c.request();
      gate.resolve(undefined);
      await p;
      expect(run).toHaveBeenCalledTimes(2);
      expect(timer.setTimer).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['NaN', Number.NaN],
    ['undefined', undefined],
    ['null', null],
    ['empty string', ''],
    ['numeric string', '50'],
    ['fullwidth numeric string', '１００'],
    ['emoji string', '😀😀'],
    ['fullwidth text', 'ＡＢＣ'],
    ['boolean true', true],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
  ])('non-finite / non-number gapMs (%s) falls back to default 100', async (_label, gapMs) => {
    const timer = immediateTimer();
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs, setTimer: timer.setTimer });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await p;
    expect(run).toHaveBeenCalledTimes(2);
    expect(timer.calls).toEqual([100]);
  });

  it('omitted opts and omitted gapMs both use default 100 for the gap', async () => {
    const timer1 = immediateTimer();
    // opts omitted entirely: default timer is setTimeout, so only check a single run there.
    const single = vi.fn(() => Promise.resolve());
    const c1 = createRefreshCoalescer(single);
    await c1.request();
    expect(single).toHaveBeenCalledTimes(1);

    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c2 = createRefreshCoalescer(run, { setTimer: timer1.setTimer });
    const p = c2.request();
    c2.request();
    gate.resolve(undefined);
    await p;
    expect(timer1.calls).toEqual([100]);
  });

  it('injected setTimer is called exactly once between two runs, with the exact gapMs, and not before the first or after the last run', async () => {
    const timer = immediateTimer();
    const order = [];
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      order.push(`run${calls}`);
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const setTimer = vi.fn((fn, ms) => {
      order.push(`timer:${ms}`);
      fn();
    });
    const c = createRefreshCoalescer(run, { gapMs: 42, setTimer });

    const p = c.request();
    expect(setTimer).not.toHaveBeenCalled();
    c.request();
    gate.resolve(undefined);
    await p;
    expect(setTimer).toHaveBeenCalledTimes(1);
    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 42);
    expect(order).toEqual(['run1', 'timer:42', 'run2']);
    expect(timer.calls).toEqual([]);
  });

  it('gap is called once per extra run: 3 runs produce 2 gaps with the same gapMs', async () => {
    const timer = immediateTimer();
    const gates = [deferred(), deferred(), deferred()];
    let calls = 0;
    const run = vi.fn(() => {
      const gate = gates[calls];
      calls += 1;
      return gate ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 7, setTimer: timer.setTimer });

    const p = c.request();
    c.request();
    gates[0].resolve(undefined);
    await flushMicrotasks();
    c.request();
    gates[1].resolve(undefined);
    await flushMicrotasks();
    gates[2].resolve(undefined);
    await p;
    expect(run).toHaveBeenCalledTimes(3);
    expect(timer.calls).toEqual([7, 7]);
  });

  it('huge finite gapMs is passed through unchanged to setTimer', async () => {
    const timer = immediateTimer();
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const huge = Number.MAX_SAFE_INTEGER;
    const c = createRefreshCoalescer(run, { gapMs: huge, setTimer: timer.setTimer });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await p;
    expect(timer.calls).toEqual([huge]);
  });

  it('fractional gapMs is passed through unchanged', async () => {
    const timer = immediateTimer();
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? gate.promise : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 12.5, setTimer: timer.setTimer });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await p;
    expect(timer.calls).toEqual([12.5]);
  });

  it('default setTimeout gap works with fake timers: second run waits for gapMs', async () => {
    vi.useFakeTimers();
    const run = vi.fn(() => Promise.resolve());
    const c = createRefreshCoalescer(run, { gapMs: 50 });

    const p = c.request();
    c.request();
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(1);
    expect(c.isRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(49);
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });
});

describe('createRefreshCoalescer - sync run and return values', () => {
  it('a synchronous run function works and coalescing still applies', async () => {
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) {
        // Still synchronous: returns undefined, does not return a promise.
        return undefined;
      }
      return undefined;
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p = c.request();
    // The first sync run has already been invoked synchronously inside request/loop.
    expect(run).toHaveBeenCalledTimes(1);
    const releaseFirst = c.request();
    expect(releaseFirst).toBe(p);
    await expect(p).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['zero', 0],
    ['empty string', ''],
    ['emoji string', '🧪😀✨'],
    ['fullwidth string', 'テストデータ'],
    ['huge string', 'x'.repeat(10000)],
    ['number', 12345],
    ['object', { synthetic: true }],
  ])('run returning %s (non-promise) resolves the request promise with undefined', async (_label, value) => {
    const run = vi.fn(() => value);
    const c = createRefreshCoalescer(run, { gapMs: 0 });
    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);
    expect(c.isRunning()).toBe(false);
  });
});

describe('createRefreshCoalescer - errors do not jam the coalescer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sync throw: request rejects with the same error, isRunning returns to false, next request works', async () => {
    const err = new Error('synthetic-sync-failure');
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) throw err;
      return Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    await expect(c.request()).rejects.toBe(err);
    expect(c.isRunning()).toBe(false);

    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });

  it('async reject: request rejects with the same error, isRunning returns to false, next request works', async () => {
    const err = new Error('synthetic-async-failure-😀');
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(err) : Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    await expect(c.request()).rejects.toBe(err);
    expect(c.isRunning()).toBe(false);
    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('failure on the first run still runs the coalesced run to the end, then rejects with the first error', async () => {
    const firstErr = new Error('synthetic-first-error');
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) return gate.promise.then(() => { throw firstErr; });
      return Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p1 = c.request();
    const p2 = c.request();
    gate.resolve(undefined);
    await expect(p1).rejects.toBe(firstErr);
    await expect(p2).rejects.toBe(firstErr);
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);

    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('when both the first and the coalesced run fail, the promise rejects with the first error only', async () => {
    const firstErr = new Error('synthetic-error-one');
    const secondErr = new Error('synthetic-error-two');
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) return gate.promise.then(() => { throw firstErr; });
      if (calls === 2) return Promise.reject(secondErr);
      return Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await expect(p).rejects.toBe(firstErr);
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);

    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('failure only on the coalesced run rejects with that error', async () => {
    const secondErr = new Error('synthetic-second-only');
    const gate = deferred();
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) return gate.promise;
      return Promise.reject(secondErr);
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    const p = c.request();
    c.request();
    gate.resolve(undefined);
    await expect(p).rejects.toBe(secondErr);
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.isRunning()).toBe(false);
  });

  it.each([
    ['empty string', ''],
    ['fullwidth string', '失敗ダミー'],
    ['emoji string', '💥😀'],
    ['huge string', 'e'.repeat(10000)],
    ['zero', 0],
    ['null', null],
  ])('run throwing a non-Error value (%s) rejects with exactly that value', async (_label, thrown) => {
    const run = vi.fn(() => { throw thrown; });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    let caught = { marker: 'not-caught' };
    let didReject = false;
    await c.request().then(
      () => { didReject = false; },
      (e) => { didReject = true; caught = e; },
    );
    expect(didReject).toBe(true);
    expect(caught).toBe(thrown);
    expect(c.isRunning()).toBe(false);
  });

  it('run throwing undefined rejects (with undefined) and does not jam', async () => {
    let calls = 0;
    const run = vi.fn(() => {
      calls += 1;
      if (calls === 1) throw undefined;
      return Promise.resolve();
    });
    const c = createRefreshCoalescer(run, { gapMs: 0 });

    let didReject = false;
    let caught = 'sentinel';
    await c.request().then(
      () => { didReject = false; },
      (e) => { didReject = true; caught = e; },
    );
    expect(didReject).toBe(true);
    expect(caught).toBeUndefined();
    expect(c.isRunning()).toBe(false);
    await expect(c.request()).resolves.toBeUndefined();
  });
});

describe('createRefreshCoalescer - abnormal inputs', () => {
  it('run that is not a function: creation does not throw, request rejects with TypeError, isRunning returns to false', async () => {
    const c = createRefreshCoalescer(null, { gapMs: 0 });
    expect(c.isRunning()).toBe(false);
    await expect(c.request()).rejects.toBeInstanceOf(TypeError);
    expect(c.isRunning()).toBe(false);
    // Still not jammed in the active-flag sense: a new request attempts run again and rejects again.
    await expect(c.request()).rejects.toBeInstanceOf(TypeError);
    expect(c.isRunning()).toBe(false);
  });

  it('opts undefined works; opts null throws TypeError at creation time (opts.gapMs is read)', () => {
    const run = vi.fn(() => Promise.resolve());
    expect(() => createRefreshCoalescer(run, undefined)).not.toThrow();
    expect(() => createRefreshCoalescer(run, null)).toThrow(TypeError);
  });

  it('a falsy setTimer falls back to the default timer path and a single run still completes', async () => {
    const run = vi.fn(() => Promise.resolve());
    const c = createRefreshCoalescer(run, { gapMs: 0, setTimer: null });
    await expect(c.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);

    const c2 = createRefreshCoalescer(run, { gapMs: 0, setTimer: undefined });
    await expect(c2.request()).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('independent coalescers do not share state', async () => {
    const runA = vi.fn(() => Promise.resolve());
    const runB = vi.fn(() => Promise.resolve());
    const a = createRefreshCoalescer(runA, { gapMs: 0 });
    const b = createRefreshCoalescer(runB, { gapMs: 0 });

    const pa = a.request();
    expect(a.isRunning()).toBe(true);
    expect(b.isRunning()).toBe(false);
    await pa;
    await b.request();
    expect(runA).toHaveBeenCalledTimes(1);
    expect(runB).toHaveBeenCalledTimes(1);
    expect(a.isRunning()).toBe(false);
    expect(b.isRunning()).toBe(false);
  });
});