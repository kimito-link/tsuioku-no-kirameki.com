import { describe, it, expect, vi, afterEach } from 'vitest';
import { shouldDeferHeavyPopupPaintDuringScroll } from './popupMainScrollDefer.js';

describe('shouldDeferHeavyPopupPaintDuringScroll extra', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('normal defer window with default deferMs=180', () => {
    it('returns true when diff is 0', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1000)).toBe(true);
    });

    it('returns true when diff is 1', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1001)).toBe(true);
    });

    it('returns true when diff is 179 (just below default 180)', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1179)).toBe(true);
    });

    it('returns false when diff is exactly 180 (boundary)', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1180)).toBe(false);
    });

    it('returns false when diff is 181 (just above default 180)', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1181)).toBe(false);
    });

    it('returns false when diff is far larger than deferMs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 10000)).toBe(false);
    });

    it('returns true when nowMs is before lastScrollAtMs (negative diff)', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 999)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 0)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, -5000)).toBe(true);
    });
  });

  describe('custom deferMs', () => {
    it('returns true when diff is deferMs - 1', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(5000, 5099, 100)).toBe(true);
    });

    it('returns false when diff equals deferMs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(5000, 5100, 100)).toBe(false);
    });

    it('returns false when diff exceeds deferMs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(5000, 5101, 100)).toBe(false);
    });

    it('returns true for deferMs=1 when diff is 0', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(2000, 2000, 1)).toBe(true);
    });

    it('returns false for deferMs=1 when diff is 1', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(2000, 2001, 1)).toBe(false);
    });

    it('supports fractional values', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000.5, 1100.4, 100)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000.5, 1100.5, 100)).toBe(false);
    });

    it('uses default 180 when deferMs is explicitly undefined', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1179, undefined)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1180, undefined)).toBe(false);
    });
  });

  describe('invalid lastScrollAtMs returns false', () => {
    it('returns false for 0', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(0, 100)).toBe(false);
    });

    it('returns false for negative values', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(-1, 100)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(-1000, 100)).toBe(false);
    });

    it('returns false for NaN', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(NaN, 1000)).toBe(false);
    });

    it('returns false for Infinity and -Infinity', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(Infinity, 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(-Infinity, 1000)).toBe(false);
    });

    it('returns false for null and undefined', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(null, 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(undefined, 1000)).toBe(false);
    });

    it('returns false for numeric strings', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll('100', 150)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll('1000', 1100)).toBe(false);
    });

    it('returns false for empty string, full-width digits, and emoji strings', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll('', 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(' ', 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll('１０００', 1100)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll('😀', 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll('合成テスト', 1000)).toBe(false);
    });

    it('returns false for boolean, object, and array inputs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(true, 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(false, 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll({}, 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll([], 1000)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll([1000], 1100)).toBe(false);
    });
  });

  describe('invalid nowMs returns false', () => {
    it('returns false for NaN', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, NaN)).toBe(false);
    });

    it('returns false for Infinity and -Infinity', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, Infinity)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, -Infinity)).toBe(false);
    });

    it('returns false for null (null does not trigger the default)', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, null)).toBe(false);
    });

    it('returns false for numeric strings, empty string, full-width digits, and emoji', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, '1100')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, '')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, '１１００')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, '😀')).toBe(false);
    });

    it('returns false for boolean, object, and array inputs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, true)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, {})).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, [1100])).toBe(false);
    });
  });

  describe('invalid deferMs returns false', () => {
    it('returns false for 0 and negative values', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, 0)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, -1)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, -180)).toBe(false);
    });

    it('returns false for NaN', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, NaN)).toBe(false);
    });

    it('returns false for Infinity and -Infinity', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, Infinity)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, -Infinity)).toBe(false);
    });

    it('returns false for null', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, null)).toBe(false);
    });

    it('returns false for numeric strings, empty string, full-width digits, and emoji', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, '180')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, '')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, '１８０')).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, '😀')).toBe(false);
    });

    it('returns false for boolean, object, and array inputs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, true)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, {})).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 1100, [180])).toBe(false);
    });
  });

  describe('huge values', () => {
    it('handles large timestamps within the defer window', () => {
      const base = 1_000_000_000_000_000;
      expect(shouldDeferHeavyPopupPaintDuringScroll(base, base + 179)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(base, base + 180)).toBe(false);
    });

    it('handles Number.MAX_SAFE_INTEGER vicinity', () => {
      const base = Number.MAX_SAFE_INTEGER - 1000;
      expect(shouldDeferHeavyPopupPaintDuringScroll(base, base + 100)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(base, base + 500)).toBe(false);
    });

    it('handles a huge deferMs', () => {
      // 1000 + MAX_SAFE_INTEGER は 2^53 を超えて丸められ、差が deferMs と等しくなる。
      // 比較は厳密な < なので、この入力では見送らない。
      expect(
        shouldDeferHeavyPopupPaintDuringScroll(1000, 1000 + Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1)
      ).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000, 999999, 1e15)).toBe(true);
    });

    it('returns false for a huge diff with the default deferMs', () => {
      expect(shouldDeferHeavyPopupPaintDuringScroll(1, Number.MAX_SAFE_INTEGER)).toBe(false);
    });
  });

  describe('nowMs omitted uses Date.now()', () => {
    it('returns true when lastScrollAtMs is 179ms before the fixed now', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      expect(shouldDeferHeavyPopupPaintDuringScroll(9821)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(9821, undefined)).toBe(true);
    });

    it('returns false when lastScrollAtMs is exactly 180ms before the fixed now', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      expect(shouldDeferHeavyPopupPaintDuringScroll(9820)).toBe(false);
      expect(shouldDeferHeavyPopupPaintDuringScroll(9820, undefined)).toBe(false);
    });

    it('returns true when lastScrollAtMs equals the fixed now and when it is in the future', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      expect(shouldDeferHeavyPopupPaintDuringScroll(10000)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(10100)).toBe(true);
    });

    it('returns false when lastScrollAtMs is far before the fixed now', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      expect(shouldDeferHeavyPopupPaintDuringScroll(1000)).toBe(false);
    });

    it('respects a custom deferMs when nowMs is omitted', () => {
      vi.useFakeTimers();
      vi.setSystemTime(50000);
      expect(shouldDeferHeavyPopupPaintDuringScroll(49950, undefined, 100)).toBe(true);
      expect(shouldDeferHeavyPopupPaintDuringScroll(49900, undefined, 100)).toBe(false);
    });
  });
});