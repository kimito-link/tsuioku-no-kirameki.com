/** @vitest-environment happy-dom */
// 来場(累計来場者数)を、メディアキット・状態ページ・横の欄・HTML レポート・マーケ分析が同じ決まりで出すか。
//   決まり(resolveBroadcastVisitorCount): 累計は減らない=見えた中で一番大きい値 / 最後の行に値が無くても隠さない /
//   watch ページの番組統計の 0 は「まだ入っていない」/ 記録した公式の 0 は 0 人 / 何も無ければ未取得。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMediaKitStats } from './mediaKitStats.js';
import { resolveSnapshotVisitorCount, resolveVisitorCount } from './resolveVisitorCount.js';
import { mergeProgramStatsWatchIntoWatchMetaSnapshot } from './mergeProgramStatsWatchIntoWatchMetaSnapshot.js';
import { buildOfficialNicoStatsStripDigest } from './officialNicoStatsStripDigest.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildAudienceParticipationLeadSectionHtml, buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildWatchMetaCardAudienceViewModel } from './buildWatchMetaCardAudienceViewModel.js';

const MIN = 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const START = NOW - 3 * 60 * MIN;
const LIVE = 'lv345100001';

/** @param {number} minute @param {Record<string, unknown>} over */
function row(minute, over = {}) {
  return {
    liveId: LIVE,
    capturedAt: START + minute * MIN,
    commentStorageCount: 3,
    officialCommentCount: null,
    viewerCountFromDom: null,
    ...over
  };
}

const comments = [
  { liveId: LIVE, userId: '10001', text: 'こんばんは', capturedAt: START + MIN },
  { liveId: LIVE, userId: '10002', text: 'わこつ', capturedAt: START + 2 * MIN }
];

/** HTML レポート・マーケの「来場者数」カードの値 @param {string} html */
function visitorsCardValue(html) {
  const m = html.match(/mkt-participation-lead-card--visitors">[\s\S]*?__value">([^<]*)</);
  return m ? m[1] : null;
}

/**
 * 同じ配信の記録を、各画面の実際の部品に通す。
 * @param {Array<Record<string, any>>} rows
 * @param {{ watchPageCount?: number|null }} [o]
 */
