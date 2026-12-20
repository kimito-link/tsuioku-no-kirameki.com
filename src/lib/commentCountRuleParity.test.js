/** @vitest-environment happy-dom */
// 公式コメント数・コメント数を、メディアキット・HTML レポート・マーケ分析・状態ページ・横の欄が同じ決まりで出すか。
//   決まり(resolveOfficialCommentCount.js):
//     公式コメント数 = 見えた中で一番大きい値 / 最後の行に値が無くても隠さない /
//       watch ページの番組統計の 0 は「まだ入っていない」/ 記録した公式の 0 は 0 件 / 何も無ければ未取得
//     コメント数 = 公式コメント数と手元の記録件数の大きい方
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMediaKitStats } from './mediaKitStats.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildOfficialNicoStatsStripDigest } from './officialNicoStatsStripDigest.js';
import {
  resolveBroadcastCommentCount,
  resolveBroadcastOfficialCommentCount,
  resolveSnapshotOfficialCommentCount
} from './resolveOfficialCommentCount.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ rel) => readFileSync(path.join(here, rel), 'utf8');

const MIN = 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const START = NOW - 3 * 60 * MIN;
const LIVE = 'lv345100002';

/** @param {number} minute @param {Record<string, unknown>} over */
function row(minute, over = {}) {
  return {
    liveId: LIVE,
    capturedAt: START + minute * MIN,
    commentStorageCount: 2,
    officialCommentCount: null,
    viewerCountFromDom: 1000,
    ...over
  };
}

const comments = [
  { liveId: LIVE, userId: '10001', text: 'こんばんは', capturedAt: START + MIN },
  { liveId: LIVE, userId: '10002', text: 'わこつ', capturedAt: START + 2 * MIN }
];

/**
 * 同じ配信の記録を、各画面の実際の部品に通す。
 * @param {Array<Record<string, any>>} rows
 * @param {{ watchPageCount?: number|null }} [o]
 */
