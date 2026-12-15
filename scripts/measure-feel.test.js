import { describe, expect, it } from 'vitest';
import { FEEL_BUDGET, judge, median, medianOfRuns, newToBadgeSplit, percentile, slowStages, pressSamples, wrongTiles } from './measure-feel.mjs';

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

  it('新着が札に出るまでの内訳: 区間ごとの p75 を出し、測れなかった区間は数えない', () => {
    const parts = newToBadgeSplit([
      { sent: 0, bcAt: 90, savedAt: 100, storeAt: 120, seenAt: 1200 },
      { sent: 0, bcAt: 80, savedAt: 200, storeAt: 210, seenAt: 1300 },
      { sent: 0, savedAt: 150, storeAt: null, seenAt: 1250 },
      { sent: 0, savedAt: 120, storeAt: 110, seenAt: null },
    ]);
    expect(parts.toBroadcastMs).toBe(90);
    expect(parts.toSavedMs).toBe(150);
    // 知らせが返事より先に届いた回は 0 と数える
    expect(parts.savedToStoreMs).toBe(20);
    expect(parts.storeToBadgeMs).toBe(1090);
  });

  it('新着が札に出るまでの内訳: 最初の知らせから描き直し開始までと、描き直し開始から札までを分ける', () => {
    const parts = newToBadgeSplit([
      { sent: 0, bcAt: 30, savedAt: 40, storeAt: 45, refreshAt: 630, seenAt: 1100 },
      { sent: 0, bcAt: null, savedAt: 40, storeAt: 50, refreshAt: 450, seenAt: 900 },
      { sent: 0, bcAt: 20, savedAt: 40, storeAt: 45, refreshAt: null, seenAt: 1000 },
    ]);
    expect(parts.noticeToRefreshMs).toBe(600);
    expect(parts.refreshToBadgeMs).toBe(470);
  });

  it('重かった段の上位3つを段ごとの p75 で並べる(段の記録が無ければ空)', () => {
    expect(slowStages([
      { stages: { read: 200, paint: 300, merge: 50, start: 5 } },
      { stages: { read: 220, paint: 280, merge: 60 } },
      { stages: null },
    ])).toBe('paint 300ms・read 220ms・merge 60ms');
    expect(slowStages(undefined)).toBe('');
  });

  it('新着が札に出るまでの内訳: 何も測れなければ未測定(null)', () => {
    expect(newToBadgeSplit([])).toEqual({ toBroadcastMs: null, toSavedMs: null, savedToStoreMs: null, storeToBadgeMs: null, noticeToRefreshMs: null, refreshToBadgeMs: null });
  });
});
