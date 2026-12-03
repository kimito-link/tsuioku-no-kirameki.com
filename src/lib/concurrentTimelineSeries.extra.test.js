import { describe, it, expect } from 'vitest';
import { buildConcurrentTimelineSeries } from './concurrentTimelineSeries.js';

const EMPTY = {
  points: [],
  maxValue: 0,
  firstAt: null,
  lastAt: null,
  source: 'none',
};

describe('buildConcurrentTimelineSeries extra: invalid rows argument', () => {
  it('returns none for null', () => {
    expect(buildConcurrentTimelineSeries(null)).toEqual(EMPTY);
  });

  it('returns none for undefined and for no argument', () => {
    expect(buildConcurrentTimelineSeries(undefined)).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries()).toEqual(EMPTY);
  });

  it('returns none for non-array values', () => {
    expect(buildConcurrentTimelineSeries('')).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries('rows')).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries('６００００')).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries('🎉')).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries(0)).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries(60000)).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries(true)).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries(false)).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries({})).toEqual(EMPTY);
    expect(buildConcurrentTimelineSeries({ capturedAt: 60000, officialViewerCount: 5 })).toEqual(EMPTY);
  });

  it('returns none for an empty array', () => {
    expect(buildConcurrentTimelineSeries([])).toEqual(EMPTY);
  });

  it('returns none for an array with no usable rows', () => {
    expect(buildConcurrentTimelineSeries([null, undefined, {}, [], 'x', '', 0, 1, true, '😀'])).toEqual(EMPTY);
  });

  it('returns none for sparse array holes', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(buildConcurrentTimelineSeries([, ,])).toEqual(EMPTY);
  });
});

describe('buildConcurrentTimelineSeries extra: capturedAt validation', () => {
  it('discards rows whose capturedAt is not a finite number', () => {
    const rows = [
      { capturedAt: '60000', officialViewerCount: 1 },
      { capturedAt: 'x', officialViewerCount: 2 },
      { capturedAt: '', officialViewerCount: 3 },
      { capturedAt: '６００００', officialViewerCount: 4 },
      { capturedAt: null, officialViewerCount: 5 },
      { capturedAt: undefined, officialViewerCount: 6 },
      { capturedAt: NaN, officialViewerCount: 7 },
      { capturedAt: Infinity, officialViewerCount: 8 },
      { capturedAt: -Infinity, officialViewerCount: 9 },
      { capturedAt: true, officialViewerCount: 10 },
      { capturedAt: {}, officialViewerCount: 11 },
      { capturedAt: [], officialViewerCount: 12 },
      { officialViewerCount: 13 },
    ];
    expect(buildConcurrentTimelineSeries(rows)).toEqual(EMPTY);
  });

  it('keeps a single valid row among invalid capturedAt rows', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 'x', officialViewerCount: 9 },
      { capturedAt: 42000, officialViewerCount: 4 },
      { capturedAt: NaN, peakConcurrentEstimate: 8 },
    ]);
    expect(result).toEqual({
      points: [{ at: 42000, value: 4, minute: 0 }],
      maxValue: 4,
      firstAt: 42000,
      lastAt: 42000,
      source: 'official',
    });
  });

  it('accepts negative capturedAt values and sorts them ascending', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: -60000, officialViewerCount: 2 },
      { capturedAt: -120000, peakConcurrentEstimate: 1 },
    ]);
    expect(result).toEqual({
      points: [
        { at: -120000, value: 1, minute: 0 },
        { at: -60000, value: 2, minute: 1 },
      ],
      maxValue: 2,
      firstAt: -120000,
      lastAt: -60000,
      source: 'mixed',
    });
  });

  it('accepts capturedAt 0', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: 7 },
      { capturedAt: 60000, officialViewerCount: 8 },
    ]);
    expect(result.points).toEqual([
      { at: 0, value: 7, minute: 0 },
      { at: 60000, value: 8, minute: 1 },
    ]);
    expect(result.firstAt).toBe(0);
    expect(result.lastAt).toBe(60000);
  });

  it('accepts fractional capturedAt values', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 60000.5, officialViewerCount: 3 },
      { capturedAt: 0.5, officialViewerCount: 2 },
    ]);
    expect(result).toEqual({
      points: [
        { at: 0.5, value: 2, minute: 0 },
        { at: 60000.5, value: 3, minute: 1 },
      ],
      maxValue: 3,
      firstAt: 0.5,
      lastAt: 60000.5,
      source: 'official',
    });
  });

  it('accepts a very large capturedAt', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 60000000000, officialViewerCount: 6 },
      { capturedAt: 0, officialViewerCount: 5 },
    ]);
    expect(result).toEqual({
      points: [
        { at: 0, value: 5, minute: 0 },
        { at: 60000000000, value: 6, minute: 1000000 },
      ],
      maxValue: 6,
      firstAt: 0,
      lastAt: 60000000000,
      source: 'official',
    });
  });
});

