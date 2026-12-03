import { describe, it, expect } from 'vitest';
import {
  computeRefreshBackoffTicks,
  REFRESH_INTERVAL_MS,
  REFRESH_SLOW_MS,
  REFRESH_BACKOFF_TICKS_MAX,
} from './statusRefreshBackoff.js';

describe('computeRefreshBackoffTicks constants', () => {
  it('exports the documented defaults', () => {
    expect(REFRESH_INTERVAL_MS).toBe(2000);
    expect(REFRESH_SLOW_MS).toBe(500);
    expect(REFRESH_BACKOFF_TICKS_MAX).toBe(60);
  });
});

describe('computeRefreshBackoffTicks default thresholds', () => {
  it('returns 0 for 0 and for values at or below REFRESH_SLOW_MS', () => {
    expect(computeRefreshBackoffTicks(0)).toBe(0);
    expect(computeRefreshBackoffTicks(1)).toBe(0);
    expect(computeRefreshBackoffTicks(499)).toBe(0);
    expect(computeRefreshBackoffTicks(500)).toBe(0);
  });

  it('returns 1 just above the slow threshold and up to one interval', () => {
    expect(computeRefreshBackoffTicks(501)).toBe(1);
    expect(computeRefreshBackoffTicks(1000)).toBe(1);
    expect(computeRefreshBackoffTicks(1999)).toBe(1);
    expect(computeRefreshBackoffTicks(2000)).toBe(1);
  });

  it('scales proportionally with ceil(ms / intervalMs)', () => {
    expect(computeRefreshBackoffTicks(2001)).toBe(2);
    expect(computeRefreshBackoffTicks(4000)).toBe(2);
    expect(computeRefreshBackoffTicks(4001)).toBe(3);
    expect(computeRefreshBackoffTicks(6000)).toBe(3);
    expect(computeRefreshBackoffTicks(6001)).toBe(4);
    expect(computeRefreshBackoffTicks(10000)).toBe(5);
  });

  it('handles fractional lastMs with ceil', () => {
    expect(computeRefreshBackoffTicks(500.1)).toBe(1);
    expect(computeRefreshBackoffTicks(2000.1)).toBe(2);
    expect(computeRefreshBackoffTicks(0.5)).toBe(0);
  });

  it('caps at REFRESH_BACKOFF_TICKS_MAX for large values', () => {
    expect(computeRefreshBackoffTicks(119999)).toBe(60);
    expect(computeRefreshBackoffTicks(120000)).toBe(60);
    expect(computeRefreshBackoffTicks(120001)).toBe(60);
    expect(computeRefreshBackoffTicks(1000000)).toBe(60);
    expect(computeRefreshBackoffTicks(1e9)).toBe(60);
    expect(computeRefreshBackoffTicks(1e12)).toBe(60);
    expect(computeRefreshBackoffTicks(Number.MAX_SAFE_INTEGER)).toBe(60);
    expect(computeRefreshBackoffTicks(Number.MAX_VALUE)).toBe(60);
  });
});

describe('computeRefreshBackoffTicks abnormal lastMs', () => {
  it('returns 0 for negative values and -0', () => {
    expect(computeRefreshBackoffTicks(-1)).toBe(0);
    expect(computeRefreshBackoffTicks(-500)).toBe(0);
    expect(computeRefreshBackoffTicks(-100000)).toBe(0);
    expect(computeRefreshBackoffTicks(-0)).toBe(0);
  });

  it('returns 0 for NaN and infinities', () => {
    expect(computeRefreshBackoffTicks(NaN)).toBe(0);
    expect(computeRefreshBackoffTicks(Infinity)).toBe(0);
    expect(computeRefreshBackoffTicks(-Infinity)).toBe(0);
  });

  it('returns 0 for null, undefined and empty string', () => {
    expect(computeRefreshBackoffTicks(null)).toBe(0);
    expect(computeRefreshBackoffTicks(undefined)).toBe(0);
    expect(computeRefreshBackoffTicks()).toBe(0);
    expect(computeRefreshBackoffTicks('')).toBe(0);
    expect(computeRefreshBackoffTicks('   ')).toBe(0);
  });

  it('accepts numeric strings via Number conversion', () => {
    expect(computeRefreshBackoffTicks('0')).toBe(0);
    expect(computeRefreshBackoffTicks('500')).toBe(0);
    expect(computeRefreshBackoffTicks('501')).toBe(1);
    expect(computeRefreshBackoffTicks('2000')).toBe(1);
    expect(computeRefreshBackoffTicks('2001')).toBe(2);
    expect(computeRefreshBackoffTicks('4000')).toBe(2);
    expect(computeRefreshBackoffTicks('120000')).toBe(60);
    expect(computeRefreshBackoffTicks(' 501 ')).toBe(1);
    expect(computeRefreshBackoffTicks('-100')).toBe(0);
  });

  it('returns 0 for non-numeric strings, full-width digits and emoji', () => {
    expect(computeRefreshBackoffTicks('synthetic')).toBe(0);
    expect(computeRefreshBackoffTicks('501ms')).toBe(0);
    expect(computeRefreshBackoffTicks('５０１')).toBe(0);
    expect(computeRefreshBackoffTicks('２００１')).toBe(0);
    expect(computeRefreshBackoffTicks('😀')).toBe(0);
    expect(computeRefreshBackoffTicks('501😀')).toBe(0);
    expect(computeRefreshBackoffTicks('😀501')).toBe(0);
  });

  it('returns 0 for booleans, plain objects and empty array via Number conversion', () => {
    expect(computeRefreshBackoffTicks(true)).toBe(0);
    expect(computeRefreshBackoffTicks(false)).toBe(0);
    expect(computeRefreshBackoffTicks({})).toBe(0);
    expect(computeRefreshBackoffTicks([])).toBe(0);
  });
});

