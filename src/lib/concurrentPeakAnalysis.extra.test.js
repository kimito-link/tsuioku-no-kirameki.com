import { describe, it, expect } from 'vitest';
import { analyzeConcurrentPeak } from './concurrentPeakAnalysis.js';

const EMPTY = {
  peakValue: 0,
  peakMinute: null,
  startValue: 0,
  endValue: 0,
  endRetentionRatio: null,
  halfDecayMinute: null
};

function seriesOf(values, minutes) {
  return {
    points: values.map((value, i) => ({
      value,
      minute: minutes ? minutes[i] : i
    }))
  };
}

describe('analyzeConcurrentPeak - invalid / empty series', () => {
  it('returns EMPTY for null', () => {
    expect(analyzeConcurrentPeak(null)).toEqual(EMPTY);
  });

  it('returns EMPTY for undefined', () => {
    expect(analyzeConcurrentPeak(undefined)).toEqual(EMPTY);
  });

  it('returns EMPTY when called with no argument', () => {
    expect(analyzeConcurrentPeak()).toEqual(EMPTY);
  });

  it('returns EMPTY for an empty string', () => {
    expect(analyzeConcurrentPeak('')).toEqual(EMPTY);
  });

  it('returns EMPTY for a string, including full-width and emoji strings', () => {
    expect(analyzeConcurrentPeak('テスト文字列')).toEqual(EMPTY);
    expect(analyzeConcurrentPeak('１２３４５')).toEqual(EMPTY);
    expect(analyzeConcurrentPeak('🔥📈✨')).toEqual(EMPTY);
    expect(analyzeConcurrentPeak('   ')).toEqual(EMPTY);
  });

  it('returns EMPTY for numbers and booleans', () => {
    expect(analyzeConcurrentPeak(0)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(42)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(-1)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(Number.NaN)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(Number.POSITIVE_INFINITY)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(true)).toEqual(EMPTY);
    expect(analyzeConcurrentPeak(false)).toEqual(EMPTY);
  });

  it('returns EMPTY for an empty object and an array without points', () => {
    expect(analyzeConcurrentPeak({})).toEqual(EMPTY);
    expect(analyzeConcurrentPeak([])).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: undefined })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: null })).toEqual(EMPTY);
  });

  it('returns EMPTY when points is not an array', () => {
    expect(analyzeConcurrentPeak({ points: '' })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: 'テスト' })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: '🔥' })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: 123 })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: 0 })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: {} })).toEqual(EMPTY);
    expect(analyzeConcurrentPeak({ points: true })).toEqual(EMPTY);
  });

  it('returns EMPTY when points is an empty array', () => {
    expect(analyzeConcurrentPeak({ points: [] })).toEqual(EMPTY);
  });

  it('returns a new object reference on every EMPTY result', () => {
    const a = analyzeConcurrentPeak(null);
    const b = analyzeConcurrentPeak(null);
    const c = analyzeConcurrentPeak({ points: [] });
    const d = analyzeConcurrentPeak('🔥');

    expect(a).toEqual(EMPTY);
    expect(b).toEqual(EMPTY);
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
    expect(c).not.toBe(d);
  });

  it('mutating a returned EMPTY result does not affect the next result', () => {
    const a = analyzeConcurrentPeak(null);
    a.peakValue = 999999;
    a.peakMinute = 999999;

    expect(analyzeConcurrentPeak(null)).toEqual(EMPTY);
  });
});

