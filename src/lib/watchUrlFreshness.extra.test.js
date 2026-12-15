import { describe, it, expect } from 'vitest';
import {
  isEpochFresh,
  isLastWatchUrlFresh,
  LAST_WATCH_URL_FRESH_MS,
} from './watchUrlFreshness.js';

describe('LAST_WATCH_URL_FRESH_MS', () => {
  it('is 3 minutes in milliseconds', () => {
    expect(LAST_WATCH_URL_FRESH_MS).toBe(180000);
    expect(LAST_WATCH_URL_FRESH_MS).toBe(3 * 60 * 1000);
  });
});

describe('isEpochFresh - basic freshness window', () => {
  it('returns true when the difference is exactly maxAge', () => {
    expect(isEpochFresh(1000, 4000, 3000)).toBe(true);
    expect(isEpochFresh(0, 1, 1)).toBe(true);
    expect(isEpochFresh(0, 0, 1)).toBe(true);
    expect(isEpochFresh(100, 100, 1)).toBe(true);
  });

  it('returns false when the difference exceeds maxAge by 1', () => {
    expect(isEpochFresh(1000, 4001, 3000)).toBe(false);
    expect(isEpochFresh(0, 2, 1)).toBe(false);
    expect(isEpochFresh(0, 100, 99)).toBe(false);
  });

  it('returns true when the difference is less than maxAge', () => {
    expect(isEpochFresh(1000, 3999, 3000)).toBe(true);
    expect(isEpochFresh(1000, 1000, 3000)).toBe(true);
    expect(isEpochFresh(0, 50, 100)).toBe(true);
  });

  it('treats a future captured value as fresh (clock skew)', () => {
    expect(isEpochFresh(5000, 1000, 10)).toBe(true);
    expect(isEpochFresh(1001, 1000, 1)).toBe(true);
    expect(isEpochFresh(Number.MAX_SAFE_INTEGER, 0, 1)).toBe(true);
  });

  it('handles fractional values exactly as arithmetic', () => {
    expect(isEpochFresh(0.5, 1.5, 1)).toBe(true);
    expect(isEpochFresh(0.5, 1.6, 1)).toBe(false);
    expect(isEpochFresh(0, 0.1, 0.1)).toBe(true);
    expect(isEpochFresh(0, 0.2, 0.1)).toBe(false);
  });
});

describe('isEpochFresh - captured validation', () => {
  it('returns false for undefined, NaN and negative captured', () => {
    expect(isEpochFresh(undefined, 1000, 1000)).toBe(false);
    expect(isEpochFresh(NaN, 1000, 1000)).toBe(false);
    expect(isEpochFresh(-1, 1000, 1000)).toBe(false);
    expect(isEpochFresh(-0.1, 1000, 1000)).toBe(false);
  });

  it('treats null captured as 0 because Number(null) is 0', () => {
    expect(isEpochFresh(null, 0, 1)).toBe(true);
    expect(isEpochFresh(null, 1, 1)).toBe(true);
    expect(isEpochFresh(null, 2, 1)).toBe(false);
    expect(isEpochFresh(null, 180000, 180000)).toBe(true);
  });

  it('returns false for non-finite captured', () => {
    expect(isEpochFresh(Infinity, 1000, 1000)).toBe(false);
    expect(isEpochFresh(-Infinity, 1000, 1000)).toBe(false);
    expect(isEpochFresh('Infinity', 1000, 1000)).toBe(false);
  });

  it('coerces numeric strings for captured and now', () => {
    expect(isEpochFresh('100', '200', 100)).toBe(true);
    expect(isEpochFresh('100', '201', 100)).toBe(false);
    expect(isEpochFresh('0', '0', 1)).toBe(true);
    expect(isEpochFresh(' 100 ', '200', 100)).toBe(true);
  });

  it('treats empty and whitespace-only strings as 0 via Number coercion', () => {
    expect(isEpochFresh('', 0, 1)).toBe(true);
    expect(isEpochFresh('', 1, 1)).toBe(true);
    expect(isEpochFresh('', 2, 1)).toBe(false);
    expect(isEpochFresh('   ', 0, 1)).toBe(true);
    expect(isEpochFresh(0, '', 1)).toBe(true);
  });

  it('returns false for non-numeric, full-width and emoji strings', () => {
    expect(isEpochFresh('abc', 1000, 1000)).toBe(false);
    expect(isEpochFresh('100a', 1000, 1000)).toBe(false);
    expect(isEpochFresh('１００', 200, 100)).toBe(false);
    expect(isEpochFresh('１００', '２００', 100)).toBe(false);
    expect(isEpochFresh('😀', 1000, 1000)).toBe(false);
    expect(isEpochFresh('あ', 1000, 1000)).toBe(false);
    expect(isEpochFresh(0, '😀', 1000)).toBe(false);
    expect(isEpochFresh(0, 'あいう', 1000)).toBe(false);
  });

  it('coerces booleans, arrays and objects via Number', () => {
    expect(isEpochFresh(false, 0, 1)).toBe(true);
    expect(isEpochFresh(true, 1, 1)).toBe(true);
    expect(isEpochFresh(true, 3, 1)).toBe(false);
    expect(isEpochFresh([], 0, 1)).toBe(true);
    expect(isEpochFresh([100], 200, 100)).toBe(true);
    expect(isEpochFresh([100, 200], 200, 100)).toBe(false);
    expect(isEpochFresh({}, 1000, 1000)).toBe(false);
    expect(isEpochFresh(0, {}, 1000)).toBe(false);
  });
});

