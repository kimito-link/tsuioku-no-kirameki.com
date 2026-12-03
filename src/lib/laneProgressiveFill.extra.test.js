import { describe, it, expect } from 'vitest';
import {
  LANE_PROGRESSIVE_MIN_ITEMS,
  LANE_PROGRESSIVE_NEW_PER_PASS,
  shouldFillLaneProgressively,
  mayBuildNewLaneTileNow,
} from './laneProgressiveFill.js';

describe('laneProgressiveFill constants', () => {
  it('LANE_PROGRESSIVE_MIN_ITEMS is 600', () => {
    expect(LANE_PROGRESSIVE_MIN_ITEMS).toBe(600);
  });

  it('LANE_PROGRESSIVE_NEW_PER_PASS is 250', () => {
    expect(LANE_PROGRESSIVE_NEW_PER_PASS).toBe(250);
  });
});

describe('shouldFillLaneProgressively', () => {
  describe('boundary of LANE_PROGRESSIVE_MIN_ITEMS', () => {
    it('returns false for 599 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 599, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('returns true for 600 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('returns true for 601 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 601, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('returns false for 599.9 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 599.9, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('returns true for 600.0 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600.0, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('returns true for 600.5 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600.5, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('returns false for 0 items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 0, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('returns false for negative items', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: -1, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: -600, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('returns true for huge finite values', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 1000000, hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({
          itemCount: Number.MAX_SAFE_INTEGER,
          hasWrap: false,
          canSchedule: true,
        }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 1e100, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });
  });

  describe('hasWrap handling', () => {
    it('returns false when hasWrap is exactly true even for a huge count', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 10000, hasWrap: true, canSchedule: true }),
      ).toBe(false);
    });

    it('returns false when hasWrap is true at the boundary', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: true, canSchedule: true }),
      ).toBe(false);
    });

    it('does not block for hasWrap values other than strict true', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: 1, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: 'true', canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: 'yes', canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: null, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: undefined, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: 0, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: '', canSchedule: true }),
      ).toBe(true);
    });

    it('allows a missing hasWrap field', () => {
      expect(shouldFillLaneProgressively({ itemCount: 600, canSchedule: true })).toBe(true);
    });
  });

  describe('canSchedule handling', () => {
    it('returns true only when canSchedule is exactly true', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('returns false when canSchedule is false', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: false }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 10000, hasWrap: false, canSchedule: false }),
      ).toBe(false);
    });

    it('returns false for canSchedule values other than strict true', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: 1 }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: 'true' }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: 'yes' }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: null }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: undefined }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: 0 }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: '' }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: [] }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 600, hasWrap: false, canSchedule: {} }),
      ).toBe(false);
    });

    it('returns false when canSchedule is missing', () => {
      expect(shouldFillLaneProgressively({ itemCount: 600, hasWrap: false })).toBe(false);
    });
  });

  describe('invalid ctx', () => {
    it('returns false for null and undefined', () => {
      expect(shouldFillLaneProgressively(null)).toBe(false);
      expect(shouldFillLaneProgressively(undefined)).toBe(false);
      expect(shouldFillLaneProgressively()).toBe(false);
    });

    it('returns false for non-object ctx', () => {
      expect(shouldFillLaneProgressively(0)).toBe(false);
      expect(shouldFillLaneProgressively(600)).toBe(false);
      expect(shouldFillLaneProgressively('')).toBe(false);
      expect(shouldFillLaneProgressively('sample-text')).toBe(false);
      expect(shouldFillLaneProgressively(true)).toBe(false);
      expect(shouldFillLaneProgressively(false)).toBe(false);
      expect(shouldFillLaneProgressively(NaN)).toBe(false);
    });

    it('returns false for an empty object', () => {
      expect(shouldFillLaneProgressively({})).toBe(false);
    });

    it('returns false for an array ctx without canSchedule true', () => {
      expect(shouldFillLaneProgressively([])).toBe(false);
      expect(shouldFillLaneProgressively([600])).toBe(false);
    });
  });

  describe('itemCount coercion', () => {
    it('accepts a numeric string at and above the boundary', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: '600', hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: '601', hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: ' 600 ', hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });

    it('rejects a numeric string below the boundary', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: '599', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '0', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '-600', hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('rejects empty and whitespace-only strings', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: '', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '   ', hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('rejects NaN and non-numeric strings', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: NaN, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 'abc', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '600abc', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 'abc600', hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('rejects Infinity and -Infinity', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: Infinity, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: -Infinity, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 'Infinity', hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('rejects null, undefined and booleans as itemCount', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: null, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: undefined, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: true, hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: false, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('rejects full-width numeric strings and emoji strings', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: '６００', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '６０１', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '😀', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: '😀600', hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: 'テスト600', hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('handles array and object itemCount via Number coercion', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: [600], hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: [], hasWrap: false, canSchedule: true }),
      ).toBe(false);
      expect(
        shouldFillLaneProgressively({ itemCount: {}, hasWrap: false, canSchedule: true }),
      ).toBe(false);
    });

    it('accepts exponential notation above the boundary', () => {
      expect(
        shouldFillLaneProgressively({ itemCount: '6e2', hasWrap: false, canSchedule: true }),
      ).toBe(true);
      expect(
        shouldFillLaneProgressively({ itemCount: 6e2, hasWrap: false, canSchedule: true }),
      ).toBe(true);
    });
  });
});

