import { describe, it, expect } from 'vitest';
import { computeCommentParticipationPct, formatParticipationPct, resolveAudienceWholeSize, formatAudienceShareSubtext } from './audienceEngagementGap.js';

describe('参加率と全体の分母の境界', () => {
  it.each([null, undefined, '', ' ', NaN, Infinity, -Infinity, -1, 'abc', '１００', '😀', {}, [], true, Symbol('count')])(
    '未取得・不正な分子 %s は既知の0%と区別する', (value) => {
      expect(formatParticipationPct(value, 100)).toBe('—');
    },
  );
  it.each([0, -1, null, undefined, '', ' ', NaN, Infinity, -Infinity, '壊れた値', {}, [], true, Symbol('denominator')])(
    '未取得・0・不正な分母 %s は割り算しない', (value) => {
      expect(formatParticipationPct(1, value)).toBe('—');
      expect(formatAudienceShareSubtext(1, { count: value, label: '来場', unit: '人' })).toBe('—');
    },
  );
  it('通常の値・丸め・既知の0・数値文字列を維持する', () => {
    expect(formatParticipationPct(180, 6052)).toBe('2.97%');
    expect(formatParticipationPct(568, 67112)).toBe('0.85%');
    expect(formatParticipationPct(2, 568)).toBe('0.35%');
    expect(formatParticipationPct(0, 100)).toBe('0%');
    expect(formatParticipationPct('2', '568')).toBe('0.35%');
    expect(formatParticipationPct(1, 3)).toBe('33.33%');
    // 同時視聴者数の山は累積人数ではないため100%で切り捨てない。
    expect(formatParticipationPct(2, 1)).toBe('200%');
  });
  it('巨大値同士と、丸め中間値だけがオーバーフローする場合を計算する', () => {
    expect(computeCommentParticipationPct(Number.MAX_VALUE, Number.MAX_VALUE)).toBe(100);
    expect(computeCommentParticipationPct(Number.MAX_VALUE, 100)).toBe(Number.MAX_VALUE);
    expect(formatParticipationPct(Number.MAX_VALUE, 100)).toBe(`${Number.MAX_VALUE}%`);
    expect(formatParticipationPct(Number.MAX_VALUE, Number.MIN_VALUE)).toBe('—');
    expect(formatParticipationPct(Number.MIN_VALUE, Number.MAX_VALUE)).toBe('0%');
    expect(formatParticipationPct(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe('100%');
  });
  it('分母は来場、ページ数、山の順で、不正値を飛ばす', () => {
    expect(resolveAudienceWholeSize({ visitorCount: 10, pageViews: 20, viewsLabel: '再生数', concurrentPeak: 30 })).toEqual({ count: 10, key: 'visitors', label: '来場', unit: '人' });
    expect(resolveAudienceWholeSize({ visitorCount: Infinity, pageViews: 20, viewsLabel: '再生数', concurrentPeak: 30 })).toEqual({ count: 20, key: 'views', label: '再生数', unit: '' });
    const peak = resolveAudienceWholeSize({ visitorCount: null, pageViews: 20, concurrentPeak: 67112 });
    expect(formatAudienceShareSubtext(568, peak)).toBe('視聴者数の山 67,112人のうち 0.85%');
    expect(resolveAudienceWholeSize({ concurrentPeak: 3, concurrentLabel: '視聴者数の山' }).label).toBe('視聴者数の山');
    for (const value of [null, undefined, 0, -1, NaN, Infinity, '', {}, Symbol('count')]) {
      expect(resolveAudienceWholeSize({ visitorCount: value, pageViews: value, concurrentPeak: value })).toEqual({ count: 0, key: '', label: '', unit: '' });
    }
    expect(resolveAudienceWholeSize(null).count).toBe(0);
    expect(formatAudienceShareSubtext(1, null)).toBe('—');
    expect(formatAudienceShareSubtext(1, { count: 100, label: ' ' })).toBe('—');
  });
});