function screens(rows, o = {}) {
  const finalRow = rows[rows.length - 1];
  const snapshot = { liveId: LIVE, viewerCountFromDom: finalRow.viewerCountFromDom };
  const programStats = o.watchPageCount === undefined ? null : { watchCount: o.watchPageCount };
  const kit = buildMediaKitStats({ nowMs: NOW, windowsDays: [30], summaryRows: rows }).windows[0];
  const mkt = aggregateMarketingReport(comments, LIVE, {});
  // HTML レポート(htmlReportDocument.js の audienceGapForReport と同じ渡し方)
  const reportGap = analyzeAudienceEngagementGap(
    {
      liveId: LIVE,
      comments,
      samples: rows,
      snapshot,
      watchPageVisitorCount: programStats?.watchCount ?? null,
      visitorCount: snapshot.viewerCountFromDom ?? null
    },
    { liveId: LIVE }
  );
  const reportHtml = buildAudienceParticipationLeadSectionHtml(reportGap, mkt, { sectionId: 'sec-participation-lead' });
  // マーケ分析(本物の入口)
  const marketingHtml = buildMarketingDashboardHtml(mkt, {
    commentsForAnalytics: comments,
    sessionSummaryRows: rows,
    ...(programStats ? { officialEventDomBundle: /** @type {any} */ ({ programStats }) } : {})
  });
  const summary = marketingHtml.match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
  const summaryVisitors = summary.match(/来場・公式コメント<\/td>[\s\S]*?<td data-label="値">([^/<]*)\//)?.[1]?.trim() ?? null;
  const vm = buildWatchMetaCardAudienceViewModel(
    /** @type {any} */ ({ liveId: LIVE, viewerCountFromDom: finalRow.viewerCountFromDom }),
    { nowMs: NOW, prevForReactions: { viewerCount: null, concurrentEstimated: null } }
  );
  return {
    kitTotal: kit.visitors ? kit.visitors.total : null,
    statusVisitors: resolveVisitorCount({ viewerCountFromDom: finalRow.viewerCountFromDom }),
    sidePanelText: vm.visitor.text,
    reportHtml,
    reportCard: visitorsCardValue(reportHtml),
    marketingCard: visitorsCardValue(marketingHtml),
    marketingSummary: summaryVisitors
  };
}

describe('来場は、どの画面でも同じ決まりで出す', () => {
  it('最後の行に来場が無くても、それまでに見えた一番大きい値を出す(メディアキットも)', () => {
    const s = screens([row(0, { viewerCountFromDom: 120 }), row(60, { viewerCountFromDom: 340 }), row(120)]);
    expect(s.kitTotal).toBe(340);
    expect(s.reportCard).toBe('340人');
    expect(s.marketingCard).toBe('340人');
    expect(s.marketingSummary).toBe('340人');
  });

  it('watch ページの値が記録より小さく古いときも、見えた一番大きい値にそろえる', () => {
    const rows = [row(0, { viewerCountFromDom: 120 }), row(60, { viewerCountFromDom: 340 }), row(120, { viewerCountFromDom: 360 })];
    const s = screens(rows, { watchPageCount: 300 });
    expect(s.kitTotal).toBe(360);
    expect(s.statusVisitors).toBe(360);
    expect(s.reportCard).toBe('360人');
    expect(s.marketingCard).toBe('360人');
    expect(s.marketingSummary).toBe('360人');
  });

  it('記録した公式の値が 0 だけなら、どの画面も 0 人(未取得にしない)', () => {
    const s = screens([row(0, { viewerCountFromDom: 0 }), row(10, { viewerCountFromDom: 0 })]);
    expect(s.kitTotal).toBe(0);
    expect(s.statusVisitors).toBe(0);
    expect(s.sidePanelText).toBe('0');
    expect(s.reportCard).toBe('0人');
    expect(s.marketingCard).toBe('0人');
    expect(s.marketingSummary).toBe('0人');
    // 0 人では参加率は出せないが、「取れていない」とは書かない
    expect(s.reportHtml).toContain('2 人がコメント（来場者数は0人）');
    expect(s.reportHtml).toContain('手元記録の発言者数（来場者数が0人のため参加率は出せません）');
    expect(s.reportHtml).toContain('来場者数が0人のため、来場とコメントの変換率は判定できません。');
    expect(s.reportHtml).not.toContain('来場者数が取れていないため');
  });

  it('watch ページの番組統計の 0 は「まだ入っていない」: 記録が無ければ未取得、記録があればその値', () => {
    const none = screens([row(0), row(10)], { watchPageCount: 0 });
    expect(none.kitTotal).toBeNull();
    expect(none.statusVisitors).toBeNull();
    expect(none.reportCard).toBe('未取得');
    expect(none.marketingCard).toBe('未取得');
    expect(none.marketingSummary).toBe('未取得');

    const recorded = screens([row(0, { viewerCountFromDom: 500 }), row(10, { viewerCountFromDom: 500 })], { watchPageCount: 0 });
    expect(recorded.kitTotal).toBe(500);
    expect(recorded.reportCard).toBe('500人');
    expect(recorded.marketingCard).toBe('500人');
    expect(recorded.marketingSummary).toBe('500人');
  });

  it('一度も取れていなければ、どの画面も未取得', () => {
    const s = screens([row(0), row(10)]);
    expect(s.kitTotal).toBeNull();
    expect(s.statusVisitors).toBeNull();
    expect(s.reportCard).toBe('未取得');
    expect(s.marketingCard).toBe('未取得');
    expect(s.marketingSummary).toBe('未取得');
  });
});

describe('横の欄の「来場」も同じ決まり(watch ページの番組統計の 0 は「まだ入っていない」)', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  /** 横の欄が来場チップ・来場者数カードに渡すのと同じ順に部品を通す @param {any} snap @param {any} ps */
  const sidePanel = (snap, ps) => {
    const merged = /** @type {any} */ (mergeProgramStatsWatchIntoWatchMetaSnapshot(snap, ps));
    const chip = buildOfficialNicoStatsStripDigest({ ...snap, liveId: LIVE, viewerCountFromDom: resolveSnapshotVisitorCount(snap, ps) });
    const card = buildWatchMetaCardAudienceViewModel(/** @type {any} */ ({ liveId: LIVE, ...merged }), {
      nowMs: NOW,
      prevForReactions: { viewerCount: null, concurrentEstimated: null }
    });
    return { chip: chip?.viewers.text, card: card.visitor.text };
  };

  it('読み込み前の番組統計の 0 で、分かっている来場を 0 にしない', () => {
    expect(sidePanel({ viewerCountFromDom: 1234 }, { watchCount: 0 })).toEqual({ chip: '1,234', card: '1,234' });
    expect(sidePanel({}, { watchCount: 0 }).chip).toBe('—');
  });

  it('記録と watch ページの値は大きい方(累計は減らない)・記録した 0 は 0 人', () => {
    expect(sidePanel({ viewerCountFromDom: 522 }, { watchCount: 927 })).toEqual({ chip: '927', card: '927' });
    expect(sidePanel({ viewerCountFromDom: 960 }, { watchCount: 927 })).toEqual({ chip: '960', card: '960' });
    expect(sidePanel({ viewerCountFromDom: 0 }, { watchCount: 0 })).toEqual({ chip: '0', card: '0' });
  });

  it('「来場」チップは同接の欄(officialViewerCount)より来場(累計)を先に出す', () => {
    expect(buildOfficialNicoStatsStripDigest({ liveId: LIVE, officialViewerCount: 85, viewerCountFromDom: 3796 })?.viewers.text).toBe('3,796');
    expect(buildOfficialNicoStatsStripDigest({ liveId: LIVE, officialViewerCount: 85 })?.viewers.text).toBe('85'); // 来場が無い古い記録だけ
  });

  it('横の欄は番組統計の watchCount をそのまま来場に入れず、同じ部品で決める', () => {
    const src = readFileSync(path.join(here, '../extension/popup-entry.js'), 'utf8');
    expect(src).toContain('viewerCountFromDom: resolveSnapshotVisitorCount(snapshot, ps)');
    expect(src).not.toMatch(/\{ viewerCountFromDom: ps\.watchCount \}/);
  });
});