describe('buildConcurrentTimelineSeries extra: value selection and source', () => {
  it('matches the documented mixed example', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 180000, officialViewerCount: 5 },
      { capturedAt: 60000, peakConcurrentEstimate: 3, officialViewerCount: -1 },
      { capturedAt: 'x', officialViewerCount: 9 },
      { capturedAt: 100000 },
      null,
    ]);
    expect(result).toEqual({
      points: [
        { at: 60000, value: 3, minute: 0 },
        { at: 180000, value: 5, minute: 2 },
      ],
      maxValue: 5,
      firstAt: 60000,
      lastAt: 180000,
      source: 'mixed',
    });
  });

  it('prefers officialViewerCount over peakConcurrentEstimate in the same row', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 1000, officialViewerCount: 10, peakConcurrentEstimate: 999 },
    ]);
    expect(result).toEqual({
      points: [{ at: 1000, value: 10, minute: 0 }],
      maxValue: 10,
      firstAt: 1000,
      lastAt: 1000,
      source: 'official',
    });
  });

  it('treats officialViewerCount 0 as valid and does not fall back', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 1000, officialViewerCount: 0, peakConcurrentEstimate: 999 },
    ]);
    expect(result).toEqual({
      points: [{ at: 1000, value: 0, minute: 0 }],
      maxValue: 0,
      firstAt: 1000,
      lastAt: 1000,
      source: 'official',
    });
  });

  it('treats peakConcurrentEstimate 0 as valid', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 1, peakConcurrentEstimate: 0 },
    ]);
    expect(result).toEqual({
      points: [{ at: 1, value: 0, minute: 0 }],
      maxValue: 0,
      firstAt: 1,
      lastAt: 1,
      source: 'estimated',
    });
  });

  it('falls back to estimated when official is negative, NaN, infinite, or a string', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: -1, peakConcurrentEstimate: 1 },
      { capturedAt: 60000, officialViewerCount: NaN, peakConcurrentEstimate: 2 },
      { capturedAt: 120000, officialViewerCount: Infinity, peakConcurrentEstimate: 3 },
      { capturedAt: 180000, officialViewerCount: -Infinity, peakConcurrentEstimate: 4 },
      { capturedAt: 240000, officialViewerCount: '5', peakConcurrentEstimate: 5 },
      { capturedAt: 300000, officialViewerCount: '', peakConcurrentEstimate: 6 },
      { capturedAt: 360000, officialViewerCount: '５', peakConcurrentEstimate: 7 },
      { capturedAt: 420000, officialViewerCount: null, peakConcurrentEstimate: 8 },
      { capturedAt: 480000, officialViewerCount: undefined, peakConcurrentEstimate: 9 },
      { capturedAt: 540000, officialViewerCount: true, peakConcurrentEstimate: 10 },
    ]);
    expect(result.source).toBe('estimated');
    expect(result.maxValue).toBe(10);
    expect(result.points.map((p) => p.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result.points.map((p) => p.minute)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('discards rows where both values are invalid', () => {
    const rows = [
      { capturedAt: 0, officialViewerCount: -1, peakConcurrentEstimate: -2 },
      { capturedAt: 60000, officialViewerCount: NaN, peakConcurrentEstimate: NaN },
      { capturedAt: 120000, officialViewerCount: Infinity, peakConcurrentEstimate: Infinity },
      { capturedAt: 180000, officialViewerCount: '1', peakConcurrentEstimate: '2' },
      { capturedAt: 240000, officialViewerCount: null, peakConcurrentEstimate: null },
      { capturedAt: 300000, officialViewerCount: '', peakConcurrentEstimate: '' },
      { capturedAt: 360000 },
      { capturedAt: 420000, officialViewerCount: {}, peakConcurrentEstimate: [] },
    ];
    expect(buildConcurrentTimelineSeries(rows)).toEqual(EMPTY);
  });

  it('returns official when every usable row is official', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 60000, officialViewerCount: 2, peakConcurrentEstimate: 100 },
      { capturedAt: 0, officialViewerCount: 1 },
    ]);
    expect(result.source).toBe('official');
    expect(result.points.map((p) => p.value)).toEqual([1, 2]);
  });

  it('returns estimated when every usable row is estimated', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 60000, peakConcurrentEstimate: 2 },
      { capturedAt: 0, peakConcurrentEstimate: 1 },
    ]);
    expect(result.source).toBe('estimated');
    expect(result.points.map((p) => p.value)).toEqual([1, 2]);
  });

  it('accepts fractional values and uses them for maxValue', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, peakConcurrentEstimate: 2.25 },
      { capturedAt: 60000, officialViewerCount: 3.5 },
    ]);
    expect(result).toEqual({
      points: [
        { at: 0, value: 2.25, minute: 0 },
        { at: 60000, value: 3.5, minute: 1 },
      ],
      maxValue: 3.5,
      firstAt: 0,
      lastAt: 60000,
      source: 'mixed',
    });
  });

  it('accepts very large finite values', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: 1000000000000 },
      { capturedAt: 60000, peakConcurrentEstimate: 9007199254740991 },
    ]);
    expect(result.maxValue).toBe(9007199254740991);
    expect(result.points).toEqual([
      { at: 0, value: 1000000000000, minute: 0 },
      { at: 60000, value: 9007199254740991, minute: 1 },
    ]);
    expect(result.source).toBe('mixed');
  });

  it('accepts Number.MAX_VALUE as a value', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: Number.MAX_VALUE },
    ]);
    expect(result.maxValue).toBe(Number.MAX_VALUE);
    expect(result.points).toEqual([{ at: 0, value: Number.MAX_VALUE, minute: 0 }]);
    expect(result.source).toBe('official');
  });

  it('ignores unrelated full-width and emoji fields on a row', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: 4, label: '全角テスト🎉', note: 'テスト用ダミー' },
      { capturedAt: 60000, peakConcurrentEstimate: 6, label: '😀😀😀' },
    ]);
    expect(result).toEqual({
      points: [
        { at: 0, value: 4, minute: 0 },
        { at: 60000, value: 6, minute: 1 },
      ],
      maxValue: 6,
      firstAt: 0,
      lastAt: 60000,
      source: 'mixed',
    });
  });
});