describe('analyzeConcurrentPeak - basic peak calculation', () => {
  it('matches the documented example: peak is the first maximum, exactly half does not count as decay', () => {
    const result = analyzeConcurrentPeak(seriesOf([10, 40, 40, 20, 19, 30]));

    expect(result).toEqual({
      peakValue: 40,
      peakMinute: 1,
      startValue: 10,
      endValue: 30,
      endRetentionRatio: 0.75,
      halfDecayMinute: 4
    });
  });

  it('keeps the first peak when the same maximum appears later', () => {
    const result = analyzeConcurrentPeak(seriesOf([5, 100, 30, 100, 10]));

    expect(result.peakValue).toBe(100);
    expect(result.peakMinute).toBe(1);
  });

  it('uses the first point as peak when all values are equal and non-zero', () => {
    const result = analyzeConcurrentPeak(seriesOf([7, 7, 7], [10, 20, 30]));

    expect(result).toEqual({
      peakValue: 7,
      peakMinute: 10,
      startValue: 7,
      endValue: 7,
      endRetentionRatio: 1,
      halfDecayMinute: null
    });
  });

  it('handles a single point: start and end are that point', () => {
    const result = analyzeConcurrentPeak(seriesOf([42], [15]));

    expect(result).toEqual({
      peakValue: 42,
      peakMinute: 15,
      startValue: 42,
      endValue: 42,
      endRetentionRatio: 1,
      halfDecayMinute: null
    });
  });

  it('handles a single zero point', () => {
    const result = analyzeConcurrentPeak(seriesOf([0], [3]));

    expect(result).toEqual({
      peakValue: 0,
      peakMinute: 3,
      startValue: 0,
      endValue: 0,
      endRetentionRatio: null,
      halfDecayMinute: null
    });
  });

  it('handles two points in increasing order with peak at the end', () => {
    const result = analyzeConcurrentPeak(seriesOf([3, 9]));

    expect(result).toEqual({
      peakValue: 9,
      peakMinute: 1,
      startValue: 3,
      endValue: 9,
      endRetentionRatio: 1,
      halfDecayMinute: null
    });
  });

  it('handles two points in decreasing order with peak at the start', () => {
    const result = analyzeConcurrentPeak(seriesOf([9, 3]));

    expect(result).toEqual({
      peakValue: 9,
      peakMinute: 0,
      startValue: 9,
      endValue: 3,
      endRetentionRatio: 0.333,
      halfDecayMinute: 1
    });
  });

  it('uses the actual minute values, not the array index', () => {
    const result = analyzeConcurrentPeak(
      seriesOf([1, 50, 10], [0, 45, 90])
    );

    expect(result.peakMinute).toBe(45);
    expect(result.halfDecayMinute).toBe(90);
  });

  it('ignores unrelated extra fields, including full-width and emoji labels', () => {
    const result = analyzeConcurrentPeak({
      label: 'テスト用ラベル🔥',
      note: '全角テスト１２３',
      points: [
        { value: 10, minute: 0, label: '開始✨' },
        { value: 20, minute: 5, label: 'ピーク📈' },
        { value: 5, minute: 10, label: '終了' }
      ]
    });

    expect(result).toEqual({
      peakValue: 20,
      peakMinute: 5,
      startValue: 10,
      endValue: 5,
      endRetentionRatio: 0.25,
      halfDecayMinute: 10
    });
  });
});

describe('analyzeConcurrentPeak - all zero / non-positive values', () => {
  it('returns the first minute as peakMinute when all values are 0, with null ratio and null halfDecay', () => {
    const result = analyzeConcurrentPeak(seriesOf([0, 0, 0, 0], [2, 4, 6, 8]));

    expect(result).toEqual({
      peakValue: 0,
      peakMinute: 2,
      startValue: 0,
      endValue: 0,
      endRetentionRatio: null,
      halfDecayMinute: null
    });
  });

  it('returns null ratio and null halfDecay when the peak is negative', () => {
    const result = analyzeConcurrentPeak(seriesOf([-10, -3, -8]));

    expect(result).toEqual({
      peakValue: -3,
      peakMinute: 1,
      startValue: -10,
      endValue: -8,
      endRetentionRatio: null,
      halfDecayMinute: null
    });
  });

  it('returns null ratio and null halfDecay when values go from negative to 0', () => {
    const result = analyzeConcurrentPeak(seriesOf([-5, -1, 0]));

    expect(result).toEqual({
      peakValue: 0,
      peakMinute: 2,
      startValue: -5,
      endValue: 0,
      endRetentionRatio: null,
      halfDecayMinute: null
    });
  });
});

describe('analyzeConcurrentPeak - endRetentionRatio rounding', () => {
  it('rounds 1 / 3 to 0.333', () => {
    expect(analyzeConcurrentPeak(seriesOf([3, 1])).endRetentionRatio).toBe(0.333);
  });

  it('rounds 2 / 3 to 0.667', () => {
    expect(analyzeConcurrentPeak(seriesOf([3, 2])).endRetentionRatio).toBe(0.667);
  });

  it('rounds 1 / 6 to 0.167', () => {
    expect(analyzeConcurrentPeak(seriesOf([6, 1])).endRetentionRatio).toBe(0.167);
  });

  it('rounds 1 / 8 to 0.125', () => {
    expect(analyzeConcurrentPeak(seriesOf([8, 1])).endRetentionRatio).toBe(0.125);
  });

  it('returns 0 when the end value is 0 and the peak is positive', () => {
    expect(analyzeConcurrentPeak(seriesOf([10, 0])).endRetentionRatio).toBe(0);
  });

  it('returns a ratio greater than 1 is impossible when end is the peak, and returns 1 in that case', () => {
    expect(analyzeConcurrentPeak(seriesOf([1, 2, 100])).endRetentionRatio).toBe(1);
  });

  it('handles fractional values', () => {
    const result = analyzeConcurrentPeak(seriesOf([0.5, 2.5, 1.25]));

    expect(result.peakValue).toBe(2.5);
    expect(result.endRetentionRatio).toBe(0.5);
    // 1.25 is exactly half of 2.5, so it is not a half-decay.
    expect(result.halfDecayMinute).toBeNull();
  });
});

