import { describe, it, expect } from 'vitest';
import { resolveVisitorCount } from './resolveVisitorCount.js';

describe('resolveVisitorCount - priority of viewerCountFromDom', () => {
  it('returns viewerCountFromDom when it is a positive finite number', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 5088, panelWatchCount: 5164 })).toBe(5088);
  });

  it('returns viewerCountFromDom 0 as a valid value without falling back', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 0, panelWatchCount: 5164 })).toBe(0);
    expect(resolveVisitorCount({ viewerCountFromDom: 0, panelWatchCount: 0 })).toBe(0);
    expect(resolveVisitorCount({ viewerCountFromDom: 0 })).toBe(0);
  });

  it('returns -0 as a valid value without falling back', () => {
    expect(Object.is(resolveVisitorCount({ viewerCountFromDom: -0, panelWatchCount: 10 }), -0)).toBe(true);
  });

  it('returns a negative viewerCountFromDom as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: -1, panelWatchCount: 100 })).toBe(-1);
    expect(resolveVisitorCount({ viewerCountFromDom: -9999, panelWatchCount: 100 })).toBe(-9999);
  });

  it('returns a negative panelWatchCount as-is when viewerCountFromDom is missing', () => {
    expect(resolveVisitorCount({ panelWatchCount: -1 })).toBe(-1);
    expect(resolveVisitorCount({ panelWatchCount: -12345 })).toBe(-12345);
  });

  it('returns fractional numbers as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 1.5, panelWatchCount: 10 })).toBe(1.5);
    expect(resolveVisitorCount({ viewerCountFromDom: 0.1, panelWatchCount: 10 })).toBe(0.1);
    expect(resolveVisitorCount({ panelWatchCount: 3.14 })).toBe(3.14);
    expect(resolveVisitorCount({ panelWatchCount: -2.5 })).toBe(-2.5);
  });

  it('ignores officialViewerCount and other unrelated fields', () => {
    expect(resolveVisitorCount({ officialViewerCount: 42 })).toBe(null);
    expect(resolveVisitorCount({ officialViewerCount: 42, panelWatchCount: 7 })).toBe(7);
    expect(resolveVisitorCount({ officialViewerCount: 42, viewerCountFromDom: 9, panelWatchCount: 7 })).toBe(9);
    expect(resolveVisitorCount({ watchCount: 123, viewerCount: 456 })).toBe(null);
  });
});

describe('resolveVisitorCount - fallback to panelWatchCount', () => {
  it('falls back when viewerCountFromDom is undefined', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: undefined, panelWatchCount: 5164 })).toBe(5164);
    expect(resolveVisitorCount({ panelWatchCount: 5164 })).toBe(5164);
  });

  it('falls back when viewerCountFromDom is null', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: null, panelWatchCount: 100 })).toBe(100);
  });

  it('falls back when viewerCountFromDom is NaN', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: NaN, panelWatchCount: 100 })).toBe(100);
  });

  it('falls back when viewerCountFromDom is Infinity or -Infinity', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Infinity, panelWatchCount: 100 })).toBe(100);
    expect(resolveVisitorCount({ viewerCountFromDom: -Infinity, panelWatchCount: 100 })).toBe(100);
  });

  it('falls back when viewerCountFromDom is a numeric string', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '5088', panelWatchCount: 100 })).toBe(100);
    expect(resolveVisitorCount({ viewerCountFromDom: '0', panelWatchCount: 100 })).toBe(100);
    expect(resolveVisitorCount({ viewerCountFromDom: '-5', panelWatchCount: 100 })).toBe(100);
    expect(resolveVisitorCount({ viewerCountFromDom: '1.5', panelWatchCount: 100 })).toBe(100);
  });

  it('returns panelWatchCount 0 as a valid fallback value', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: null, panelWatchCount: 0 })).toBe(0);
    expect(resolveVisitorCount({ viewerCountFromDom: NaN, panelWatchCount: 0 })).toBe(0);
    expect(resolveVisitorCount({ panelWatchCount: 0 })).toBe(0);
  });
});

