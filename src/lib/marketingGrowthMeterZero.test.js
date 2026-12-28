import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

/**
 * マーケ分析の「成長メーター」で、過去平均とほぼ同じ(ずれが 0.05% 未満)のとき
 * 「-0.0%」「＋0.0%」と出ていた(表の行は「0.0%」で見出しと食い違う)。
 * 例: 過去の配信が 2,500 件・今回 2,499 件 → 「過去配信の平均（2500）と比べて -0.0%」。
 * 丸めて 0 になるずれは符号なしの「0.0%」にそろえる。ふつうのずれ(-4.0%・＋4.0%)は今まで通り。
 */
const T0 = Date.parse('2026-03-01T03:00:00.000Z');

/** @param {string} lid @param {number} n @param {number} t0 */
function comments(lid, n, t0) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${lid}-${i}`,
    liveId: lid,
    commentNo: String(i + 1),
    text: `こんにちは ${i}`,
    userId: String(100000 + (i % 50)),
    nickname: `viewer-${i % 50}`,
    capturedAt: t0 + i * 1000,
  }));
}

/** @param {number} current @param {number} pastCount */
function growthMeterText(current, pastCount) {
  const cur = comments('lv351735139', current, T0);
  const past = [{ liveId: 'lv351735100', comments: comments('lv351735100', pastCount, T0 - 7 * 86_400_000) }];
  const report = aggregateMarketingReport(cur, 'lv351735139', {});
  const html = buildMarketingDashboardHtml(report, { commentsForAnalytics: cur, sessionSummaryRows: [], pastBroadcasts: past });
  const sec = html.match(/<section class="mkt-section" id="mkt-growth-meter">[\s\S]*?<\/section>/);
  return sec ? sec[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

describe('成長メーターのずれの書き方', () => {
  it('過去平均より 1 件少ないだけ(-0.04%)なら「-0.0%」でなく「0.0%」', () => {
    const t = growthMeterText(2499, 2500);
    expect(t).toContain('過去配信の平均（2500）と比べて 0.0%');
    expect(t).toContain('偏差（%） 0.0%');
    expect(t).not.toContain('-0.0%');
  });

  it('過去平均より 1 件多いだけ(+0.04%)なら「＋0.0%」でなく「0.0%」(表の行と同じ)', () => {
    const t = growthMeterText(2501, 2500);
    expect(t).toContain('過去配信の平均（2500）と比べて 0.0%');
    expect(t).not.toContain('＋0.0%');
  });

  it('ふつうのずれは今まで通り(-4.0%・＋4.0%・ちょうど 0.0%)', () => {
    expect(growthMeterText(2400, 2500)).toContain('過去配信の平均（2500）と比べて -4.0% （z-score=-）');
    expect(growthMeterText(2600, 2500)).toContain('過去配信の平均（2500）と比べて ＋4.0% （z-score=-）');
    expect(growthMeterText(2500, 2500)).toContain('過去配信の平均（2500）と比べて 0.0% （z-score=-）');
  });
});
