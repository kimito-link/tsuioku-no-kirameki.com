// メディアキットの「来場者数」「最大/平均同時視聴者数」が、ほかの画面と同じ決まりで数えられているか。
//   来場: 状態ページの resolveVisitorCount(累計来場 viewerCountFromDom。officialViewerCount=同接は来場に入れない)
//   同接: マーケ分析(分析レポート)の「最大同接」・同接推移カーブ(1行ごとに 公式の同接 → 無ければ推定)
//   同じ配信の同じ記録(broadcast summary の行)から、1配信だけの期間で比べる。
import { describe, expect, it } from 'vitest';
import { buildMediaKitStats } from './mediaKitStats.js';
import { resolveVisitorCount } from './resolveVisitorCount.js';
import { buildConcurrentTimelineSeries } from './concurrentTimelineSeries.js';
import { analyzeConcurrentPeak } from './concurrentPeakAnalysis.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';

const MIN = 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const START = NOW - 3 * 60 * MIN;

/** @param {string} liveId @param {number} minute @param {Record<string, unknown>} over */
function row(liveId, minute, over) {
  return {
    liveId,
    capturedAt: START + minute * MIN,
    commentStorageCount: 0,
    uniqueKnownCommenters: 0,
    peakConcurrentEstimate: null,
    officialCommentCount: null,
    officialViewerCount: null,
    viewerCountFromDom: null,
    ...over
  };
}

/** @param {Array<Record<string, any>>} rows */
function screens(rows) {
  const liveId = rows[0].liveId;
  const finalRow = rows[rows.length - 1];
  const kit = buildMediaKitStats({ nowMs: NOW, windowsDays: [30], summaryRows: rows }).windows[0];
  // マーケ分析の「最大同接」カード(marketingChartsHtml.js と同じ部品)
  const series = buildConcurrentTimelineSeries(rows);
  const peak = analyzeConcurrentPeak(series);
  const marketingAvg = series.points.length
    ? series.points.reduce((sum, p) => sum + p.value, 0) / series.points.length
    : null;
  return {
    kit,
    marketingPeak: series.points.length && peak.peakValue > 0 ? peak.peakValue : null,
    marketingAvg,
    // 状態ページの来場(配信の最後に記録したスナップショットの値)
    statusVisitors: resolveVisitorCount({ viewerCountFromDom: finalRow.viewerCountFromDom }),
    // HTML レポート・マーケ分析の「来場者数」(どちらも analyzeAudienceEngagementGap)
    reportVisitors: analyzeAudienceEngagementGap({
      liveId,
      comments: [],
      samples: rows,
      snapshot: { viewerCountFromDom: finalRow.viewerCountFromDom }
    }).totalVisitors
  };
}

describe('メディアキットの来場・同接は、ほかの画面と同じ決まりで数える', () => {
  it('ニコ生のユーザー番組: 来場・最大同接・平均同接が状態ページ・HTML レポート・マーケと同じ', () => {
    const rows = [
      row('lv345000001', 0, { viewerCountFromDom: 120, peakConcurrentEstimate: 20 }),
      row('lv345000001', 60, { viewerCountFromDom: 2400, peakConcurrentEstimate: 45 }),
      row('lv345000001', 120, { viewerCountFromDom: 5164, peakConcurrentEstimate: 37 })
    ];
    const s = screens(rows);
    expect(s.kit.visitors).toEqual({ total: 5164, average: 5164 });
    expect(s.kit.visitors?.total).toBe(s.statusVisitors);
    expect(s.kit.visitors?.total).toBe(s.reportVisitors);
    expect(s.kit.maxConcurrent).toBe(45);
    expect(s.kit.maxConcurrent).toBe(s.marketingPeak);
    expect(s.kit.avgConcurrent).toBe(s.marketingAvg);
  });

  it('ニコ生の公式番組: 行に同接(officialViewerCount)が入っていても、来場は累計来場、同接はその値で数える', () => {
    // 公式番組は視聴ページの累計来場(watchCount)が viewerCountFromDom に入る。
    //   古い記録や別経路の行には同接が officialViewerCount に入っていることがある(数字は来場よりずっと小さい)。
    const rows = [
      row('lv345000002', 0, { broadcasterUserId: 'ch2646436', viewerCountFromDom: 3000, peakConcurrentEstimate: 400 }),
      row('lv345000002', 60, { broadcasterUserId: 'ch2646436', viewerCountFromDom: 9000, peakConcurrentEstimate: 700, officialViewerCount: 900 }),
      row('lv345000002', 120, { broadcasterUserId: 'ch2646436', viewerCountFromDom: 12000, peakConcurrentEstimate: 640, officialViewerCount: 850 })
    ];
    const s = screens(rows);
    expect(s.statusVisitors).toBe(12000);
    expect(s.reportVisitors).toBe(12000);
    expect(s.kit.visitors).toEqual({ total: 12000, average: 12000 });
    expect(s.marketingPeak).toBe(900);
    expect(s.kit.maxConcurrent).toBe(900);
    expect(s.kit.avgConcurrent).toBe(s.marketingAvg);
  });

  it('YouTube: ページの「N人が視聴中」と推定がずれた行でも、最大同接は分析レポートと同じ', () => {
    // 横の欄が書いた行は、ページの数が古いと推定(peakConcurrentEstimate)がページの数からずれる。
    const rows = [
      row('lv900000000123', 0, { officialViewerCount: 1200, peakConcurrentEstimate: 1200 }),
      row('lv900000000123', 1, { officialViewerCount: 1800, peakConcurrentEstimate: 2300 }),
      row('lv900000000123', 2, { officialViewerCount: 1500, peakConcurrentEstimate: 1500 }),
      row('lv900000000123', 3, { peakConcurrentEstimate: 1100 })
    ];
    const s = screens(rows);
    expect(s.marketingPeak).toBe(1800);
    expect(s.kit.maxConcurrent).toBe(1800);
    expect(s.kit.avgConcurrent).toBe(s.marketingAvg);
    // YouTube には延べの来場が無い: どの画面も来場を出さない(同接を来場にしない)
    expect(s.statusVisitors).toBeNull();
    expect(s.reportVisitors).toBe(0);
    expect(s.kit.visitors).toBeNull();
  });

  it('来場が0・欠けているときも、状態ページの決まり(最後の行の累計来場)と同じ', () => {
    const zero = screens([
      row('lv345000003', 0, { viewerCountFromDom: 0, peakConcurrentEstimate: 0 }),
      row('lv345000003', 10, { viewerCountFromDom: 0, peakConcurrentEstimate: 0, officialViewerCount: 0 })
    ]);
    expect(zero.kit.visitors?.total).toBe(zero.statusVisitors);
    expect(zero.kit.maxConcurrent).toBe(0);

    const missing = screens([
      row('lv345000004', 0, { peakConcurrentEstimate: 12 }),
      row('lv345000004', 10, { peakConcurrentEstimate: 18, officialViewerCount: 30 })
    ]);
    expect(missing.statusVisitors).toBeNull();
    expect(missing.kit.visitors).toBeNull();
    expect(missing.kit.maxConcurrent).toBe(missing.marketingPeak);
  });
});
