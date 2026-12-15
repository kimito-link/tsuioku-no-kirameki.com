import { describe, expect, it } from 'vitest';
import { freshness, minutesAgoText } from './liveRankingView.js';

describe('ランキングの「〇分前」は長く止まったら時間・日で出す', () => {
  it('2時間までは分、そこから時間、2日からは日', () => {
    expect(minutesAgoText(5)).toBe('5分前');
    expect(minutesAgoText(119)).toBe('119分前');
    expect(minutesAgoText(120)).toBe('2時間前');
    expect(minutesAgoText(720)).toBe('12時間前');
    expect(minutesAgoText(47 * 60 + 59)).toBe('47時間前');
    expect(minutesAgoText(3 * 24 * 60)).toBe('3日前');
  });

  it('収集が一晩止まったときの注意書きは「12時間前の情報です」', () => {
    const now = Date.parse('2026-12-11T00:00:00Z');
    const f = freshness(now - 12 * 60 * 60_000, now);
    expect(f.stale).toBe(true);
    expect(f.text).toBe('⚠ 12時間前の情報です（更新が止まっている可能性があります）');
  });

  it('変な値は0分前にする', () => {
    expect(minutesAgoText(-3)).toBe('0分前');
    expect(minutesAgoText(Number.NaN)).toBe('0分前');
  });
});
