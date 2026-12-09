import { describe, expect, it } from 'vitest';
import { FEEL_BUDGET, judge, median, medianOfRuns, percentile, pressSamples, wrongTiles } from './measure-feel.mjs';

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
    expect(judge('videoSurfaceMiss', 0)).toBe('good');
    expect(judge('videoSurfaceMiss', 1)).toBe('bad');
    expect(judge('marketingRepaints', null)).toBe('na');
  });

  it('1回も開閉できなかった押下は標本なし(良い数で埋めない)。開閉できたのに載らなかった分だけ 16ms', () => {
    expect(pressSamples([], 0)).toEqual([]);
    expect(judge('pressToPaintMs', percentile(pressSamples([], 0), 75))).toBe('na');
    expect(pressSamples([72], 3)).toEqual([72, 16, 16]);
    expect(pressSamples([72, 80], 1)).toEqual([72, 80]);
  });

  it('測れなかった回が1つでもあれば、中央値も未測定', () => {
    expect(medianOfRuns([72, null, 80])).toBe(null);
    expect(medianOfRuns([72, 64, 80])).toBe(72);
  });

  it('行を流したのに顔が無い人は「違う人」に数える', () => {
    const now = 100_000;
    const posted = new Map([['a', [now - 1_000]], ['b', [now - 1_000]], ['c', [now - 90_000]]]);
    const tiles = [{ uid: 'a', pulse: '+1件', hot: true }, { uid: 'c', pulse: '', hot: false }];
    expect(wrongTiles(tiles, posted, now, 60_000).map((t) => t.uid)).toEqual(['b']);
    expect(wrongTiles([{ uid: 'a', pulse: '', hot: false }], new Map([['a', [now - 1_000]]]), now, 60_000)).toHaveLength(1);
  });
});