describe('computeRefreshBackoffTicks opts omission', () => {
  it('uses defaults when opts is omitted, undefined or empty', () => {
    expect(computeRefreshBackoffTicks(501)).toBe(1);
    expect(computeRefreshBackoffTicks(501, undefined)).toBe(1);
    expect(computeRefreshBackoffTicks(501, {})).toBe(1);
    expect(computeRefreshBackoffTicks(2001, {})).toBe(2);
    expect(computeRefreshBackoffTicks(120000, {})).toBe(60);
  });
});

describe('computeRefreshBackoffTicks opts.intervalMs override', () => {
  it('uses a valid intervalMs', () => {
    expect(computeRefreshBackoffTicks(4000, { intervalMs: 1000 })).toBe(4);
    expect(computeRefreshBackoffTicks(4000, { intervalMs: 4000 })).toBe(1);
    expect(computeRefreshBackoffTicks(5000, { intervalMs: 1000 })).toBe(5);
    expect(computeRefreshBackoffTicks(501, { intervalMs: 100 })).toBe(6);
    expect(computeRefreshBackoffTicks(3000, { intervalMs: 1500 })).toBe(2);
    expect(computeRefreshBackoffTicks(3001, { intervalMs: 1500 })).toBe(3);
  });

  it('accepts a numeric string intervalMs', () => {
    expect(computeRefreshBackoffTicks(4000, { intervalMs: '1000' })).toBe(4);
  });

  it('falls back to 2000 for 0, negative, NaN, Infinity, empty, full-width and emoji intervalMs', () => {
    expect(computeRefreshBackoffTicks(2001, { intervalMs: 0 })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: -1000 })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: NaN })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: Infinity })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: '' })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: null })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: undefined })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: '１０００' })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: '😀' })).toBe(2);
    expect(computeRefreshBackoffTicks(2001, { intervalMs: 'synthetic' })).toBe(2);
  });
});

describe('computeRefreshBackoffTicks opts.slowMs override', () => {
  it('uses a valid slowMs', () => {
    expect(computeRefreshBackoffTicks(1000, { slowMs: 1000 })).toBe(0);
    expect(computeRefreshBackoffTicks(1001, { slowMs: 1000 })).toBe(1);
    expect(computeRefreshBackoffTicks(500, { slowMs: 500.5 })).toBe(0);
    expect(computeRefreshBackoffTicks(501, { slowMs: 500.5 })).toBe(1);
  });

  it('accepts slowMs 0', () => {
    expect(computeRefreshBackoffTicks(0, { slowMs: 0 })).toBe(0);
    expect(computeRefreshBackoffTicks(1, { slowMs: 0 })).toBe(1);
    expect(computeRefreshBackoffTicks(2000, { slowMs: 0 })).toBe(1);
    expect(computeRefreshBackoffTicks(2001, { slowMs: 0 })).toBe(2);
  });

  it('treats empty string and null slowMs as 0 because Number("") and Number(null) are 0', () => {
    expect(computeRefreshBackoffTicks(0, { slowMs: '' })).toBe(0);
    expect(computeRefreshBackoffTicks(1, { slowMs: '' })).toBe(1);
    expect(computeRefreshBackoffTicks(1, { slowMs: null })).toBe(1);
  });

  it('accepts a numeric string slowMs', () => {
    expect(computeRefreshBackoffTicks(1000, { slowMs: '1000' })).toBe(0);
    expect(computeRefreshBackoffTicks(1001, { slowMs: '1000' })).toBe(1);
    expect(computeRefreshBackoffTicks(1, { slowMs: '0' })).toBe(1);
  });

  it('falls back to 500 for negative, NaN, Infinity, full-width and emoji slowMs', () => {
    expect(computeRefreshBackoffTicks(500, { slowMs: -1 })).toBe(0);
    expect(computeRefreshBackoffTicks(501, { slowMs: -1 })).toBe(1);
    expect(computeRefreshBackoffTicks(500, { slowMs: NaN })).toBe(0);
    expect(computeRefreshBackoffTicks(501, { slowMs: NaN })).toBe(1);
    expect(computeRefreshBackoffTicks(500, { slowMs: Infinity })).toBe(0);
    expect(computeRefreshBackoffTicks(501, { slowMs: Infinity })).toBe(1);
    expect(computeRefreshBackoffTicks(500, { slowMs: undefined })).toBe(0);
    expect(computeRefreshBackoffTicks(500, { slowMs: '５００' })).toBe(0);
    expect(computeRefreshBackoffTicks(501, { slowMs: '😀' })).toBe(1);
  });
});