describe('isEpochFresh - now validation', () => {
  it('returns false for null or undefined now even though Number(null) is 0', () => {
    expect(isEpochFresh(0, null, 1)).toBe(false);
    expect(isEpochFresh(0, undefined, 1)).toBe(false);
    expect(isEpochFresh(null, null, 1)).toBe(false);
    expect(isEpochFresh(null, undefined, 1)).toBe(false);
  });

  it('returns false for NaN, negative and non-finite now', () => {
    expect(isEpochFresh(0, NaN, 1000)).toBe(false);
    expect(isEpochFresh(0, -1, 1000)).toBe(false);
    expect(isEpochFresh(0, Infinity, 1000)).toBe(false);
    expect(isEpochFresh(0, -Infinity, 1000)).toBe(false);
    expect(isEpochFresh(0, 'abc', 1000)).toBe(false);
  });

  it('returns false when arguments are omitted', () => {
    expect(isEpochFresh()).toBe(false);
    expect(isEpochFresh(0)).toBe(false);
    expect(isEpochFresh(0, 0)).toBe(false);
  });
});

describe('isEpochFresh - maxAge validation (no coercion)', () => {
  it('returns false for 0, negative, NaN and non-finite maxAge', () => {
    expect(isEpochFresh(0, 0, 0)).toBe(false);
    expect(isEpochFresh(0, 0, -1)).toBe(false);
    expect(isEpochFresh(0, 0, -100)).toBe(false);
    expect(isEpochFresh(0, 0, NaN)).toBe(false);
    expect(isEpochFresh(0, 0, Infinity)).toBe(false);
    expect(isEpochFresh(0, 0, -Infinity)).toBe(false);
    expect(isEpochFresh(0, 0, undefined)).toBe(false);
    expect(isEpochFresh(0, 0, null)).toBe(false);
  });

  it('returns false for string maxAge even if it looks numeric', () => {
    expect(isEpochFresh(0, 100, '100')).toBe(false);
    expect(isEpochFresh('100', '200', '100')).toBe(false);
    expect(isEpochFresh(0, 0, '')).toBe(false);
    expect(isEpochFresh(0, 0, '１')).toBe(false);
    expect(isEpochFresh(0, 0, '😀')).toBe(false);
  });

  it('returns false for boolean, array and object maxAge', () => {
    expect(isEpochFresh(0, 0, true)).toBe(false);
    expect(isEpochFresh(0, 0, false)).toBe(false);
    expect(isEpochFresh(0, 100, [100])).toBe(false);
    expect(isEpochFresh(0, 0, {})).toBe(false);
  });

  it('accepts a small positive fractional maxAge', () => {
    expect(isEpochFresh(0, 0, 0.1)).toBe(true);
    expect(isEpochFresh(0, 1, 0.1)).toBe(false);
  });
});

describe('isEpochFresh - huge values', () => {
  it('handles very large finite values by plain subtraction', () => {
    expect(isEpochFresh(0, 1e15, 1e15)).toBe(true);
    expect(isEpochFresh(0, 1e15, 1e15 - 1)).toBe(false);
    expect(
      isEpochFresh(
        Number.MAX_SAFE_INTEGER - 100,
        Number.MAX_SAFE_INTEGER,
        100,
      ),
    ).toBe(true);
    expect(
      isEpochFresh(
        Number.MAX_SAFE_INTEGER - 100,
        Number.MAX_SAFE_INTEGER,
        99,
      ),
    ).toBe(false);
    expect(isEpochFresh(0, Number.MAX_VALUE, Number.MAX_VALUE)).toBe(true);
  });

  it('returns false for huge non-finite values', () => {
    expect(isEpochFresh(0, 1e308 * 10, 1000)).toBe(false);
    expect(isEpochFresh(1e308 * 10, 0, 1000)).toBe(false);
  });
});