describe('resolveVisitorCount - returns null when neither source is valid', () => {
  it('returns null for an empty object', () => {
    expect(resolveVisitorCount({})).toBe(null);
  });

  it('returns null when both are undefined', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: undefined, panelWatchCount: undefined })).toBe(null);
  });

  it('returns null when both are null', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: null, panelWatchCount: null })).toBe(null);
  });

  it('returns null when both are NaN', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: NaN, panelWatchCount: NaN })).toBe(null);
  });

  it('returns null when both are Infinity / -Infinity', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Infinity, panelWatchCount: Infinity })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: -Infinity, panelWatchCount: -Infinity })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: Infinity, panelWatchCount: -Infinity })).toBe(null);
  });

  it('returns null when panelWatchCount alone is invalid', () => {
    expect(resolveVisitorCount({ panelWatchCount: NaN })).toBe(null);
    expect(resolveVisitorCount({ panelWatchCount: Infinity })).toBe(null);
    expect(resolveVisitorCount({ panelWatchCount: -Infinity })).toBe(null);
    expect(resolveVisitorCount({ panelWatchCount: null })).toBe(null);
    expect(resolveVisitorCount({ panelWatchCount: undefined })).toBe(null);
  });

  it('returns null when sources itself is null', () => {
    expect(resolveVisitorCount(null)).toBe(null);
  });

  it('returns null when sources itself is undefined', () => {
    expect(resolveVisitorCount(undefined)).toBe(null);
  });

  it('returns null when called with no argument', () => {
    expect(resolveVisitorCount()).toBe(null);
  });
});

describe('resolveVisitorCount - string, empty string, full-width and emoji inputs', () => {
  it('rejects empty string in both fields', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '', panelWatchCount: '' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: '', panelWatchCount: 12 })).toBe(12);
    expect(resolveVisitorCount({ panelWatchCount: '' })).toBe(null);
  });

  it('rejects whitespace-only strings', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: ' ', panelWatchCount: '  ' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: '   ', panelWatchCount: 3 })).toBe(3);
  });

  it('rejects strings with commas, spaces or signs even if they look numeric', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '5,088', panelWatchCount: '5,164' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: ' 5088 ', panelWatchCount: 1 })).toBe(1);
    expect(resolveVisitorCount({ viewerCountFromDom: '+5088', panelWatchCount: 1 })).toBe(1);
  });

  it('rejects full-width numeric strings', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '５０８８', panelWatchCount: '５１６４' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: '１２３', panelWatchCount: 45 })).toBe(45);
    expect(resolveVisitorCount({ viewerCountFromDom: '０', panelWatchCount: 45 })).toBe(45);
    expect(resolveVisitorCount({ panelWatchCount: '１２３' })).toBe(null);
  });

  it('rejects full-width characters mixed with ASCII digits', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '１２3', panelWatchCount: '４５6' })).toBe(null);
  });

  it('rejects emoji strings', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: '👀', panelWatchCount: '🎉' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: '👀100', panelWatchCount: 8 })).toBe(8);
    expect(resolveVisitorCount({ viewerCountFromDom: '100👀', panelWatchCount: 8 })).toBe(8);
    expect(resolveVisitorCount({ panelWatchCount: '✨' })).toBe(null);
  });

  it('rejects ordinary non-numeric strings including synthetic words', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 'synthetic-count', panelWatchCount: 'dummy' })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: '来場', panelWatchCount: 'テスト' })).toBe(null);
  });
});