describe('computeRefreshBackoffTicks opts.maxTicks override', () => {
  it('uses a valid maxTicks as the cap', () => {
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 5 })).toBe(5);
    expect(computeRefreshBackoffTicks(4000, { maxTicks: 5 })).toBe(2);
    expect(computeRefreshBackoffTicks(501, { maxTicks: 1 })).toBe(1);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 1 })).toBe(1);
  });

  it('floors a fractional maxTicks', () => {
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 5.9 })).toBe(5);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 5.1 })).toBe(5);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 1.9 })).toBe(1);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 60.9 })).toBe(60);
  });

  it('accepts a numeric string maxTicks', () => {
    expect(computeRefreshBackoffTicks(120000, { maxTicks: '3' })).toBe(3);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: '3.9' })).toBe(3);
  });

  it('falls back to 60 for 0, negative, NaN, Infinity, empty, full-width and emoji maxTicks', () => {
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 0 })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: -5 })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: NaN })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: Infinity })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: '' })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: null })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: undefined })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: '６０' })).toBe(60);
    expect(computeRefreshBackoffTicks(120000, { maxTicks: '😀' })).toBe(60);
  });

  it('allows a maxTicks larger than the default', () => {
    expect(computeRefreshBackoffTicks(120000, { maxTicks: 100 })).toBe(60);
    expect(computeRefreshBackoffTicks(400000, { maxTicks: 100 })).toBe(100);
    expect(computeRefreshBackoffTicks(402000, { maxTicks: 100 })).toBe(100);
  });
});

describe('computeRefreshBackoffTicks combined opts', () => {
  it('applies intervalMs, slowMs and maxTicks together', () => {
    expect(
      computeRefreshBackoffTicks(10000, { intervalMs: 1000, slowMs: 100, maxTicks: 3 }),
    ).toBe(3);
    expect(
      computeRefreshBackoffTicks(100, { intervalMs: 1000, slowMs: 100, maxTicks: 3 }),
    ).toBe(0);
    expect(
      computeRefreshBackoffTicks(101, { intervalMs: 1000, slowMs: 100, maxTicks: 3 }),
    ).toBe(1);
  });

  it('still returns 0 for non-finite lastMs even with valid opts', () => {
    expect(computeRefreshBackoffTicks(NaN, { intervalMs: 1000, slowMs: 0, maxTicks: 5 })).toBe(0);
    expect(computeRefreshBackoffTicks(Infinity, { intervalMs: 1000, slowMs: 0, maxTicks: 5 })).toBe(0);
    expect(computeRefreshBackoffTicks('😀', { intervalMs: 1000, slowMs: 0, maxTicks: 5 })).toBe(0);
  });
});

describe('computeRefreshBackoffTicks return value invariant', () => {
  it('always returns an integer between 0 and maxTicks', () => {
    const inputs = [
      0, 1, 499, 500, 501, 2000, 2001, 4000, 120000, 1e9,
      -1, -100000, NaN, Infinity, -Infinity, null, undefined,
      '', '   ', '501', '2001', '５０１', '😀', 'synthetic', true, false, {}, [],
    ];
    for (const input of inputs) {
      const result = computeRefreshBackoffTicks(input);
      expect(Number.isInteger(result)).toBe(true);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(REFRESH_BACKOFF_TICKS_MAX);
    }
  });

  it('always returns an integer between 0 and a custom maxTicks', () => {
    const inputs = [0, 501, 2001, 10000, 120000, 1e9, NaN, Infinity, null, '😀'];
    for (const input of inputs) {
      const result = computeRefreshBackoffTicks(input, { maxTicks: 7 });
      expect(Number.isInteger(result)).toBe(true);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(7);
    }
    for (const input of inputs) {
      const result = computeRefreshBackoffTicks(input, { maxTicks: 7.9 });
      expect(Number.isInteger(result)).toBe(true);
      expect(result).toBeLessThanOrEqual(7);
    }
  });
});