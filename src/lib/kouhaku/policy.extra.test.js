import { describe, it, expect } from 'vitest';
import { viewState } from './policy.js';

// JST 2024-01-01 00:00:00.000 = UTC 2023-12-31 15:00:00.000
const JST_2024_01_01_START = new Date(Date.UTC(2023, 11, 31, 15, 0, 0, 0));
// JST 2024-01-01 23:59:59.999 = UTC 2024-01-01 14:59:59.999
const JST_2024_01_01_END = new Date(Date.UTC(2024, 0, 1, 14, 59, 59, 999));
// JST 2024-01-02 00:00:00.000 = UTC 2024-01-01 15:00:00.000
const JST_2024_01_02_START = new Date(Date.UTC(2024, 0, 1, 15, 0, 0, 0));

describe('viewState', () => {
  describe('same JST date returns the state unchanged', () => {
    it('returns the same reference at the start of the JST day', () => {
      const state = { jstDate: '2024-01-01', attempts: 3, lastError: '作り物のエラー', etag: '"etag-a"', snapshot: { pt: 10 } };
      expect(viewState(state, JST_2024_01_01_START)).toBe(state);
    });

    it('returns the same reference at the end of the same JST day', () => {
      const state = { jstDate: '2024-01-01', attempts: 7, lastError: '作り物のエラー' };
      expect(viewState(state, JST_2024_01_01_END)).toBe(state);
    });

    it('returns the same reference for a different UTC date that is the same JST date', () => {
      // UTC 2023-12-31 20:00 is JST 2024-01-01 05:00
      const state = { jstDate: '2024-01-01', attempts: 2, lastError: null };
      expect(viewState(state, new Date(Date.UTC(2023, 11, 31, 20, 0, 0)))).toBe(state);
    });

    it('does not reset attempts or lastError when the date matches', () => {
      const state = { jstDate: '2024-01-01', attempts: 5, lastError: '作り物のエラー🎉' };
      const result = viewState(state, JST_2024_01_01_START);
      expect(result.attempts).toBe(5);
      expect(result.lastError).toBe('作り物のエラー🎉');
    });

    it('preserves a huge attempts value when the date matches', () => {
      const state = { jstDate: '2024-01-01', attempts: Number.MAX_SAFE_INTEGER, lastError: 'e' };
      expect(viewState(state, JST_2024_01_01_START)).toBe(state);
      expect(viewState(state, JST_2024_01_01_START).attempts).toBe(9007199254740991);
    });

    it('preserves negative, zero and fractional attempts when the date matches', () => {
      for (const attempts of [0, -1, -999, 1.5, NaN, Infinity]) {
        const state = { jstDate: '2024-01-01', attempts, lastError: 'e' };
        expect(viewState(state, JST_2024_01_01_START)).toBe(state);
      }
    });

    it('matches the epoch JST date', () => {
      // new Date(0) is UTC 1970-01-01 00:00, JST 1970-01-01 09:00
      const state = { jstDate: '1970-01-01', attempts: 4, lastError: 'e' };
      expect(viewState(state, new Date(0))).toBe(state);
    });

    it('matches a leap day', () => {
      // JST 2024-02-29 00:00 = UTC 2024-02-28 15:00
      const state = { jstDate: '2024-02-29', attempts: 1, lastError: 'e' };
      expect(viewState(state, new Date(Date.UTC(2024, 1, 28, 15, 0, 0)))).toBe(state);
    });
  });

  describe('different JST date resets only attempts and lastError', () => {
    it('returns a new object with attempts 0 and lastError null on the next JST day', () => {
      const state = { jstDate: '2024-01-01', attempts: 3, lastError: '作り物のエラー', etag: '"etag-a"' };
      const result = viewState(state, JST_2024_01_02_START);
      expect(result).not.toBe(state);
      expect(result).toEqual({ jstDate: '2024-01-02', attempts: 0, lastError: null, etag: '"etag-a"' });
    });

    it('crosses the JST boundary exactly at UTC 15:00', () => {
      const state = { jstDate: '2023-12-31', attempts: 9, lastError: 'e' };
      expect(viewState(state, new Date(Date.UTC(2023, 11, 31, 14, 59, 59, 999)))).toBe(state);
      const result = viewState(state, new Date(Date.UTC(2023, 11, 31, 15, 0, 0, 0)));
      expect(result).toEqual({ jstDate: '2024-01-01', attempts: 0, lastError: null });
    });

    it('rolls over the year in JST', () => {
      const state = { jstDate: '2023-12-31', attempts: 2, lastError: 'e' };
      // JST 2024-01-01 00:00 = UTC 2023-12-31 15:00
      expect(viewState(state, JST_2024_01_01_START).jstDate).toBe('2024-01-01');
    });

    it('rolls over a month and zero-pads month and day', () => {
      const state = { jstDate: '2024-01-31', attempts: 2, lastError: 'e' };
      // JST 2024-02-01 00:00 = UTC 2024-01-31 15:00
      expect(viewState(state, new Date(Date.UTC(2024, 0, 31, 15, 0, 0)))).toEqual({
        jstDate: '2024-02-01',
        attempts: 0,
        lastError: null,
      });
      // JST 2024-03-05 00:00 = UTC 2024-03-04 15:00
      const state2 = { jstDate: '2024-03-04', attempts: 2, lastError: 'e' };
      expect(viewState(state2, new Date(Date.UTC(2024, 2, 4, 15, 0, 0))).jstDate).toBe('2024-03-05');
    });

    it('moves from a leap day to March 1 in JST', () => {
      const state = { jstDate: '2024-02-29', attempts: 6, lastError: 'e' };
      // JST 2024-03-01 00:00 = UTC 2024-02-29 15:00
      expect(viewState(state, new Date(Date.UTC(2024, 1, 29, 15, 0, 0))).jstDate).toBe('2024-03-01');
    });

    it('moves to an earlier date as well when jstDate differs', () => {
      const state = { jstDate: '2024-01-02', attempts: 3, lastError: 'e', etag: '"x"' };
      const result = viewState(state, JST_2024_01_01_START);
      expect(result).toEqual({ jstDate: '2024-01-01', attempts: 0, lastError: null, etag: '"x"' });
    });

    it('preserves etag, snapshot and other extra fields by shallow copy', () => {
      const snapshot = { pt: 123, label: '作り物のスナップショット🎉' };
      const state = { jstDate: '2023-12-31', attempts: 8, lastError: 'e', etag: '"etag-b"', snapshot, extra: '全角文字', count: 42 };
      const result = viewState(state, JST_2024_01_01_START);
      expect(result.etag).toBe('"etag-b"');
      expect(result.snapshot).toBe(snapshot);
      expect(result.extra).toBe('全角文字');
      expect(result.count).toBe(42);
    });

    it('does not mutate the original state', () => {
      const state = { jstDate: '2023-12-31', attempts: 7, lastError: '作り物のエラー', etag: '"e1"' };
      viewState(state, JST_2024_01_01_START);
      expect(state).toEqual({ jstDate: '2023-12-31', attempts: 7, lastError: '作り物のエラー', etag: '"e1"' });
    });

    it('resets even when attempts is already 0 and lastError is already null', () => {
      const state = { jstDate: '2023-12-31', attempts: 0, lastError: null, etag: '"e2"' };
      const result = viewState(state, JST_2024_01_01_START);
      expect(result).not.toBe(state);
      expect(result).toEqual({ jstDate: '2024-01-01', attempts: 0, lastError: null, etag: '"e2"' });
    });

    it('clears a non-string lastError such as an Error-like object, number or boolean', () => {
      for (const lastError of [{ message: '作り物' }, 500, true, ['e'], null, undefined]) {
        const state = { jstDate: '2023-12-31', attempts: 1, lastError };
        expect(viewState(state, JST_2024_01_01_START).lastError).toBeNull();
      }
    });

    it('resets a huge attempts value on a date change', () => {
      const state = { jstDate: '2023-12-31', attempts: Number.MAX_VALUE, lastError: 'e' };
      expect(viewState(state, JST_2024_01_01_START).attempts).toBe(0);
    });
  });

  describe('abnormal jstDate values are treated as a different date', () => {
    it.each([
      ['empty string', ''],
      ['null', null],
      ['undefined', undefined],
      ['full-width digits', '２０２４-０１-０１'],
      ['emoji', '🎉'],
      ['date with emoji', '2024-01-01🎉'],
      ['full-width text', 'あいうえお'],
      ['un-padded date', '2024-1-1'],
      ['date with slashes', '2024/01/01'],
      ['date with a trailing space', '2024-01-01 '],
      ['date with a leading space', ' 2024-01-01'],
      ['huge string', 'x'.repeat(10000)],
    ])('resets when jstDate is %s', (_label, jstDate) => {
      const state = { jstDate, attempts: 4, lastError: '作り物のエラー', etag: '"keep"' };
      const result = viewState(state, JST_2024_01_01_START);
      expect(result).not.toBe(state);
      expect(result).toEqual({ jstDate: '2024-01-01', attempts: 0, lastError: null, etag: '"keep"' });
    });

    it('resets when jstDate is a number, boolean, object or array', () => {
      for (const jstDate of [20240101, 0, true, false, {}, [], NaN]) {
        const state = { jstDate, attempts: 2, lastError: 'e' };
        const result = viewState(state, JST_2024_01_01_START);
        expect(result.jstDate).toBe('2024-01-01');
        expect(result.attempts).toBe(0);
        expect(result.lastError).toBeNull();
      }
    });

    it('handles a state with no fields at all', () => {
      expect(viewState({}, JST_2024_01_01_START)).toEqual({
        jstDate: '2024-01-01',
        attempts: 0,
        lastError: null,
      });
    });

    it('handles a state missing attempts and lastError', () => {
      expect(viewState({ jstDate: '2020-05-05', etag: '"only"' }, JST_2024_01_01_START)).toEqual({
        jstDate: '2024-01-01',
        attempts: 0,
        lastError: null,
        etag: '"only"',
      });
    });
  });

  describe('abnormal state values', () => {
    it('throws a TypeError for null state', () => {
      expect(() => viewState(null, JST_2024_01_01_START)).toThrow(TypeError);
    });

    it('throws a TypeError for undefined state', () => {
      expect(() => viewState(undefined, JST_2024_01_01_START)).toThrow(TypeError);
    });

    it('spreads a string state into indexed properties on a date change', () => {
      expect(viewState('abc', JST_2024_01_01_START)).toEqual({
        0: 'a',
        1: 'b',
        2: 'c',
        jstDate: '2024-01-01',
        attempts: 0,
        lastError: null,
      });
    });

    it('spreads a number or boolean state into only the new fields', () => {
      const expected = { jstDate: '2024-01-01', attempts: 0, lastError: null };
      expect(viewState(123, JST_2024_01_01_START)).toEqual(expected);
      expect(viewState(true, JST_2024_01_01_START)).toEqual(expected);
      expect(viewState(0, JST_2024_01_01_START)).toEqual(expected);
    });
  });

  describe('abnormal now values', () => {
    it('throws a TypeError for null or undefined now', () => {
      const state = { jstDate: '2024-01-01', attempts: 1, lastError: 'e' };
      expect(() => viewState(state, null)).toThrow(TypeError);
      expect(() => viewState(state, undefined)).toThrow(TypeError);
    });

    it('throws a TypeError for non-Date now values', () => {
      const state = { jstDate: '2024-01-01', attempts: 1, lastError: 'e' };
      for (const now of ['', '2024-01-01', '２０２４-０１-０１', '🎉', 0, 1704067200000, true, false, {}, [], NaN]) {
        expect(() => viewState(state, now)).toThrow(TypeError);
      }
    });

    it('treats an invalid Date as the string "NaN-NaN-NaN" and resets', () => {
      const state = { jstDate: '2024-01-01', attempts: 3, lastError: '作り物のエラー', etag: '"keep"' };
      const result = viewState(state, new Date(NaN));
      expect(result).toEqual({ jstDate: 'NaN-NaN-NaN', attempts: 0, lastError: null, etag: '"keep"' });
    });

    it('returns the same reference for an invalid Date when jstDate is already "NaN-NaN-NaN"', () => {
      const state = { jstDate: 'NaN-NaN-NaN', attempts: 5, lastError: '作り物のエラー' };
      expect(viewState(state, new Date(NaN))).toBe(state);
      expect(viewState(state, new Date('作り物の文字列'))).toBe(state);
    });

    it('treats the maximum Date as invalid after the JST shift overflows it', () => {
      // 8640000000000000 is the maximum Date time; adding the 9-hour JST offset makes it invalid
      const state = { jstDate: '2024-01-01', attempts: 3, lastError: 'e' };
      expect(viewState(state, new Date(8640000000000000)).jstDate).toBe('NaN-NaN-NaN');
      expect(viewState(state, new Date(8640000000000001)).jstDate).toBe('NaN-NaN-NaN');
    });

    it('handles a Date far in the past', () => {
      // JST 0001-01-01 is reached from a UTC date in year 0; check a concrete early date instead
      const state = { jstDate: '1900-01-01', attempts: 1, lastError: 'e' };
      // UTC 1899-12-31 15:00 = JST 1900-01-01 00:00
      expect(viewState(state, new Date(Date.UTC(1899, 11, 31, 15, 0, 0)))).toBe(state);
    });
  });
});
