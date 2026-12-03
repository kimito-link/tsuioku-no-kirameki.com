import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  BIG_RECORD_YIELD_MIN_ROWS,
  BIG_RECORD_YIELD_MIN_PEOPLE,
  shouldYieldForBigRecord,
  shouldDeferLanePaintForBigRecord,
  yieldToMainThread,
} from './bigRecordYield.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('constants', () => {
  it('BIG_RECORD_YIELD_MIN_ROWS is 20000', () => {
    expect(BIG_RECORD_YIELD_MIN_ROWS).toBe(20000);
  });

  it('BIG_RECORD_YIELD_MIN_PEOPLE is 2000', () => {
    expect(BIG_RECORD_YIELD_MIN_PEOPLE).toBe(2000);
  });
});

describe('shouldYieldForBigRecord', () => {
  it('returns false for 19999 (just below threshold)', () => {
    expect(shouldYieldForBigRecord(19999)).toBe(false);
  });

  it('returns true for 20000 (exactly BIG_RECORD_YIELD_MIN_ROWS)', () => {
    expect(shouldYieldForBigRecord(20000)).toBe(true);
    expect(shouldYieldForBigRecord(BIG_RECORD_YIELD_MIN_ROWS)).toBe(true);
  });

  it('returns true for 20001 (just above threshold)', () => {
    expect(shouldYieldForBigRecord(20001)).toBe(true);
  });

  it('returns false for 0 and 1', () => {
    expect(shouldYieldForBigRecord(0)).toBe(false);
    expect(shouldYieldForBigRecord(1)).toBe(false);
  });

  it('returns true for huge values', () => {
    expect(shouldYieldForBigRecord(100000)).toBe(true);
    expect(shouldYieldForBigRecord(81110)).toBe(true);
    expect(shouldYieldForBigRecord(1000000)).toBe(true);
    expect(shouldYieldForBigRecord(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(shouldYieldForBigRecord(1e15)).toBe(true);
  });

  it('returns true for numeric string "20000" and "20001"', () => {
    expect(shouldYieldForBigRecord('20000')).toBe(true);
    expect(shouldYieldForBigRecord('20001')).toBe(true);
  });

  it('returns false for numeric string "19999"', () => {
    expect(shouldYieldForBigRecord('19999')).toBe(false);
  });

  it('returns false for full-width numeric string "２００００"', () => {
    expect(shouldYieldForBigRecord('２００００')).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(shouldYieldForBigRecord('')).toBe(false);
  });

  it('returns false for whitespace string', () => {
    expect(shouldYieldForBigRecord('   ')).toBe(false);
  });

  it('returns false for null (Number(null) is 0)', () => {
    expect(shouldYieldForBigRecord(null)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(shouldYieldForBigRecord(undefined)).toBe(false);
  });

  it('returns false for NaN', () => {
    expect(shouldYieldForBigRecord(NaN)).toBe(false);
    expect(shouldYieldForBigRecord('NaN')).toBe(false);
  });

  it('returns false for Infinity and -Infinity (non-finite)', () => {
    expect(shouldYieldForBigRecord(Infinity)).toBe(false);
    expect(shouldYieldForBigRecord(-Infinity)).toBe(false);
    expect(shouldYieldForBigRecord('Infinity')).toBe(false);
  });

  it('returns false for negative values', () => {
    expect(shouldYieldForBigRecord(-1)).toBe(false);
    expect(shouldYieldForBigRecord(-20000)).toBe(false);
    expect(shouldYieldForBigRecord(-20001)).toBe(false);
  });

  it('handles decimals around the threshold', () => {
    expect(shouldYieldForBigRecord(19999.999)).toBe(false);
    expect(shouldYieldForBigRecord(19999.5)).toBe(false);
    expect(shouldYieldForBigRecord(20000.0)).toBe(true);
    expect(shouldYieldForBigRecord(20000.5)).toBe(true);
    expect(shouldYieldForBigRecord(20000.1)).toBe(true);
  });

  it('returns false for non-numeric strings, full-width text, and emoji', () => {
    expect(shouldYieldForBigRecord('abc')).toBe(false);
    expect(shouldYieldForBigRecord('あいうえお')).toBe(false);
    expect(shouldYieldForBigRecord('２００００行')).toBe(false);
    expect(shouldYieldForBigRecord('😀')).toBe(false);
    expect(shouldYieldForBigRecord('😀😀😀')).toBe(false);
    expect(shouldYieldForBigRecord('20000😀')).toBe(false);
  });

  it('returns false for boolean, object, array, and symbol-like inputs coerced via Number', () => {
    expect(shouldYieldForBigRecord(true)).toBe(false);
    expect(shouldYieldForBigRecord(false)).toBe(false);
    expect(shouldYieldForBigRecord({})).toBe(false);
    expect(shouldYieldForBigRecord([])).toBe(false);
    expect(shouldYieldForBigRecord([20000])).toBe(true);
    expect(shouldYieldForBigRecord([19999])).toBe(false);
  });
});

describe('shouldDeferLanePaintForBigRecord', () => {
  it('returns false for 1999 (just below threshold)', () => {
    expect(shouldDeferLanePaintForBigRecord(1999)).toBe(false);
  });

  it('returns true for 2000 (exactly BIG_RECORD_YIELD_MIN_PEOPLE)', () => {
    expect(shouldDeferLanePaintForBigRecord(2000)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(BIG_RECORD_YIELD_MIN_PEOPLE)).toBe(true);
  });

  it('returns true for 2001 (just above threshold)', () => {
    expect(shouldDeferLanePaintForBigRecord(2001)).toBe(true);
  });

  it('returns false for 0 and 1', () => {
    expect(shouldDeferLanePaintForBigRecord(0)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(1)).toBe(false);
  });

  it('returns true for huge values', () => {
    expect(shouldDeferLanePaintForBigRecord(6500)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(100000)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(1e15)).toBe(true);
  });

  it('returns true for numeric string "2000" and "2001"', () => {
    expect(shouldDeferLanePaintForBigRecord('2000')).toBe(true);
    expect(shouldDeferLanePaintForBigRecord('2001')).toBe(true);
  });

  it('returns false for numeric string "1999"', () => {
    expect(shouldDeferLanePaintForBigRecord('1999')).toBe(false);
  });

  it('returns false for full-width numeric string "２０００"', () => {
    expect(shouldDeferLanePaintForBigRecord('２０００')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('２００００')).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(shouldDeferLanePaintForBigRecord('')).toBe(false);
  });

  it('returns false for whitespace string', () => {
    expect(shouldDeferLanePaintForBigRecord('   ')).toBe(false);
  });

  it('returns false for null (Number(null) is 0)', () => {
    expect(shouldDeferLanePaintForBigRecord(null)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(shouldDeferLanePaintForBigRecord(undefined)).toBe(false);
  });

  it('returns false for NaN', () => {
    expect(shouldDeferLanePaintForBigRecord(NaN)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('NaN')).toBe(false);
  });

  it('returns false for Infinity and -Infinity (non-finite)', () => {
    expect(shouldDeferLanePaintForBigRecord(Infinity)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(-Infinity)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('Infinity')).toBe(false);
  });

  it('returns false for negative values', () => {
    expect(shouldDeferLanePaintForBigRecord(-1)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(-2000)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(-2001)).toBe(false);
  });

  it('handles decimals around the threshold', () => {
    expect(shouldDeferLanePaintForBigRecord(1999.999)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(1999.5)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(2000.0)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(2000.5)).toBe(true);
    expect(shouldDeferLanePaintForBigRecord(2000.1)).toBe(true);
  });

  it('returns false for non-numeric strings, full-width text, and emoji', () => {
    expect(shouldDeferLanePaintForBigRecord('abc')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('あいうえお')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('２０００人')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('😀')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('😀😀😀')).toBe(false);
    expect(shouldDeferLanePaintForBigRecord('2000😀')).toBe(false);
  });

  it('returns false for boolean, object, and empty array; single-element array is coerced', () => {
    expect(shouldDeferLanePaintForBigRecord(true)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord(false)).toBe(false);
    expect(shouldDeferLanePaintForBigRecord({})).toBe(false);
    expect(shouldDeferLanePaintForBigRecord([])).toBe(false);
    expect(shouldDeferLanePaintForBigRecord([2000])).toBe(true);
    expect(shouldDeferLanePaintForBigRecord([1999])).toBe(false);
  });
});

describe('yieldToMainThread', () => {
  it('calls scheduler.yield once and returns its Promise when scheduler.yield is a function', async () => {
    const expected = Promise.resolve();
    const yieldFn = vi.fn(() => expected);
    vi.stubGlobal('scheduler', { yield: yieldFn });

    const result = yieldToMainThread();

    expect(yieldFn).toHaveBeenCalledTimes(1);
    expect(yieldFn).toHaveBeenCalledWith();
    expect(result).toBe(expected);
    await expect(result).resolves.toBeUndefined();
  });

  it('resolves via setTimeout(0) fallback when scheduler is absent', async () => {
    vi.stubGlobal('scheduler', undefined);
    vi.useFakeTimers();

    let resolved = false;
    const p = yieldToMainThread().then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);
    vi.advanceTimersByTime(0);
    await p;
    expect(resolved).toBe(true);
  });

  it('resolves via setTimeout(0) fallback when scheduler has no yield', async () => {
    vi.stubGlobal('scheduler', {});
    vi.useFakeTimers();

    let resolved = false;
    const p = yieldToMainThread().then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);
    vi.advanceTimersByTime(0);
    await p;
    expect(resolved).toBe(true);
  });

  it('resolves via setTimeout(0) fallback when scheduler.yield is not a function', async () => {
    vi.stubGlobal('scheduler', { yield: 'not-a-function' });
    vi.useFakeTimers();

    let resolved = false;
    const p = yieldToMainThread().then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);
    vi.advanceTimersByTime(0);
    await p;
    expect(resolved).toBe(true);
  });

  it('resolves via setTimeout(0) fallback when scheduler.yield is null', async () => {
    vi.stubGlobal('scheduler', { yield: null });
    vi.useFakeTimers();

    let resolved = false;
    const p = yieldToMainThread().then(() => {
      resolved = true;
    });

    vi.runAllTimers();
    await p;
    expect(resolved).toBe(true);
  });

  it('returns a Promise in the fallback path', async () => {
    vi.stubGlobal('scheduler', undefined);
    vi.useFakeTimers();

    const result = yieldToMainThread();
    expect(result).toBeInstanceOf(Promise);

    vi.advanceTimersByTime(0);
    await expect(result).resolves.toBeUndefined();
  });
});