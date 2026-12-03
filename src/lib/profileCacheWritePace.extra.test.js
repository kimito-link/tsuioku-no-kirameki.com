import { describe, it, expect, vi } from 'vitest';
import {
  PROFILE_CACHE_PACE_FREE_PEOPLE,
  PROFILE_CACHE_PACE_GAP_MS,
  profileCacheWriteGapMs,
  createProfileCacheWritePacer,
} from './profileCacheWritePace.js';

describe('constants', () => {
  it('exposes the documented constants', () => {
    expect(PROFILE_CACHE_PACE_FREE_PEOPLE).toBe(2000);
    expect(PROFILE_CACHE_PACE_GAP_MS).toBe(30000);
  });
});

describe('profileCacheWriteGapMs', () => {
  it('returns 0 at and below the free threshold', () => {
    expect(profileCacheWriteGapMs(0)).toBe(0);
    expect(profileCacheWriteGapMs(1)).toBe(0);
    expect(profileCacheWriteGapMs(1999)).toBe(0);
    expect(profileCacheWriteGapMs(2000)).toBe(0);
    expect(profileCacheWriteGapMs(-1)).toBe(0);
    expect(profileCacheWriteGapMs(-9999)).toBe(0);
  });

  it('returns 30000 above the free threshold', () => {
    expect(profileCacheWriteGapMs(2001)).toBe(30000);
    expect(profileCacheWriteGapMs(2002)).toBe(30000);
    expect(profileCacheWriteGapMs(5000)).toBe(30000);
    expect(profileCacheWriteGapMs(100000)).toBe(30000);
  });

  it('treats fractional values by numeric comparison', () => {
    expect(profileCacheWriteGapMs(2000.0)).toBe(0);
    expect(profileCacheWriteGapMs(2000.5)).toBe(30000);
    expect(profileCacheWriteGapMs(1999.999)).toBe(0);
  });

  it('returns 30000 for huge finite values', () => {
    expect(profileCacheWriteGapMs(1e9)).toBe(30000);
    expect(profileCacheWriteGapMs(1e308)).toBe(30000);
    expect(profileCacheWriteGapMs(Number.MAX_SAFE_INTEGER)).toBe(30000);
    expect(profileCacheWriteGapMs(Number.MAX_VALUE)).toBe(30000);
  });

  it('returns 0 for non-finite values', () => {
    expect(profileCacheWriteGapMs(NaN)).toBe(0);
    expect(profileCacheWriteGapMs(Infinity)).toBe(0);
    expect(profileCacheWriteGapMs(-Infinity)).toBe(0);
  });

  it('returns 0 for null, undefined and empty inputs', () => {
    expect(profileCacheWriteGapMs(null)).toBe(0);
    expect(profileCacheWriteGapMs(undefined)).toBe(0);
    expect(profileCacheWriteGapMs('')).toBe(0);
    expect(profileCacheWriteGapMs('   ')).toBe(0);
    expect(profileCacheWriteGapMs()).toBe(0);
  });

  it('coerces numeric strings with Number()', () => {
    expect(profileCacheWriteGapMs('0')).toBe(0);
    expect(profileCacheWriteGapMs('2000')).toBe(0);
    expect(profileCacheWriteGapMs('2001')).toBe(30000);
    expect(profileCacheWriteGapMs(' 2001 ')).toBe(30000);
    expect(profileCacheWriteGapMs('5000')).toBe(30000);
  });

  it('returns 0 for non-numeric strings', () => {
    expect(profileCacheWriteGapMs('abc')).toBe(0);
    expect(profileCacheWriteGapMs('synthetic-value')).toBe(0);
    expect(profileCacheWriteGapMs('2001abc')).toBe(0);
    expect(profileCacheWriteGapMs('abc2001')).toBe(0);
  });

  it('returns 0 for full-width numeric strings because Number() yields NaN', () => {
    expect(profileCacheWriteGapMs('２０００')).toBe(0);
    expect(profileCacheWriteGapMs('２００１')).toBe(0);
    expect(profileCacheWriteGapMs('５０００')).toBe(0);
  });

  it('returns 0 for emoji and mixed emoji strings', () => {
    expect(profileCacheWriteGapMs('😀')).toBe(0);
    expect(profileCacheWriteGapMs('🧪')).toBe(0);
    expect(profileCacheWriteGapMs('2001😀')).toBe(0);
    expect(profileCacheWriteGapMs('😀2001')).toBe(0);
  });

  it('handles boolean, array and object inputs via Number() coercion', () => {
    expect(profileCacheWriteGapMs(true)).toBe(0);
    expect(profileCacheWriteGapMs(false)).toBe(0);
    expect(profileCacheWriteGapMs([])).toBe(0);
    expect(profileCacheWriteGapMs([2000])).toBe(0);
    expect(profileCacheWriteGapMs([2001])).toBe(30000);
    expect(profileCacheWriteGapMs([2001, 2002])).toBe(0);
    expect(profileCacheWriteGapMs({})).toBe(0);
    expect(profileCacheWriteGapMs({ valueOf: () => 2001 })).toBe(30000);
  });
});

