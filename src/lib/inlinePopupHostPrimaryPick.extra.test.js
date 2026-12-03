import { describe, it, expect } from 'vitest';
import { indexOfMaxRectArea } from './inlinePopupHostPrimaryPick.js';

describe('indexOfMaxRectArea', () => {
  describe('basic / normal cases', () => {
    it('returns 0 for an empty array', () => {
      expect(indexOfMaxRectArea([])).toBe(0);
    });

    it('returns 0 for a single element', () => {
      expect(indexOfMaxRectArea([{ w: 10, h: 20 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 0, h: 0 }])).toBe(0);
    });

    it('returns the index of the largest area', () => {
      expect(indexOfMaxRectArea([{ w: 3, h: 4 }, { w: 5, h: 5 }, { w: 2, h: 2 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: 10 }, { w: 2, h: 2 }, { w: 3, h: 3 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 2, h: 2 }, { w: 3, h: 3 }, { w: 10, h: 10 }])).toBe(2);
    });

    it('compares by area, not by w or h alone', () => {
      // 100x1 = 100, 9x9 = 81, 1x100 = 100 -> first wins on tie at the end
      expect(indexOfMaxRectArea([{ w: 100, h: 1 }, { w: 9, h: 9 }, { w: 1, h: 100 }])).toBe(0);
      // 2x50 = 100, 20x6 = 120
      expect(indexOfMaxRectArea([{ w: 2, h: 50 }, { w: 20, h: 6 }])).toBe(1);
    });

    it('handles fractional sizes', () => {
      expect(indexOfMaxRectArea([{ w: 0.5, h: 0.5 }, { w: 1.5, h: 2 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 0.1, h: 0.1 }, { w: 0.2, h: 0.2 }])).toBe(1);
    });

    it('does not mutate the input', () => {
      const rects = [{ w: 2, h: 3 }, { w: 4, h: 5 }];
      const snapshot = [{ w: 2, h: 3 }, { w: 4, h: 5 }];
      expect(indexOfMaxRectArea(rects)).toBe(1);
      expect(rects).toEqual(snapshot);
    });

    it('ignores extra properties, including full-width and emoji strings', () => {
      const rects = [
        { w: 2, h: 2, id: 'syn-rect-a', label: 'テストＡ' },
        { w: 3, h: 3, id: 'syn-rect-b', label: '😀😀' },
      ];
      expect(indexOfMaxRectArea(rects)).toBe(1);
    });
  });

  describe('tie-breaking / stability', () => {
    it('keeps the first index when areas are equal', () => {
      expect(indexOfMaxRectArea([{ w: 10, h: 10 }, { w: 20, h: 5 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 20, h: 5 }, { w: 10, h: 10 }, { w: 25, h: 4 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 1, h: 4 }, { w: 4, h: 1 }, { w: 2, h: 2 }])).toBe(0);
    });

    it('keeps the earlier index when a later equal area appears after the max', () => {
      expect(indexOfMaxRectArea([{ w: 1, h: 1 }, { w: 6, h: 6 }, { w: 9, h: 4 }])).toBe(1);
    });

    it('returns 0 when all areas are 0', () => {
      expect(indexOfMaxRectArea([{ w: 0, h: 100 }, { w: 100, h: 0 }, { w: 0, h: 0 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 0, h: 0 }, { w: 0, h: 0 }, { w: 0, h: 0 }])).toBe(0);
    });
  });

  describe('zero / negative / boundary values for w and h', () => {
    it('treats a negative w or h as area 0', () => {
      expect(indexOfMaxRectArea([{ w: -5, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 5, h: -10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: -5, h: -10 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: -1, h: -1 }, { w: -100, h: 100 }])).toBe(0);
    });

    it('treats -0 as area 0', () => {
      expect(indexOfMaxRectArea([{ w: -0, h: 10 }, { w: 0, h: 10 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: -0, h: 10 }, { w: 1, h: 1 }])).toBe(1);
    });

    it('treats a zero side as area 0 even if the other side is huge', () => {
      expect(indexOfMaxRectArea([{ w: 0, h: 1e9 }, { w: 1, h: 1 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 1e9, h: 0 }, { w: 1, h: 1 }])).toBe(1);
    });

    it('handles the smallest positive values', () => {
      expect(indexOfMaxRectArea([{ w: Number.MIN_VALUE, h: 1 }, { w: 0, h: 0 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 0, h: 0 }, { w: Number.MIN_VALUE, h: 1 }])).toBe(1);
    });
  });

  describe('non-finite numbers', () => {
    it('treats NaN as area 0', () => {
      expect(indexOfMaxRectArea([{ w: NaN, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: NaN }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: NaN, h: NaN }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: NaN, h: NaN }, { w: NaN, h: 10 }])).toBe(0);
    });

    it('treats Infinity and -Infinity as area 0', () => {
      expect(indexOfMaxRectArea([{ w: Infinity, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: Infinity }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: -Infinity, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: Infinity, h: Infinity }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: Infinity, h: Infinity }, { w: 1, h: 1 }])).toBe(1);
    });
  });

  describe('non-number w / h: strings, empty string, full-width, emoji', () => {
    it('treats numeric strings as area 0 (no coercion)', () => {
      expect(indexOfMaxRectArea([{ w: '10', h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: '10' }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: '100', h: '100' }])).toBe(0);
    });

    it('treats empty strings as area 0', () => {
      expect(indexOfMaxRectArea([{ w: '', h: '' }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: '', h: 10 }, { w: 1, h: 1 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: ' ', h: ' ' }, { w: 1, h: 1 }])).toBe(1);
    });

    it('treats full-width digit strings as area 0', () => {
      expect(indexOfMaxRectArea([{ w: '１０', h: '２０' }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: '１００', h: '１００' }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: '　', h: '　' }, { w: 1, h: 1 }])).toBe(1);
    });

    it('treats emoji strings as area 0', () => {
      expect(indexOfMaxRectArea([{ w: '😀', h: '😀' }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: '😀😀😀', h: 10 }, { w: 1, h: 1 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 'syn-🎉', h: 'syn-🎉' }, { w: 1, h: 1 }])).toBe(1);
    });
  });

  describe('non-number w / h: null, undefined, boolean, object, bigint, symbol', () => {
    it('treats undefined / missing properties as area 0', () => {
      expect(indexOfMaxRectArea([{ w: undefined, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: undefined }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{}])).toBe(0);
      expect(indexOfMaxRectArea([{}, {}])).toBe(0);
      expect(indexOfMaxRectArea([{}, { w: 1, h: 1 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 5 }, { h: 5 }, { w: 2, h: 2 }])).toBe(2);
    });

    it('treats null w / h as area 0', () => {
      expect(indexOfMaxRectArea([{ w: null, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10, h: null }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: null, h: null }])).toBe(0);
    });

    it('treats boolean, object, array, bigint and symbol w / h as area 0', () => {
      expect(indexOfMaxRectArea([{ w: true, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: false, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: {}, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: [10], h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 10n, h: 10 }, { w: 2, h: 3 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: Symbol('syn-w'), h: 10 }, { w: 2, h: 3 }])).toBe(1);
    });
  });

  describe('large values', () => {
    it('handles large finite values', () => {
      expect(indexOfMaxRectArea([{ w: 1e6, h: 1e6 }, { w: 10, h: 10 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 10, h: 10 }, { w: 1e6, h: 1e6 }])).toBe(1);
      expect(indexOfMaxRectArea([{ w: 1e9, h: 1e9 }, { w: 1e9, h: 1e9 }])).toBe(0);
    });

    it('handles Number.MAX_SAFE_INTEGER and Number.MAX_VALUE', () => {
      expect(indexOfMaxRectArea([{ w: Number.MAX_SAFE_INTEGER, h: 1 }, { w: 10, h: 10 }])).toBe(0);
      expect(indexOfMaxRectArea([{ w: 10, h: 10 }, { w: Number.MAX_VALUE, h: 2 }])).toBe(1);
      // Product overflows to Infinity, which is still greater than a finite area.
      expect(indexOfMaxRectArea([{ w: 10, h: 10 }, { w: Number.MAX_VALUE, h: Number.MAX_VALUE }])).toBe(1);
      // Both products overflow to Infinity, so the first one is kept.
      expect(indexOfMaxRectArea([
        { w: Number.MAX_VALUE, h: Number.MAX_VALUE },
        { w: Number.MAX_VALUE, h: Number.MAX_VALUE },
      ])).toBe(0);
    });

    it('handles a long array and finds a max at the end', () => {
      const rects = Array.from({ length: 100 }, () => ({ w: 1, h: 1 }));
      rects.push({ w: 2, h: 2 });
      expect(indexOfMaxRectArea(rects)).toBe(100);
      rects.push({ w: 2, h: 2 });
      expect(indexOfMaxRectArea(rects)).toBe(100);
    });
  });

  describe('abnormal rects argument itself', () => {
    it('returns 0 for an empty string (length 0)', () => {
      expect(indexOfMaxRectArea('')).toBe(0);
    });

    it('returns 0 for a non-empty string, because every element has area 0', () => {
      expect(indexOfMaxRectArea('syn')).toBe(0);
      expect(indexOfMaxRectArea('😀')).toBe(0);
      expect(indexOfMaxRectArea('あいうえお')).toBe(0);
    });

    it('returns 0 for values whose length is undefined', () => {
      expect(indexOfMaxRectArea({})).toBe(0);
      expect(indexOfMaxRectArea(0)).toBe(0);
      expect(indexOfMaxRectArea(123)).toBe(0);
    });

    it('throws a TypeError for null / undefined rects', () => {
      expect(() => indexOfMaxRectArea(null)).toThrow(TypeError);
      expect(() => indexOfMaxRectArea(undefined)).toThrow(TypeError);
      expect(() => indexOfMaxRectArea()).toThrow(TypeError);
    });

    it('throws a TypeError when an element itself is null / undefined', () => {
      expect(() => indexOfMaxRectArea([null])).toThrow(TypeError);
      expect(() => indexOfMaxRectArea([undefined])).toThrow(TypeError);
      expect(() => indexOfMaxRectArea([{ w: 1, h: 1 }, null])).toThrow(TypeError);
    });
  });
});