describe('mayBuildNewLaneTileNow', () => {
  describe('non-progressive mode always allows building', () => {
    it('returns true for null and undefined ctx', () => {
      expect(mayBuildNewLaneTileNow(null)).toBe(true);
      expect(mayBuildNewLaneTileNow(undefined)).toBe(true);
      expect(mayBuildNewLaneTileNow()).toBe(true);
    });

    it('returns true for empty or falsy ctx', () => {
      expect(mayBuildNewLaneTileNow(0)).toBe(true);
      expect(mayBuildNewLaneTileNow('')).toBe(true);
      expect(mayBuildNewLaneTileNow(false)).toBe(true);
      expect(mayBuildNewLaneTileNow({})).toBe(true);
    });

    it('returns true when progressive is false regardless of count', () => {
      expect(mayBuildNewLaneTileNow({ progressive: false, newBuiltSoFar: 0 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: false, newBuiltSoFar: 249 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: false, newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: false, newBuiltSoFar: 1000000 })).toBe(true);
    });

    it('returns true for progressive values other than strict true', () => {
      expect(mayBuildNewLaneTileNow({ progressive: 1, newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: 'true', newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: 'yes', newBuiltSoFar: 9999 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: null, newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: undefined, newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: 0, newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: '', newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: [], newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: {}, newBuiltSoFar: 250 })).toBe(true);
    });

    it('returns true when progressive is missing', () => {
      expect(mayBuildNewLaneTileNow({ newBuiltSoFar: 250 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ newBuiltSoFar: 10000 })).toBe(true);
    });
  });

  describe('boundary of LANE_PROGRESSIVE_NEW_PER_PASS when progressive is true', () => {
    it('returns true for 0 built so far', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 0 })).toBe(true);
    });

    it('returns true for 249 built so far', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 249 })).toBe(true);
    });

    it('returns false for 250 built so far', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 250 })).toBe(false);
    });

    it('returns false for 251 built so far', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 251 })).toBe(false);
    });

    it('returns true for 249.9 and false for 250.0', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 249.9 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 250.0 })).toBe(false);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 250.1 })).toBe(false);
    });

    it('returns true for negative counts', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: -1 })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: -250 })).toBe(true);
    });

    it('returns false for huge finite counts', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 1000000 })).toBe(false);
      expect(
        mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: Number.MAX_SAFE_INTEGER }),
      ).toBe(false);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 1e100 })).toBe(false);
    });

    it('returns false for Infinity and true for -Infinity', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: Infinity })).toBe(false);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: -Infinity })).toBe(true);
    });
  });

  describe('newBuiltSoFar coercion when progressive is true', () => {
    it('treats missing, null, undefined and empty string as 0', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: null })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: undefined })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '   ' })).toBe(true);
    });

    it('treats NaN and non-numeric strings as 0', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: NaN })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 'abc' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '250abc' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: {} })).toBe(true);
    });

    it('accepts numeric strings at the boundary', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '0' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '249' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '250' })).toBe(false);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '251' })).toBe(false);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: ' 249 ' })).toBe(true);
    });

    it('treats full-width numeric strings and emoji strings as 0', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '２４９' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '２５０' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '😀' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: '😀250' })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: 'テスト' })).toBe(true);
    });

    it('handles booleans and arrays via Number coercion', () => {
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: true })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: false })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: [] })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: [249] })).toBe(true);
      expect(mayBuildNewLaneTileNow({ progressive: true, newBuiltSoFar: [250] })).toBe(false);
    });
  });
});