import { describe, it, expect } from 'vitest';
import { shouldWriteFastDiagFull, AI_SHARE_FAST_DIAG_FULL_MIN_INTERVAL_MS } from './fastDiagFullGate.js';

describe('AI_SHARE_FAST_DIAG_FULL_MIN_INTERVAL_MS', () => {
  it('is exactly 30000', () => {
    expect(AI_SHARE_FAST_DIAG_FULL_MIN_INTERVAL_MS).toBe(30_000);
    expect(AI_SHARE_FAST_DIAG_FULL_MIN_INTERVAL_MS).toBe(30000);
  });
});

describe('shouldWriteFastDiagFull / forceFull strict true', () => {
  it('returns true when forceFull is strictly true even if interval has not elapsed', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 39999, forceFull: true })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, forceFull: true })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 0, lastFullAt: 999999, forceFull: true })).toBe(true);
  });

  it('returns true when forceFull is true regardless of invalid now / lastFullAt / minMs', () => {
    expect(shouldWriteFastDiagFull({ now: NaN, lastFullAt: NaN, forceFull: true })).toBe(true);
    expect(shouldWriteFastDiagFull({ forceFull: true })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 'abc', lastFullAt: 'xyz', minMs: 'abc', forceFull: true })).toBe(true);
  });

  it("does not force when forceFull is string 'true'", () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: 'true' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 50000, lastFullAt: 20000, forceFull: 'true' })).toBe(true);
  });

  it('does not force when forceFull is 1', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: 1 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 50000, lastFullAt: 20000, forceFull: 1 })).toBe(true);
  });

  it('does not force when forceFull is truthy non-true values', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: 'TRUE' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: {} })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: [] })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: '1' })).toBe(false);
  });

  it('does not force when forceFull is false / null / undefined / 0 / empty string', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: false })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: null })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: undefined })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: 0 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 20000, forceFull: '' })).toBe(false);
  });
});

describe('shouldWriteFastDiagFull / invalid argument object', () => {
  it('returns true for null', () => {
    expect(shouldWriteFastDiagFull(null)).toBe(true);
  });

  it('returns true for undefined and for no argument', () => {
    expect(shouldWriteFastDiagFull(undefined)).toBe(true);
    expect(shouldWriteFastDiagFull()).toBe(true);
  });

  it('returns true for numeric arguments treated as empty object', () => {
    expect(shouldWriteFastDiagFull(0)).toBe(true);
    expect(shouldWriteFastDiagFull(40000)).toBe(true);
    expect(shouldWriteFastDiagFull(-1)).toBe(true);
    expect(shouldWriteFastDiagFull(NaN)).toBe(true);
    expect(shouldWriteFastDiagFull(Infinity)).toBe(true);
  });

  it('returns true for string / boolean / empty string arguments treated as empty object', () => {
    expect(shouldWriteFastDiagFull('')).toBe(true);
    expect(shouldWriteFastDiagFull('40000')).toBe(true);
    expect(shouldWriteFastDiagFull('test-data-001')).toBe(true);
    expect(shouldWriteFastDiagFull(true)).toBe(true);
    expect(shouldWriteFastDiagFull(false)).toBe(true);
  });

  it('returns true for empty object and array', () => {
    expect(shouldWriteFastDiagFull({})).toBe(true);
    expect(shouldWriteFastDiagFull([])).toBe(true);
    expect(shouldWriteFastDiagFull([40000, 10000])).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / now invalid', () => {
  it('returns true when now is NaN', () => {
    expect(shouldWriteFastDiagFull({ now: NaN, lastFullAt: 10000 })).toBe(true);
  });

  it('returns true when now is Infinity / -Infinity', () => {
    expect(shouldWriteFastDiagFull({ now: Infinity, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: -Infinity, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 'Infinity', lastFullAt: 10000 })).toBe(true);
  });

  it('returns true when now is a non-numeric string', () => {
    expect(shouldWriteFastDiagFull({ now: 'abc', lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 'not-a-number', lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '40,000', lastFullAt: 10000 })).toBe(true);
  });

  it('returns true when now is undefined / missing / null-ish object values that become NaN', () => {
    expect(shouldWriteFastDiagFull({ lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: undefined, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: {}, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '😀', lastFullAt: 10000 })).toBe(true);
  });

  it('returns true when now is full-width digits string (Number gives NaN)', () => {
    expect(shouldWriteFastDiagFull({ now: '４００００', lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '４００００', lastFullAt: 10000, minMs: 1000 })).toBe(true);
  });

  it('handles now as empty string as Number("") === 0', () => {
    // 0 is finite, but lastFullAt > 0 makes now < last, and lastFullAt <= 0 also returns true
    expect(shouldWriteFastDiagFull({ now: '', lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '', lastFullAt: 0 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: null, lastFullAt: 10000 })).toBe(true);
  });

  it('handles now as null as Number(null) === 0', () => {
    expect(shouldWriteFastDiagFull({ now: null, lastFullAt: 10000 })).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / lastFullAt invalid or non-positive', () => {
  it('returns true when lastFullAt is 0', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 0 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: '0' })).toBe(true);
  });

  it('returns true when lastFullAt is negative', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: -1 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: -999999 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: '-100' })).toBe(true);
  });

  it('returns true when lastFullAt is NaN / Infinity / -Infinity', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: NaN })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: Infinity })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: -Infinity })).toBe(true);
  });

  it('returns true when lastFullAt is missing / undefined / non-numeric string', () => {
    expect(shouldWriteFastDiagFull({ now: 40000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: undefined })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 'abc' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: '😀😀' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: '４００００' })).toBe(true);
  });

  it('returns true when lastFullAt is empty string or null (both become 0)', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: '' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: null })).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / clock went backwards', () => {
  it('returns true when now < lastFullAt', () => {
    expect(shouldWriteFastDiagFull({ now: 9999, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 40000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 0, lastFullAt: 1 })).toBe(true);
  });

  it('returns true when now < lastFullAt with numeric strings', () => {
    expect(shouldWriteFastDiagFull({ now: '9999', lastFullAt: '10000' })).toBe(true);
  });

  it('does not treat now === lastFullAt as backwards; interval decides', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: 0 })).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / default interval 30000 boundary', () => {
  it('returns false when diff is 29999', () => {
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10001 })).toBe(false);
  });

  it('returns true when diff is exactly 30000', () => {
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 30000, lastFullAt: 1 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 30001, lastFullAt: 1 })).toBe(true);
  });

  it('returns true when diff is 30001 and larger', () => {
    expect(shouldWriteFastDiagFull({ now: 40001, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 100000, lastFullAt: 10000 })).toBe(true);
  });

  it('returns false for small diffs', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 10001, lastFullAt: 10000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 20000, lastFullAt: 10000 })).toBe(false);
  });

  it('applies default interval when minMs is undefined', () => {
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: undefined })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: undefined })).toBe(true);
  });

  it("applies default interval when minMs is 'abc' / NaN / Infinity / full-width / emoji", () => {
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: 'abc' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: 'abc' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: NaN })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: NaN })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: Infinity })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: Infinity })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: '３００００' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: '３００００' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: '😀' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: 10000, minMs: '😀' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 39999, lastFullAt: 10000, minMs: {} })).toBe(false);
  });
});

