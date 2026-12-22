import { describe, expect, it } from 'vitest';
import { recordedVisitorCountOf, resolveMaxSeenCumulativeCount } from './resolveVisitorCount.js';

describe('resolveMaxSeenCumulativeCount', () => {
  it('番組統計の 0 は未取得、記録した 0 は 0 人、一番大きい有限値を残す', () => {
    expect(resolveMaxSeenCumulativeCount(null)).toBeNull();
    expect(resolveMaxSeenCumulativeCount(undefined)).toBeNull();
    expect(resolveMaxSeenCumulativeCount({})).toBeNull();
    expect(resolveMaxSeenCumulativeCount({ watchPageCounts: 'syn', recordedCounts: 'syn' })).toBeNull();
    expect(resolveMaxSeenCumulativeCount({
      watchPageCounts: [0, -1, '3', NaN, 4, Infinity],
      recordedCounts: [0, -2, 2, '9']
    })).toBe(4);
    expect(resolveMaxSeenCumulativeCount({ recordedCounts: [0] })).toBe(0);
    expect(resolveMaxSeenCumulativeCount({ watchPageCounts: [0], recordedCounts: [0] })).toBe(0);
    expect(resolveMaxSeenCumulativeCount({ watchPageCounts: [8], recordedCounts: [3] })).toBe(8);
    expect(resolveMaxSeenCumulativeCount({ watchPageCounts: [1.5], recordedCounts: [1.25] })).toBe(1.5);
  });
});

describe('recordedVisitorCountOf', () => {
  it('古い名前も含め、最初に見つかった有限の数を返す', () => {
    expect(recordedVisitorCountOf(null)).toBeNull();
    expect(recordedVisitorCountOf('syn')).toBeNull();
    expect(recordedVisitorCountOf([])).toBeNull();
    expect(recordedVisitorCountOf({ viewerCountFromDom: 4, totalVisitors: 9 })).toBe(4);
    expect(recordedVisitorCountOf({ totalVisitors: 9, watchCount: 1 })).toBe(9);
    expect(recordedVisitorCountOf({ watchCount: 0, visitorCount: 5 })).toBe(0);
    expect(recordedVisitorCountOf({ visitorCount: 5 })).toBe(5);
    expect(recordedVisitorCountOf({ visitorCount: -1 })).toBe(-1);
    expect(recordedVisitorCountOf({
      viewerCountFromDom: '4',
      totalVisitors: NaN,
      watchCount: Infinity,
      visitorCount: 3
    })).toBe(3);
    expect(recordedVisitorCountOf({})).toBeNull();
  });
});