describe('buildConcurrentTimelineSeries extra: sorting, minutes and maxValue', () => {
  it('sorts points by capturedAt ascending regardless of input order', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 300000, officialViewerCount: 30 },
      { capturedAt: 60000, officialViewerCount: 10 },
      { capturedAt: 180000, officialViewerCount: 20 },
      { capturedAt: 120000, officialViewerCount: 15 },
    ]);
    expect(result.points.map((p) => p.at)).toEqual([60000, 120000, 180000, 300000]);
    expect(result.points.map((p) => p.value)).toEqual([10, 15, 20, 30]);
    expect(result.firstAt).toBe(60000);
    expect(result.lastAt).toBe(300000);
    expect(result.maxValue).toBe(30);
  });

  it('computes minute as floor of elapsed milliseconds divided by 60000', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 10000, officialViewerCount: 1 },
      { capturedAt: 69999, officialViewerCount: 2 },
      { capturedAt: 70000, officialViewerCount: 3 },
      { capturedAt: 129999, officialViewerCount: 4 },
      { capturedAt: 130000, officialViewerCount: 5 },
    ]);
    expect(result.points.map((p) => p.minute)).toEqual([0, 0, 1, 1, 2]);
  });

  it('computes minute 1440 for a 24 hour span', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 86400000, officialViewerCount: 2 },
      { capturedAt: 0, officialViewerCount: 1 },
    ]);
    expect(result.points).toEqual([
      { at: 0, value: 1, minute: 0 },
      { at: 86400000, value: 2, minute: 1440 },
    ]);
  });

  it('keeps duplicate timestamps with minute 0 and preserves their input order', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 5000, officialViewerCount: 3 },
      { capturedAt: 5000, officialViewerCount: 7 },
      { capturedAt: 5000, peakConcurrentEstimate: 5 },
    ]);
    expect(result).toEqual({
      points: [
        { at: 5000, value: 3, minute: 0 },
        { at: 5000, value: 7, minute: 0 },
        { at: 5000, value: 5, minute: 0 },
      ],
      maxValue: 7,
      firstAt: 5000,
      lastAt: 5000,
      source: 'mixed',
    });
  });

  it('maxValue is the largest point value, not the last value', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: 9 },
      { capturedAt: 60000, officialViewerCount: 100 },
      { capturedAt: 120000, officialViewerCount: 4 },
    ]);
    expect(result.maxValue).toBe(100);
    expect(result.points[2].value).toBe(4);
  });

  it('maxValue stays 0 when all values are 0', () => {
    const result = buildConcurrentTimelineSeries([
      { capturedAt: 0, officialViewerCount: 0 },
      { capturedAt: 60000, peakConcurrentEstimate: 0 },
    ]);
    expect(result.maxValue).toBe(0);
    expect(result.points).toHaveLength(2);
    expect(result.source).toBe('mixed');
  });
});