function screens(rows, o = {}) {
  const finalRow = rows[rows.length - 1];
  const snapshot = { liveId: LIVE, viewerCountFromDom: finalRow.viewerCountFromDom, officialCommentCount: finalRow.officialCommentCount };
  const programStats = o.watchPageCount === undefined ? null : { commentCount: o.watchPageCount };
  const kit = buildMediaKitStats({ nowMs: NOW, windowsDays: [30], summaryRows: rows }).windows[0];
  const mkt = aggregateMarketingReport(comments, LIVE, {});
  // HTML レポート(htmlReportDocument.js の audienceGapForReport と同じ渡し方)
  const reportGap = analyzeAudienceEngagementGap(
    {
      liveId: LIVE,
      comments,
      samples: rows,
      snapshot,
      visitorCount: snapshot.viewerCountFromDom ?? null,
      watchPageCommentCount: programStats?.commentCount ?? null
    },
    { liveId: LIVE }
  );
  // マーケ分析(本物の入口)
  const marketingHtml = buildMarketingDashboardHtml(mkt, {
    commentsForAnalytics: comments,
    sessionSummaryRows: rows,
    ...(programStats ? { officialEventDomBundle: /** @type {any} */ ({ programStats }) } : {})
  });
  const summary = marketingHtml.match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
  const summaryComments = summary.match(/来場・公式コメント<\/td>[\s\S]*?<td data-label="値">[^/<]*\/\s*([^<]*)</)?.[1]?.trim() ?? null;
  const commentCard = marketingHtml.match(/mkt-audience-card__label">コメント数<\/span>\s*<strong class="mkt-audience-card__value">([^<]*)</)?.[1] ?? null;
  return {
    kitComments: kit.comments,
    reportOfficial: reportGap.officialCommentCountKnown ? reportGap.officialCommentCount : null,
    reportEffective: reportGap.effectiveCommentCount,
    marketingCard: commentCard,
    marketingSummary: summaryComments
  };
}

describe('公式コメント数・コメント数は、どの画面でも同じ決まりで出す', () => {
  it('最後の行に公式の値が無くても、それまでに見えた一番大きい値を出す(メディアキットも)', () => {
    const s = screens([
      row(0, { officialCommentCount: 120, commentStorageCount: 100 }),
      row(60, { officialCommentCount: 480, commentStorageCount: 300 }),
      row(120, { commentStorageCount: 350 })
    ]);
    expect(s.kitComments).toBe(480);
    expect(s.reportOfficial).toBe(480);
    expect(s.reportEffective).toBe(480);
    expect(s.marketingCard).toBe('480件');
    expect(s.marketingSummary).toBe('480件');
  });

  it('watch ページの値が記録した公式の値より小さく古いときも、見えた一番大きい値にそろえる', () => {
    const rows = [row(0, { officialCommentCount: 120 }), row(60, { officialCommentCount: 480 }), row(120, { officialCommentCount: 500 })];
    const s = screens(rows, { watchPageCount: 400 });
    expect(s.kitComments).toBe(500);
    expect(s.reportOfficial).toBe(500);
    expect(s.reportEffective).toBe(500);
    expect(s.marketingCard).toBe('500件');
    expect(s.marketingSummary).toBe('500件');
  });

  it('公式の値が古く、手元の記録件数の方が多ければ、コメント数は記録件数(メディアキット)', () => {
    const s = screens([row(0, { officialCommentCount: 100, commentStorageCount: 90 }), row(60, { commentStorageCount: 350 })]);
    expect(s.kitComments).toBe(350);
    expect(s.marketingSummary).toBe('100件'); // 公式コメント数の欄は公式の値だけ
  });

  it('記録した公式の値が 0 なら 0件(未取得にしない)。watch ページの 0 は「まだ入っていない」', () => {
    const zero = screens([row(0, { officialCommentCount: 0, commentStorageCount: 0 }), row(10, { officialCommentCount: 0, commentStorageCount: 0 })], { watchPageCount: 0 });
    expect(zero.kitComments).toBe(0);
    expect(zero.reportOfficial).toBe(0);
    expect(zero.marketingSummary).toBe('0件');

    const none = screens([row(0), row(10)], { watchPageCount: 0 });
    expect(none.reportOfficial).toBeNull();
    expect(none.marketingSummary).toBe('未取得');
    // 公式が取れていなくても、コメント数は手元の記録件数
    expect(none.kitComments).toBe(2);
    expect(none.reportEffective).toBe(2);
  });
});

describe('状態ページ・横の欄も同じ部品を通す', () => {
  it('横の欄の「本家コメ」: watch ページの値の 0 で記録した公式の値を消さない・大きい方を出す', () => {
    expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 1234 }, { commentCount: 0 })).toBe(1234);
    expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 1234 }, { commentCount: 1200 })).toBe(1234);
    expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 1234 }, { commentCount: 1300 })).toBe(1300);
    expect(resolveSnapshotOfficialCommentCount({}, { commentCount: 0 })).toBeNull();
    expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 0 }, null)).toBe(0);
    const chip = (/** @type {any} */ ps) =>
      buildOfficialNicoStatsStripDigest({ liveId: LIVE, officialCommentCount: resolveSnapshotOfficialCommentCount({ officialCommentCount: 1234 }, ps) })?.comments.text;
    expect(chip({ commentCount: 0 })).toBe('1,234');
  });

  it('横の欄は watch ページの値で公式コメント数を上書きせず、正本の部品で決める', () => {
    const src = read('../extension/popup-entry.js');
    expect(src).toContain('officialCommentCount: resolveSnapshotOfficialCommentCount(snapshot, ps)');
    expect(src).not.toMatch(/\{ officialCommentCount: ps\.commentCount \}/);
  });

  it('状態ページは panel_summary と視聴スナップショットの公式コメント数の大きい方(片方だけを先に採らない)', () => {
    const src = read('../extension/status-entry.js');
    expect(src).not.toMatch(/numOrNull\(s\?\.officialCount\) \?\? numOrNull\(snap\?\.officialCommentCount\)/);
    expect((src.match(/resolveBroadcastOfficialCommentCount\(\{ recordedCounts: \[s\?\.officialCount, snap\?\.officialCommentCount\] \}\)/g) || []).length).toBe(2);
  });

  it('部品そのもの', () => {
    expect(resolveBroadcastOfficialCommentCount({ watchPageCounts: [0], recordedCounts: [null] })).toBeNull();
    expect(resolveBroadcastOfficialCommentCount({ watchPageCounts: [0], recordedCounts: [0] })).toBe(0);
    expect(resolveBroadcastCommentCount({ officialCount: null, recordedCount: null })).toBeNull();
    expect(resolveBroadcastCommentCount({ officialCount: 10, recordedCount: null })).toBe(10);
    expect(resolveBroadcastCommentCount({ officialCount: null, recordedCount: 7 })).toBe(7);
    expect(resolveBroadcastCommentCount({ officialCount: 10, recordedCount: 70 })).toBe(70);
  });
});
