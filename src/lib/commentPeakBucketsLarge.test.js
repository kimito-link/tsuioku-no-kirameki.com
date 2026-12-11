import { describe, expect, it } from 'vitest';
import { commentPeakBuckets } from './marketingOperatorReport.js';

// 人気配信は 1 枠で十数万コメントになる。Math.min(...times) は引数が多すぎると
// 「Maximum call stack size exceeded」で落ち、マーケ分析の山グラフごと出なくなる。
describe('commentPeakBuckets（大量コメント）', () => {
  it('20万件でも落ちずに山を数える', () => {
    const start = Date.UTC(2026, 11, 1, 12, 0, 0);
    const comments = Array.from({ length: 200_000 }, (_, i) => ({ capturedAt: start + i * 10 }));
    const buckets = commentPeakBuckets(comments);
    expect(buckets.length).toBeGreaterThan(0);
    expect(buckets.reduce((s, b) => s + b.count, 0)).toBe(200_000);
    expect(buckets[0].startAt).toBe(start);
  });
});
