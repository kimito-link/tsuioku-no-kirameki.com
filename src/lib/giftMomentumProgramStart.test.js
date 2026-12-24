import { describe, expect, it } from 'vitest';
import { analyzeGiftMomentum } from './giftMomentumAnalytics.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

// マーケ分析「ギフトが飛んだタイミング」の「開始から約 N分」と5分の区切りの起点。
//   番組の値は実測(lv342383970: beginTime=1695034800・vposBaseTime=1695034200)。行の形は記録の行(capturedAt = vposBaseTime + vpos×10ms)。
//   配信の途中で開いたとき、記録の最初から数えると開いた時刻ぶん早く出ていた(次回メモ #1927 と同じずれ)。
const BEGIN_MS = 1695034800 * 1000;
const VPOS_BASE_MS = 1695034200 * 1000;

/**
 * @param {number} joinMs 開いた時刻
 * @param {number} count 5秒おきの行数
 */
function joinedMidwayComments(joinMs, count) {
  /** @type {import('./commentRecord.js').StoredComment[]} */
  const out = [];
  for (let i = 0; i < count; i++) {
    const at = joinMs + i * 5000;
    out.push({
      id: `j${i}`,
      liveId: 'lv342383970',
      commentNo: String(5000 + i),
      text: `いいね${i}`,
      userId: String(14087594 + (i % 12)),
      nickname: '',
      capturedAt: at,
      vpos: (at - VPOS_BASE_MS) / 10,
      is184: false,
      selfPosted: false
    });
  }
  return out;
}

/**
 * @param {number} at
 * @param {string} userId
 * @param {number} point
 */
function giftAt(at, userId, point) {
  return { userId, nickname: `送り主${userId}`, itemId: 'g1', itemName: '花束', point, message: '', capturedAt: at };
}

describe('途中から記録した配信のギフトのタイミング', () => {
  const JOIN_MS = BEGIN_MS + 40 * 60_000; // 配信開始から40分たって開いた
  const GIFT_MS = BEGIN_MS + 45 * 60_000; // 45分目にギフト

  it('番組の開始が分かれば「開始から約45分」(記録の最初からの「約5分」ではない)', () => {
    const r = analyzeGiftMomentum(
      { comments: joinedMidwayComments(JOIN_MS, 120), giftEvents: [giftAt(GIFT_MS, '88210441', 500)] },
      { programStartAtMs: BEGIN_MS }
    );
    expect(r.timingWindows[0]).toMatchObject({ minute: 45, label: '開始から約45分' });
    expect(r.insightLines.join('\n')).toContain('開始から約45分 がギフトの山です');
  });

  it('5分の区切りも番組の開始から切る(42分に開いて44分半と45分半のギフトは別の区切り)', () => {
    const join = BEGIN_MS + 42 * 60_000;
    const input = {
      comments: joinedMidwayComments(join, 60),
      giftEvents: [
        giftAt(BEGIN_MS + 44 * 60_000 + 20_000, '88210441', 500),
        giftAt(BEGIN_MS + 45 * 60_000 + 40_000, '90000002', 300)
      ]
    };
    const withStart = analyzeGiftMomentum(input, { programStartAtMs: BEGIN_MS });
    expect(withStart.timingWindows.map((w) => w.minute).sort((a, b) => a - b)).toEqual([44, 46]);
    // 番組の開始が分からないときは今までどおり記録の最初(42分)から: 2つとも同じ区切り
    const without = analyzeGiftMomentum(input);
    expect(without.timingWindows).toHaveLength(1);
    expect(without.timingWindows[0]).toMatchObject({ minute: 2, giftCount: 2 });
  });

  it('番組の開始が分からない・記録より後の値は使わず、今までどおり記録の最初から数える', () => {
    const input = { comments: joinedMidwayComments(JOIN_MS, 120), giftEvents: [giftAt(GIFT_MS, '88210441', 500)] };
    expect(analyzeGiftMomentum(input).timingWindows[0].label).toBe('開始から約5分');
    expect(analyzeGiftMomentum(input, { programStartAtMs: JOIN_MS + 60_000 }).timingWindows[0].label).toBe('開始から約5分');
    expect(analyzeGiftMomentum(input, { programStartAtMs: 0 }).timingWindows[0].label).toBe('開始から約5分');
  });

  it('コメントより先にギフトが記録されていても、番組の開始より前には戻らない', () => {
    const r = analyzeGiftMomentum(
      { comments: joinedMidwayComments(JOIN_MS + 60_000, 60), giftEvents: [giftAt(JOIN_MS, '88210441', 500)] },
      { programStartAtMs: BEGIN_MS }
    );
    expect(r.timingWindows[0]).toMatchObject({ minute: 40, label: '開始から約40分' });
  });
});

describe('マーケの書き出しがギフトのタイミングに番組の開始を渡す(配線)', () => {
  it('buildMarketingDashboardHtml の programStartAtMs で「ギフトが飛んだタイミング」が番組の開始から数えられる', () => {
    const JOIN_MS = BEGIN_MS + 40 * 60_000;
    const comments = joinedMidwayComments(JOIN_MS, 120);
    const opts = {
      commentsForAnalytics: comments,
      giftEvents: [giftAt(BEGIN_MS + 45 * 60_000, '88210441', 500)]
    };
    const report = aggregateMarketingReport(comments, 'lv342383970');
    const timing = (/** @type {string} */ html) => {
      const deep = html.match(/<section class="mkt-section mkt-section--gift-deep"[\s\S]*?<\/section>/)?.[0] || '';
      return deep.slice(deep.indexOf('ギフトが飛んだタイミング'));
    };
    expect(timing(buildMarketingDashboardHtml(report, { ...opts, programStartAtMs: BEGIN_MS }))).toContain('開始から約45分');
    const unknown = timing(buildMarketingDashboardHtml(report, opts));
    expect(unknown).toContain('開始から約5分');
    expect(unknown).not.toContain('開始から約45分');
  });
});