describe('createProfileCacheWritePacer', () => {
  function createHarness({ start = 10000, flushImpl } = {}) {
    let current = start;
    const timers = [];
    const flush = flushImpl ? vi.fn(flushImpl) : vi.fn();
    const now = vi.fn(() => current);
    const setTimer = vi.fn((fn, ms) => {
      const entry = { fn, ms };
      timers.push(entry);
      return entry;
    });
    const pacer = createProfileCacheWritePacer({ flush, now, setTimer });
    return {
      pacer,
      flush,
      now,
      setTimer,
      timers,
      setCurrent(v) {
        current = v;
      },
      advance(delta) {
        current += delta;
      },
      getCurrent() {
        return current;
      },
    };
  }

  it('starts with zeroed diag', () => {
    const h = createHarness();
    expect(h.pacer.diag).toEqual({ now: 0, deferred: 0, flushedLater: 0 });
  });

  it('always returns true for people at or below 2000 and increments diag.now', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(0)).toBe(true);
    expect(h.pacer.offer(1)).toBe(true);
    expect(h.pacer.offer(2000)).toBe(true);
    expect(h.pacer.offer(2000)).toBe(true);
    h.advance(1);
    expect(h.pacer.offer(1999)).toBe(true);
    expect(h.pacer.diag.now).toBe(5);
    expect(h.pacer.diag.deferred).toBe(0);
    expect(h.pacer.diag.flushedLater).toBe(0);
    expect(h.setTimer).not.toHaveBeenCalled();
    expect(h.flush).not.toHaveBeenCalled();
  });

  it('always returns true for invalid people values because gap is 0', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(NaN)).toBe(true);
    expect(h.pacer.offer(null)).toBe(true);
    expect(h.pacer.offer(undefined)).toBe(true);
    expect(h.pacer.offer('abc')).toBe(true);
    expect(h.pacer.offer(Infinity)).toBe(true);
    expect(h.pacer.offer('２００１')).toBe(true);
    expect(h.pacer.offer('😀')).toBe(true);
    expect(h.pacer.diag.now).toBe(7);
    expect(h.pacer.diag.deferred).toBe(0);
    expect(h.setTimer).not.toHaveBeenCalled();
  });

  it('defers a large cache within the gap, scheduling exactly one timer with remaining ms', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(1);

    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.pacer.diag.deferred).toBe(1);
    expect(h.pacer.diag.now).toBe(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(29000);
    expect(h.timers).toHaveLength(1);
    expect(h.timers[0].ms).toBe(30000 - 1000);

    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.pacer.diag.deferred).toBe(2);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.timers).toHaveLength(1);

    h.advance(5000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.pacer.diag.deferred).toBe(3);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
  });

  it('computes timer ms as gap minus elapsed at the boundary', () => {
    const h = createHarness({ start: 50000 });
    expect(h.pacer.offer(5000)).toBe(true);
    h.setCurrent(50000 + 29999);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.timers[0].ms).toBe(1);
    expect(h.pacer.diag.deferred).toBe(1);
  });

  it('flushes once when the recorded timer fires and then allows a new timer on the next defer', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(5000)).toBe(true);
    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.timers).toHaveLength(1);

    h.setCurrent(40000);
    h.timers[0].fn();
    expect(h.flush).toHaveBeenCalledTimes(1);
    expect(h.pacer.diag.flushedLater).toBe(1);

    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.pacer.diag.deferred).toBe(2);
    expect(h.setTimer).toHaveBeenCalledTimes(2);
    expect(h.timers).toHaveLength(2);
    expect(h.timers[1].ms).toBe(29000);

    h.setCurrent(71000);
    h.timers[1].fn();
    expect(h.flush).toHaveBeenCalledTimes(2);
    expect(h.pacer.diag.flushedLater).toBe(2);
  });

  it('does not throw out of the timer callback when flush throws', () => {
    const h = createHarness({
      start: 10000,
      flushImpl: () => {
        throw new Error('synthetic flush failure');
      },
    });
    expect(h.pacer.offer(5000)).toBe(true);
    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.timers).toHaveLength(1);
    expect(() => h.timers[0].fn()).not.toThrow();
    expect(h.flush).toHaveBeenCalledTimes(1);
    expect(h.pacer.diag.flushedLater).toBe(1);
  });

  it('returns true when the clock goes backwards', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(5000)).toBe(true);
    h.setCurrent(9000);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(2);
    expect(h.pacer.diag.deferred).toBe(0);
    expect(h.setTimer).not.toHaveBeenCalled();

    h.setCurrent(0);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(3);
  });

  it('returns true after at least the full gap has elapsed', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(5000)).toBe(true);
    h.setCurrent(10000 + 30000);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(2);
    expect(h.setTimer).not.toHaveBeenCalled();

    h.setCurrent(40000 + 30001);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(3);

    h.setCurrent(70001 + 100000);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(4);
  });

  it('keeps returning true when now() returns 0 because lastAt stays 0', () => {
    const h = createHarness({ start: 0 });
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(1);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(2);
    expect(h.pacer.offer(999999)).toBe(true);
    expect(h.pacer.diag.now).toBe(3);
    expect(h.pacer.diag.deferred).toBe(0);
    expect(h.setTimer).not.toHaveBeenCalled();
  });

  it('treats the first offer as immediate even for a huge people count', () => {
    const h = createHarness({ start: 123456 });
    expect(h.pacer.offer(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(h.pacer.offer(1e9)).toBe(false);
    expect(h.pacer.diag.now).toBe(1);
    expect(h.pacer.diag.deferred).toBe(1);
    expect(h.timers[0].ms).toBe(30000);
  });

  it('uses string-coerced people values for the gap decision', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer('2001')).toBe(true);
    h.advance(1000);
    expect(h.pacer.offer('2001')).toBe(false);
    expect(h.pacer.diag.deferred).toBe(1);
    expect(h.timers[0].ms).toBe(29000);
    expect(h.pacer.offer('2000')).toBe(true);
    expect(h.pacer.diag.now).toBe(2);
  });

  it('updates lastAt on flush so an immediate follow-up is deferred relative to flush time', () => {
    const h = createHarness({ start: 10000 });
    expect(h.pacer.offer(5000)).toBe(true);
    h.advance(1000);
    expect(h.pacer.offer(5000)).toBe(false);

    h.setCurrent(20000);
    h.timers[0].fn();
    expect(h.pacer.diag.flushedLater).toBe(1);

    h.setCurrent(20000 + 29999);
    expect(h.pacer.offer(5000)).toBe(false);
    expect(h.timers[1].ms).toBe(1);

    h.setCurrent(20000 + 30000);
    expect(h.pacer.offer(5000)).toBe(true);
    expect(h.pacer.diag.now).toBe(2);
  });

  it('keeps independent pacers independent', () => {
    const a = createHarness({ start: 10000 });
    const b = createHarness({ start: 10000 });
    expect(a.pacer.offer(5000)).toBe(true);
    expect(b.pacer.offer(5000)).toBe(true);
    a.advance(1000);
    expect(a.pacer.offer(5000)).toBe(false);
    expect(b.pacer.offer(2000)).toBe(true);
    expect(a.pacer.diag.deferred).toBe(1);
    expect(b.pacer.diag.deferred).toBe(0);
    expect(a.timers).toHaveLength(1);
    expect(b.timers).toHaveLength(0);
  });
});