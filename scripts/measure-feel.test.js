import { describe, expect, it } from 'vitest';
import { FEEL_BUDGET, judge, median, percentile } from './measure-feel.mjs';

describe('measure-feel(体感の数の線と集計)', () => {
  it('p75 は並べて上から4分の1の値、中央値は真ん中', () => {
    expect(percentile([1428, 1284, 1348, 1205, 1506, 1185, 1387, 1116], 75)).toBe(1387);
    expect(median([1387, 900, 2000])).toBe(1387);
    expect(percentile([], 75)).toBe(null);
  });

  it('良の線以下は良、悪の線を超えたら悪、その間は注意、測れなければ未測定', () => {
    expect(judge('newToBadgeMs', 1_000)).toBe('good');
    expect(judge('newToBadgeMs', 1_387)).toBe('warn');
    expect(judge('newToBadgeMs', 3_001)).toBe('bad');
    expect(judge('pressToPaintMs', null)).toBe('na');
  });

  it('意味のない変化と正解違いは、1つでもあれば悪(注意の幅を持たない)', () => {
    expect(judge('idleChangesPerMin', 0)).toBe('good');
    expect(judge('idleChangesPerMin', 1)).toBe('bad');
    expect(judge('wrongPeople', 1)).toBe('bad');
    expect(FEEL_BUDGET.wrongPeople.good).toBe(0);
  });
});
