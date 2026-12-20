import { describe, it, expect } from 'vitest';
import {
  resolveOfficialPoints,
  resolveSnapshotOfficialPoints,
  watchProgramPointsSnapshotFields
} from './resolveOfficialPoints.js';
import { buildOfficialNicoStatsStripDigest } from './officialNicoStatsStripDigest.js';
import { buildStatCardsMirrorSnapshot } from './statCardsMirror.js';
import { buildNicoTimeshiftModel, nicoTimeshiftMirrorFields, nicoTimeshiftSnapshotFields } from './niconico/nicoTimeshift.js';
import { analyzeGiftMomentum } from './giftMomentumAnalytics.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

// 同じ1つの配信の記録: watch(番組統計メニュー)の広告 1,200・ギフト 7,400、NDGR の広告 1,150・ギフト 7,300。
//   公式番組で終了済み(タイムシフトの欄が出る)。
const LV = 'lv123';
const props = { program: { nicoliveProgramId: LV, status: 'ENDED', endTime: 1700000100, statistics: { watchCount: 820, commentCount: 40 } } };
/** content が書く視聴スナップショット(watch の値を相乗りさせる)。 @param {any} ps @param {any} ndgr */
const contentSnapshot = (ps, ndgr) => ({
  liveId: LV,
  ...nicoTimeshiftSnapshotFields(props, `https://live.nicovideo.jp/watch/${LV}`),
  officialAdPointsNdgr: ndgr.ad,
  officialGiftPointsNdgr: ndgr.gift,
  ...watchProgramPointsSnapshotFields(ps)
});
const comments = [
  { id: 'a1', liveId: LV, commentNo: '1', text: 'わこつ', userId: '88210441', nickname: 'a', capturedAt: Date.now() - 60_000, vpos: 0, is184: false, selfPosted: false }
];

/**
 * 各画面の本物の関数に同じ記録を通して、広告pt・ギフトpt を読む。
 * @param {any} ps  watch の番組統計(popup が読む event DOM bundle の programStats)
 * @param {{ ad: number|null, gift: number|null }} ndgr
 */
function readAllSurfaces(ps, ndgr) {
  const snap = contentSnapshot(ps, ndgr);
  // 横の欄(ポップアップ): 広告ランキング・ギフトのレーン・帯の正本
  const sidePanel = resolveSnapshotOfficialPoints(snap, ps);
  // 横の欄の帯(popup の augmented と同じく watch の値を相乗りさせて digest)
  const band = buildOfficialNicoStatsStripDigest({ ...snap, ...watchProgramPointsSnapshotFields(ps) });
  // 状態ページ・会場の数字の帯(popup が書く数字カード鏡)
  const mirror = buildStatCardsMirrorSnapshot({ liveId: LV, snapshotForOfficial: snap });
  // 状態ページの配信ごとの行(保存した視聴スナップショット+panel summary)
  const statusRow = resolveSnapshotOfficialPoints(snap, {});
  // タイムシフトの欄(横の欄)と、鏡を通した会場のタイムシフトの欄
  const ts = buildNicoTimeshiftModel({ snapshot: snap, liveId: LV, rows: [], readState: 'storage_ok' });
  const tsVenue = buildNicoTimeshiftModel({ snapshot: { liveId: LV, ...nicoTimeshiftMirrorFields(snap, LV).nicoTimeshiftSnapshot }, liveId: LV, rows: [], readState: 'storage_ok' });
  // マーケ「公式ギフト累計」(ギフトの勢い)と「公式番組統計」「広告pt」(総合サマリ)
  const momentum = analyzeGiftMomentum({ programStats: ps, officialPointsSnapshot: snap });
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(/** @type {any} */ (comments), LV), {
    commentsForAnalytics: /** @type {any} */ (comments),
    officialEventDomBundle: /** @type {any} */ (ps ? { programStats: ps } : {}),
    officialPointsSnapshot: snap
  });
  const summary = html.match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
  return { sidePanel, band, mirror, statusRow, ts, tsVenue, momentum, summary };
}

/** @param {number|null} n */
const ja = (n) => (n == null ? null : n.toLocaleString('ja-JP'));

