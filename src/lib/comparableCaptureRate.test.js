import { describe, it, expect } from 'vitest';
import { comparableCaptureTotals } from './comparableCaptureRate.js';

describe('comparableCaptureTotals(累計の取得率)', () => {
  it('公式が分からない配信の記録を分子に混ぜない(10%を60%と言わない)', () => {
    const t = comparableCaptureTotals([
      { recordedCount: 500, officialCommentCount: null },
      { recordedCount: 100, officialCommentCount: 1000 }
    ]);
    expect(t.recorded).toBe(100);
    expect(t.official).toBe(1000);
    expect(t.ratePct).toBe(10);
    expect(t.comparableLives).toBe(1);
  });

  it('記録が未観測(null)の配信は分母にも入れない', () => {
    const t = comparableCaptureTotals([
      { recordedCount: null, officialCommentCount: 900 },
      { recordedCount: 50, officialCommentCount: 100 }
    ]);
    expect(t.official).toBe(100);
    expect(t.ratePct).toBe(50);
  });

  it('記録0件・公式あり は比べられる(0%)', () => {
    expect(comparableCaptureTotals([{ recordedCount: 0, officialCommentCount: 100 }]).ratio).toBe(0);
  });

  it('比べられる配信が無ければ null', () => {
    expect(comparableCaptureTotals([{ recordedCount: 10, officialCommentCount: 0 }]).ratio).toBe(null);
    expect(comparableCaptureTotals([]).ratePct).toBe(null);
    expect(comparableCaptureTotals(null).ratio).toBe(null);
  });

  it('officialCount という名前でも読む', () => {
    expect(comparableCaptureTotals([{ recordedCount: 30, officialCount: 60 }]).ratio).toBe(50);
  });
});