describe('resolveVisitorCount - non-number types', () => {
  it('rejects booleans', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: true, panelWatchCount: false })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: true, panelWatchCount: 11 })).toBe(11);
    expect(resolveVisitorCount({ viewerCountFromDom: false, panelWatchCount: 11 })).toBe(11);
  });

  it('rejects arrays, including numeric arrays and empty arrays', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: [100], panelWatchCount: [200] })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: [], panelWatchCount: [] })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: [100], panelWatchCount: 2 })).toBe(2);
  });

  it('rejects plain objects, including objects with valueOf', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: { value: 100 }, panelWatchCount: { value: 200 } })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: { valueOf: () => 100 }, panelWatchCount: 4 })).toBe(4);
  });

  it('rejects BigInt values', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 100n, panelWatchCount: 200n })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: 100n, panelWatchCount: 6 })).toBe(6);
  });

  it('rejects symbols and functions', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Symbol('syn-1'), panelWatchCount: () => 100 })).toBe(null);
  });

  it('rejects Date and Number wrapper objects', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: new Date(0), panelWatchCount: new Number(100) })).toBe(null);
    expect(resolveVisitorCount({ viewerCountFromDom: new Number(100), panelWatchCount: 13 })).toBe(13);
  });

  it('handles non-object sources without throwing', () => {
    expect(resolveVisitorCount(0)).toBe(null);
    expect(resolveVisitorCount(100)).toBe(null);
    expect(resolveVisitorCount('5088')).toBe(null);
    expect(resolveVisitorCount('')).toBe(null);
    expect(resolveVisitorCount(true)).toBe(null);
    expect(resolveVisitorCount(false)).toBe(null);
    expect(resolveVisitorCount([])).toBe(null);
    expect(resolveVisitorCount(['synthetic'])).toBe(null);
  });
});

describe('resolveVisitorCount - boundary and huge values', () => {
  it('returns 1 and -1 exactly', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 1 })).toBe(1);
    expect(resolveVisitorCount({ viewerCountFromDom: -1 })).toBe(-1);
    expect(resolveVisitorCount({ panelWatchCount: 1 })).toBe(1);
  });

  it('returns the smallest positive number as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Number.MIN_VALUE, panelWatchCount: 10 })).toBe(Number.MIN_VALUE);
    expect(resolveVisitorCount({ panelWatchCount: Number.MIN_VALUE })).toBe(Number.MIN_VALUE);
  });

  it('returns Number.MAX_SAFE_INTEGER as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Number.MAX_SAFE_INTEGER, panelWatchCount: 1 })).toBe(Number.MAX_SAFE_INTEGER);
    expect(resolveVisitorCount({ panelWatchCount: Number.MAX_SAFE_INTEGER })).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('returns Number.MIN_SAFE_INTEGER as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Number.MIN_SAFE_INTEGER })).toBe(Number.MIN_SAFE_INTEGER);
    expect(resolveVisitorCount({ panelWatchCount: Number.MIN_SAFE_INTEGER })).toBe(Number.MIN_SAFE_INTEGER);
  });

  it('returns integers beyond MAX_SAFE_INTEGER when finite', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Number.MAX_SAFE_INTEGER + 1 })).toBe(Number.MAX_SAFE_INTEGER + 1);
    expect(resolveVisitorCount({ viewerCountFromDom: 1e15, panelWatchCount: 1 })).toBe(1e15);
    expect(resolveVisitorCount({ viewerCountFromDom: 1e100 })).toBe(1e100);
  });

  it('returns Number.MAX_VALUE as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: Number.MAX_VALUE, panelWatchCount: 1 })).toBe(Number.MAX_VALUE);
    expect(resolveVisitorCount({ panelWatchCount: Number.MAX_VALUE })).toBe(Number.MAX_VALUE);
    expect(resolveVisitorCount({ viewerCountFromDom: -Number.MAX_VALUE })).toBe(-Number.MAX_VALUE);
  });

  it('returns very small fractional values as-is', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 1e-100 })).toBe(1e-100);
    expect(resolveVisitorCount({ viewerCountFromDom: Number.EPSILON })).toBe(Number.EPSILON);
  });

  it('does not treat a huge valid viewerCountFromDom as missing in favour of panel', () => {
    expect(resolveVisitorCount({ viewerCountFromDom: 9007199254740991, panelWatchCount: 1 })).toBe(9007199254740991);
  });
});