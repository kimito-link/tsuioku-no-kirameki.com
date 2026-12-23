import { describe, expect, it } from 'vitest';
import { analyzeCommenterFollowTimingByCommentWindow } from './commenterFollowAnalytics.js';
import { buildCommenterFollowAnalyticsSectionHtml } from './marketingChartsHtml.js';

// コメンターが十数万人いると Math.min(...firstTimes) は「Maximum call stack size exceeded」で落ち、
// フォロワー分析の「配信内タイミング別」が丸ごと出なくなる。
describe('analyzeCommenterFollowTimingByCommentWindow（大量のコメンター）', () => {
  it('20万人でも落ちずに4つの時間帯へ振り分ける', () => {
    const start = Date.UTC(2026, 11, 1, 12, 0, 0);
    const rows = Array.from({ length: 200_000 }, (_, i) => ({ userId: String(1000 + i), firstAt: start + i * 10 }));
    const out = analyzeCommenterFollowTimingByCommentWindow(/** @type {any} */ (rows), /** @type {any} */ ({ increased: [], decreased: [], comparedCount: 0 }));
    expect(out.buckets).toHaveLength(4);
    expect(out.buckets.reduce((s, b) => s + b.commenterCount, 0)).toBe(200_000);
  });
});

describe('フォロー×コメント分析の章（大量のコメンター）', () => {
  it('13万人でも散布図で落ちずに章を出す', () => {
    const allNumericCommenters = Array.from({ length: 130_000 }, (_, i) => ({ userId: String(100_000 + i), nickname: '', count: 1, followerCount: i % 100 }));
    const html = buildCommenterFollowAnalyticsSectionHtml(/** @type {any} */ ({ allNumericCommenters }));
    expect(html).toContain('フォロワー数とコメント数の散布図');
  });
});