describe('公式の広告pt・ギフトpt は全画面で横の欄と同じ値(resolveOfficialPoints の1つの決まり)', () => {
  it('watch と NDGR が両方あるとき: どこも watch の値(ギフト 7,400・広告 1,200)', () => {
    const s = readAllSurfaces({ watchCount: 820, adPoints: 1200, giftPoints: 7400 }, { ad: 1150, gift: 7300 });
    expect(s.sidePanel).toEqual({ adPoints: 1200, giftPoints: 7400 });
    expect(s.band?.adPts.text).toBe('1,200');
    expect(s.band?.giftPts.text).toBe('7,400');
    expect(s.mirror.official?.adPts.text).toBe('1,200');
    expect(s.mirror.official?.giftPts.text).toBe('7,400');
    expect(s.statusRow).toEqual(s.sidePanel);
    expect(s.ts?.official.gifts).toBe(7400); // 直す前は NDGR だけで 7,300
    expect(s.ts?.official.ads).toBe(1200);
    expect(s.tsVenue?.official.gifts).toBe(7400);
    expect(s.tsVenue?.official.ads).toBe(1200);
    expect(s.momentum.totals.officialGiftPoints).toBe(7400);
    expect(s.summary).toContain('ギフト 7,400pt');
    expect(s.summary).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">1,200pt/);
  });

  it('watch の値が無い(番組統計メニューが読めていない)とき: どこも NDGR の値(7,300・1,150)', () => {
    const s = readAllSurfaces(null, { ad: 1150, gift: 7300 });
    expect(s.sidePanel).toEqual({ adPoints: 1150, giftPoints: 7300 });
    expect(s.band?.giftPts.text).toBe(ja(s.sidePanel.giftPoints));
    expect(s.mirror.official?.giftPts.text).toBe('7,300');
    expect(s.statusRow).toEqual(s.sidePanel);
    expect(s.ts?.official.gifts).toBe(7300);
    expect(s.tsVenue?.official.gifts).toBe(7300);
    expect(s.momentum.totals.officialGiftPoints).toBe(7300); // 直す前は watch だけで 0(未取得)
    expect(s.summary).toContain('ギフト 7,300pt'); // 直す前は「ギフト 未取得」
    expect(s.summary).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">1,150pt/);
  });

  it('watch の値が 0 のとき: まだ入っていない扱いで、どこも NDGR の値(ギフト 250・広告 100)', () => {
    const s = readAllSurfaces({ adPoints: 0, giftPoints: 0 }, { ad: 100, gift: 250 });
    expect(resolveOfficialPoints({ domValue: 0, ndgrValue: 100 })).toBe(100); // 直す前は 0(状態ページ・広告ランキング)
    expect(s.sidePanel).toEqual({ adPoints: 100, giftPoints: 250 });
    expect(s.band?.adPts.text).toBe('100');
    expect(s.band?.giftPts.text).toBe('250');
    expect(s.mirror.official?.adPts.text).toBe('100');
    expect(s.statusRow).toEqual(s.sidePanel);
    expect(s.ts?.official.ads).toBe(100);
    expect(s.ts?.official.gifts).toBe(250);
    expect(s.momentum.totals.officialGiftPoints).toBe(250);
    expect(s.summary).toContain('ギフト 250pt');
    expect(s.summary).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">100pt/);
  });

  it('watch の値が 0 で NDGR も無いとき: どこも 0 と言わず未取得', () => {
    const s = readAllSurfaces({ adPoints: 0, giftPoints: 0 }, { ad: null, gift: null });
    expect(s.sidePanel).toEqual({ adPoints: null, giftPoints: null });
    expect(s.band?.adPts.isPlaceholder).toBe(true);
    expect(s.band?.giftPts.isPlaceholder).toBe(true);
    expect(s.mirror.official?.giftPts.isPlaceholder).toBe(true);
    expect(s.statusRow).toEqual(s.sidePanel);
    expect(s.ts?.official.gifts).toBeNull();
    expect(s.ts?.official.ads).toBeNull();
    expect(s.momentum.totals.officialGiftPoints).toBe(0);
    expect(s.summary).toContain('ギフト 未取得');
    expect(s.summary).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">未取得/);
  });
});