describe('analyzeConcurrentPeak - halfDecayMinute', () => {
  it('returns null when no point after the peak falls below half', () => {
    const result = analyzeConcurrentPeak(seriesOf([10, 40, 20, 21, 40]));

    expect(result.halfDecayMinute).toBeNull();
  });

  it('does not count a value exactly equal to half of the peak', () => {
    const result = analyzeConcurrentPeak(seriesOf([100, 50, 50]));

    expect(result.halfDecayMinute).toBeNull();
  });

  it('counts the first value strictly below half, even after an exactly-half value', () => {
    const result = analyzeConcurrentPeak(seriesOf([100, 50, 49, 1], [0, 10, 20, 30]));

    expect(result.halfDecayMinute).toBe(20);
  });

  it('ignores below-half values that occur before the peak', () => {
    const result = analyzeConcurrentPeak(seriesOf([1, 100, 60, 70]));

    expect(result.peakMinute).toBe(1);
    expect(result.halfDecayMinute).toBeNull();
  });

  it('returns null when the peak is the last point', () => {
    const result = analyzeConcurrentPeak(seriesOf([1, 2, 3, 999]));

    expect(result.peakMinute).toBe(3);
    expect(result.halfDecayMinute).toBeNull();
  });

  it('finds half decay with an odd peak value (threshold is peak / 2)', () => {
    // peak 5, threshold 2.5: 3 is not below, 2 is below.
    const result = analyzeConcurrentPeak(seriesOf([5, 3, 2], [0, 7, 14]));

    expect(result.halfDecayMinute).toBe(14);
  });

  it('finds half decay immediately after the peak', () => {
    const result = analyzeConcurrentPeak(seriesOf([80, 39]));

    expect(result.halfDecayMinute).toBe(1);
  });
});

describe('analyzeConcurrentPeak - large values and large inputs', () => {
  it('handles very large values', () => {
    const result = analyzeConcurrentPeak(
      seriesOf([1_000_000_000, 4_000_000_000, 1_000_000_000])
    );

    expect(result).toEqual({
      peakValue: 4_000_000_000,
      peakMinute: 1,
      startValue: 1_000_000_000,
      endValue: 1_000_000_000,
      endRetentionRatio: 0.25,
      halfDecayMinute: 2
    });
  });

  it('handles Number.MAX_SAFE_INTEGER as a peak value', () => {
    const peak = Number.MAX_SAFE_INTEGER;
    const result = analyzeConcurrentPeak(seriesOf([1, peak, 0]));

    expect(result.peakValue).toBe(peak);
    expect(result.endRetentionRatio).toBe(0);
    expect(result.halfDecayMinute).toBe(2);
  });

  it('handles 1e308 scale values', () => {
    const result = analyzeConcurrentPeak(seriesOf([1e308, 5e307]));

    expect(result.peakValue).toBe(1e308);
    expect(result.endRetentionRatio).toBe(0.5);
    // 5e307 is exactly half of 1e308, so it is not a half-decay.
    expect(result.halfDecayMinute).toBeNull();
  });

  it('handles a large number of points', () => {
    const points = Array.from({ length: 10000 }, (_, i) => ({
      value: i === 5000 ? 12345 : 10,
      minute: i
    }));
    const result = analyzeConcurrentPeak({ points });

    expect(result.peakValue).toBe(12345);
    expect(result.peakMinute).toBe(5000);
    expect(result.startValue).toBe(10);
    expect(result.endValue).toBe(10);
    expect(result.endRetentionRatio).toBe(0.001);
    expect(result.halfDecayMinute).toBe(5001);
  });

  it('handles large minute values', () => {
    const result = analyzeConcurrentPeak(
      seriesOf([10, 20, 1], [0, 1000000, 2000000])
    );

    expect(result.peakMinute).toBe(1000000);
    expect(result.halfDecayMinute).toBe(2000000);
  });
});

describe('analyzeConcurrentPeak - input is not mutated', () => {
  it('does not mutate the input points array or its elements', () => {
    const points = [
      { value: 10, minute: 0 },
      { value: 40, minute: 1 },
      { value: 40, minute: 2 },
      { value: 19, minute: 3 }
    ];
    const snapshot = points.map((p) => ({ ...p }));
    const series = { points };

    analyzeConcurrentPeak(series);

    expect(points).toEqual(snapshot);
    expect(series.points).toBe(points);
    expect(points).toHaveLength(4);
  });

  it('works with a frozen points array and frozen point objects', () => {
    const points = Object.freeze([
      Object.freeze({ value: 10, minute: 0 }),
      Object.freeze({ value: 30, minute: 1 }),
      Object.freeze({ value: 10, minute: 2 })
    ]);

    expect(() => analyzeConcurrentPeak({ points })).not.toThrow();
    expect(analyzeConcurrentPeak({ points })).toEqual({
      peakValue: 30,
      peakMinute: 1,
      startValue: 10,
      endValue: 10,
      endRetentionRatio: 0.333,
      halfDecayMinute: 2
    });
  });

  it('returns a different result object on each successful call', () => {
    const series = seriesOf([1, 2, 1]);
    const a = analyzeConcurrentPeak(series);
    const b = analyzeConcurrentPeak(series);

    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});