describe('buildConcurrentTimelineSeries extra: input is not mutated', () => {
  it('does not reorder the input rows array', () => {
    const rows = [
      { capturedAt: 180000, officialViewerCount: 5 },
      { capturedAt: 60000, peakConcurrentEstimate: 3 },
      { capturedAt: 120000, officialViewerCount: 4 },
    ];
    const before = rows.map((r) => ({ ...r }));
    const result = buildConcurrentTimelineSeries(rows);
    expect(rows).toEqual(before);
    expect(rows.map((r) => r.capturedAt)).toEqual([180000, 60000, 120000]);
    expect(result.points.map((p) => p.at)).toEqual([60000, 120000, 180000]);
  });

  it('does not mutate row objects', () => {
    const rowA = { capturedAt: 60000, officialViewerCount: 2 };
    const rowB = { capturedAt: 0, peakConcurrentEstimate: 1 };
    buildConcurrentTimelineSeries([rowA, rowB]);
    expect(rowA).toEqual({ capturedAt: 60000, officialViewerCount: 2 });
    expect(rowB).toEqual({ capturedAt: 0, peakConcurrentEstimate: 1 });
  });

  it('works with a frozen input array and frozen rows', () => {
    const rows = Object.freeze([
      Object.freeze({ capturedAt: 60000, officialViewerCount: 2 }),
      Object.freeze({ capturedAt: 0, officialViewerCount: 1 }),
    ]);
    const result = buildConcurrentTimelineSeries(rows);
    expect(result.points).toEqual([
      { at: 0, value: 1, minute: 0 },
      { at: 60000, value: 2, minute: 1 },
    ]);
  });

  it('returns fresh point objects on each call', () => {
    const rows = [{ capturedAt: 0, officialViewerCount: 1 }];
    const first = buildConcurrentTimelineSeries(rows);
    const second = buildConcurrentTimelineSeries(rows);
    expect(first).toEqual(second);
    expect(first.points).not.toBe(second.points);
    expect(first.points[0]).not.toBe(second.points[0]);
  });
});