describe('isLastWatchUrlFresh - default threshold', () => {
  it('uses 180000 ms by default, inclusive at the boundary', () => {
    expect(isLastWatchUrlFresh(0, 180000)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001)).toBe(false);
    expect(isLastWatchUrlFresh(0, 179999)).toBe(true);
    expect(isLastWatchUrlFresh(0, 0)).toBe(true);
    expect(isLastWatchUrlFresh(1000, 181000)).toBe(true);
    expect(isLastWatchUrlFresh(1000, 181001)).toBe(false);
  });

  it('treats null updatedAt as 0 via the underlying Number coercion', () => {
    expect(isLastWatchUrlFresh(null, 180000)).toBe(true);
    expect(isLastWatchUrlFresh(null, 180001)).toBe(false);
    expect(isLastWatchUrlFresh(null, 0)).toBe(true);
  });

  it('returns false for invalid updatedAt or now', () => {
    expect(isLastWatchUrlFresh(undefined, 1000)).toBe(false);
    expect(isLastWatchUrlFresh(NaN, 1000)).toBe(false);
    expect(isLastWatchUrlFresh(-1, 1000)).toBe(false);
    expect(isLastWatchUrlFresh(Infinity, 1000)).toBe(false);
    expect(isLastWatchUrlFresh('abc', 1000)).toBe(false);
    expect(isLastWatchUrlFresh('１００', 1000)).toBe(false);
    expect(isLastWatchUrlFresh('😀', 1000)).toBe(false);
    expect(isLastWatchUrlFresh(0, null)).toBe(false);
    expect(isLastWatchUrlFresh(0, undefined)).toBe(false);
    expect(isLastWatchUrlFresh(0, NaN)).toBe(false);
    expect(isLastWatchUrlFresh(0, -1)).toBe(false);
    expect(isLastWatchUrlFresh()).toBe(false);
    expect(isLastWatchUrlFresh(0)).toBe(false);
  });

  it('coerces numeric and empty strings for updatedAt and now, and treats future as fresh', () => {
    expect(isLastWatchUrlFresh('100', '200')).toBe(true);
    expect(isLastWatchUrlFresh('', 0)).toBe(true);
    expect(isLastWatchUrlFresh('', 180000)).toBe(true);
    expect(isLastWatchUrlFresh('', 180001)).toBe(false);
    expect(isLastWatchUrlFresh(5000, 1000)).toBe(true);
    expect(isLastWatchUrlFresh(Number.MAX_SAFE_INTEGER, 0)).toBe(true);
  });
});

describe('isLastWatchUrlFresh - explicit maxAge', () => {
  it('respects a valid positive maxAge', () => {
    expect(isLastWatchUrlFresh(1000, 4000, 3000)).toBe(true);
    expect(isLastWatchUrlFresh(1000, 4001, 3000)).toBe(false);
    expect(isLastWatchUrlFresh(0, 1, 1)).toBe(true);
    expect(isLastWatchUrlFresh(0, 2, 1)).toBe(false);
    expect(isLastWatchUrlFresh(0, 0, 0.5)).toBe(true);
    expect(isLastWatchUrlFresh(0, 1, 0.5)).toBe(false);
  });

  it('falls back to the default for non-positive or non-finite maxAge', () => {
    expect(isLastWatchUrlFresh(0, 180000, -5)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, -5)).toBe(false);
    expect(isLastWatchUrlFresh(0, 180000, 0)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, 0)).toBe(false);
    expect(isLastWatchUrlFresh(0, 180000, NaN)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, NaN)).toBe(false);
    expect(isLastWatchUrlFresh(0, 180000, Infinity)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, Infinity)).toBe(false);
    expect(isLastWatchUrlFresh(0, 180000, -Infinity)).toBe(true);
  });

  it('falls back to the default for string, null and other non-number maxAge', () => {
    expect(isLastWatchUrlFresh(0, 180000, '100')).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, '100')).toBe(false);
    expect(isLastWatchUrlFresh(0, 100, '100')).toBe(true);
    expect(isLastWatchUrlFresh(0, 180000, '')).toBe(true);
    expect(isLastWatchUrlFresh(0, 180000, '😀')).toBe(true);
    expect(isLastWatchUrlFresh(0, 180000, null)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, null)).toBe(false);
    expect(isLastWatchUrlFresh(0, 180000, true)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180000, [100])).toBe(true);
    expect(isLastWatchUrlFresh(0, 180000, {})).toBe(true);
  });

  it('uses the default when maxAge is explicitly undefined', () => {
    expect(isLastWatchUrlFresh(0, 180000, undefined)).toBe(true);
    expect(isLastWatchUrlFresh(0, 180001, undefined)).toBe(false);
  });

  it('still returns false for invalid timestamps even when maxAge falls back', () => {
    expect(isLastWatchUrlFresh(undefined, 1000, -5)).toBe(false);
    expect(isLastWatchUrlFresh(-1, 1000, -5)).toBe(false);
    expect(isLastWatchUrlFresh(0, null, -5)).toBe(false);
    expect(isLastWatchUrlFresh(0, undefined, -5)).toBe(false);
    expect(isLastWatchUrlFresh(null, 180000, -5)).toBe(true);
  });

  it('contrasts with isEpochFresh for string and invalid maxAge', () => {
    expect(isEpochFresh(0, 100, '100')).toBe(false);
    expect(isLastWatchUrlFresh(0, 100, '100')).toBe(true);
    expect(isEpochFresh(0, 0, 0)).toBe(false);
    expect(isLastWatchUrlFresh(0, 0, 0)).toBe(true);
    expect(isEpochFresh(0, 0, Infinity)).toBe(false);
    expect(isLastWatchUrlFresh(0, 0, Infinity)).toBe(true);
  });
});