describe('shouldWriteFastDiagFull / minMs handling via Number', () => {
  it("uses numeric string minMs '1000' as 1000", () => {
    expect(shouldWriteFastDiagFull({ now: 10999, lastFullAt: 10000, minMs: '1000' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 11000, lastFullAt: 10000, minMs: '1000' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 11001, lastFullAt: 10000, minMs: '1000' })).toBe(true);
  });

  it('uses numeric minMs as-is at boundary', () => {
    expect(shouldWriteFastDiagFull({ now: 10999, lastFullAt: 10000, minMs: 1000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 11000, lastFullAt: 10000, minMs: 1000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10499, lastFullAt: 10000, minMs: 500 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 10500, lastFullAt: 10000, minMs: 500 })).toBe(true);
  });

  it('uses minMs null as 0, so any non-backwards case is true', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: null })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10001, lastFullAt: 10000, minMs: null })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 20000, lastFullAt: 10000, minMs: null })).toBe(true);
  });

  it('uses minMs 0 and empty string (Number("") === 0) as 0', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: 0 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: '' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10001, lastFullAt: 10000, minMs: '' })).toBe(true);
  });

  it('uses negative minMs as-is, so diff >= negative is true', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: -1 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: -30000 })).toBe(true);
  });

  it('uses fractional minMs as-is', () => {
    expect(shouldWriteFastDiagFull({ now: 10000, lastFullAt: 10000, minMs: 0.5 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 10001, lastFullAt: 10000, minMs: 0.5 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 11000, lastFullAt: 10000, minMs: 1000.5 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 11001, lastFullAt: 10000, minMs: 1000.5 })).toBe(true);
  });

  it('uses large minMs correctly', () => {
    expect(shouldWriteFastDiagFull({ now: 100000, lastFullAt: 10000, minMs: 100000 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 110000, lastFullAt: 10000, minMs: 100000 })).toBe(true);
  });

  it("uses whitespace-padded numeric string minMs via Number (' 1000 ')", () => {
    expect(shouldWriteFastDiagFull({ now: 10999, lastFullAt: 10000, minMs: ' 1000 ' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 11000, lastFullAt: 10000, minMs: ' 1000 ' })).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / numeric strings for now and lastFullAt', () => {
  it("reads now and lastFullAt numeric strings via Number ('40000' / '10000')", () => {
    expect(shouldWriteFastDiagFull({ now: '40000', lastFullAt: '10000' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '39999', lastFullAt: '10000' })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: '11000', lastFullAt: '10000', minMs: '1000' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '10999', lastFullAt: '10000', minMs: '1000' })).toBe(false);
  });

  it('reads whitespace-padded and decimal numeric strings via Number', () => {
    expect(shouldWriteFastDiagFull({ now: ' 40000 ', lastFullAt: ' 10000 ' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '40000.0', lastFullAt: '10000.0' })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: '39999.9', lastFullAt: '10000' })).toBe(false);
  });

  it('reads boolean values via Number (true becomes 1)', () => {
    // Number(true) === 1, which is <= 0 check for last and finite for now
    expect(shouldWriteFastDiagFull({ now: 40000, lastFullAt: true })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: true, lastFullAt: 10000 })).toBe(true);
  });
});

describe('shouldWriteFastDiagFull / huge values', () => {
  it('handles huge now and lastFullAt', () => {
    expect(shouldWriteFastDiagFull({ now: 1e15, lastFullAt: 1e15 - 29999 })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 1e15, lastFullAt: 1e15 - 30000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: Number.MAX_SAFE_INTEGER, lastFullAt: 10000 })).toBe(true);
    expect(shouldWriteFastDiagFull({ now: 1e15, lastFullAt: 10000, minMs: 1e15 })).toBe(false);
  });

  it('handles huge minMs', () => {
    expect(shouldWriteFastDiagFull({ now: 100000, lastFullAt: 10000, minMs: Number.MAX_SAFE_INTEGER })).toBe(false);
    expect(shouldWriteFastDiagFull({ now: 100000, lastFullAt: 10000, minMs: 1e12 })).toBe(false);
  });
});