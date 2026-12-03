import { describe, it, expect } from 'vitest';
import {
  MARKETING_TIMELINE_MAX_MINUTES,
  formatBucketMsJa,
  formatSeriesOffsetJa,
  formatBeyondWeekJa,
  formatLongGapJa,
} from './marketingTimeSpan.js';

describe('formatBucketMsJa', () => {
  it('0・1ms・499ms は最小の 1秒 になる', () => {
    expect(formatBucketMsJa(0)).toBe('1秒');
    expect(formatBucketMsJa(1)).toBe('1秒');
    expect(formatBucketMsJa(499)).toBe('1秒');
  });

  it('500ms と 1499ms は四捨五入で 1秒、1500ms は 2秒 になる', () => {
    expect(formatBucketMsJa(500)).toBe('1秒');
    expect(formatBucketMsJa(1499)).toBe('1秒');
    expect(formatBucketMsJa(1500)).toBe('2秒');
  });

  it('秒の範囲をそのまま秒で返す', () => {
    expect(formatBucketMsJa(30_000)).toBe('30秒');
    expect(formatBucketMsJa(59_999)).toBe('60秒');
  });

  it('60000ms ちょうどから分になり、四捨五入する', () => {
    expect(formatBucketMsJa(60_000)).toBe('1分');
    expect(formatBucketMsJa(89_999)).toBe('1分');
    expect(formatBucketMsJa(90_000)).toBe('2分');
    expect(formatBucketMsJa(3_599_999)).toBe('60分');
  });

  it('3600000ms ちょうどから時間になり、四捨五入する', () => {
    expect(formatBucketMsJa(3_600_000)).toBe('1時間');
    expect(formatBucketMsJa(5_400_000)).toBe('2時間');
    expect(formatBucketMsJa(86_399_999)).toBe('24時間');
  });

  it('86400000ms ちょうどから日になり、四捨五入する', () => {
    expect(formatBucketMsJa(86_400_000)).toBe('1日');
    expect(formatBucketMsJa(604_800_000)).toBe('7日');
    expect(formatBucketMsJa(31_536_000_000)).toBe('365日');
    expect(formatBucketMsJa(864_000_000_000)).toBe('10000日');
  });

  it('負の値は 1秒 に丸まる', () => {
    expect(formatBucketMsJa(-1)).toBe('1秒');
    expect(formatBucketMsJa(-5_000)).toBe('1秒');
    expect(formatBucketMsJa(-86_400_000)).toBe('1秒');
    expect(formatBucketMsJa(-Infinity)).toBe('1秒');
  });

  it('null / undefined / 空文字 / NaN は 0 として 1秒 になる', () => {
    expect(formatBucketMsJa(null)).toBe('1秒');
    expect(formatBucketMsJa(undefined)).toBe('1秒');
    expect(formatBucketMsJa('')).toBe('1秒');
    expect(formatBucketMsJa(NaN)).toBe('1秒');
  });

  it('数値文字列は数値として扱い、全角数字と絵文字は 0 として扱う', () => {
    expect(formatBucketMsJa('30000')).toBe('30秒');
    expect(formatBucketMsJa('60000')).toBe('1分');
    expect(formatBucketMsJa('６００００')).toBe('1秒');
    expect(formatBucketMsJa('😀')).toBe('1秒');
    expect(formatBucketMsJa('３０秒')).toBe('1秒');
  });

  it('Infinity は Infinity日 になる', () => {
    expect(formatBucketMsJa(Infinity)).toBe('Infinity日');
  });
});

describe('formatSeriesOffsetJa', () => {
  it('bucket が 1分未満なら 分秒 で返し、切り捨てる', () => {
    expect(formatSeriesOffsetJa(0, 30_000)).toBe('0分0秒');
    expect(formatSeriesOffsetJa(210_000, 30_000)).toBe('3分30秒');
    expect(formatSeriesOffsetJa(59_999, 1_000)).toBe('0分59秒');
    expect(formatSeriesOffsetJa(3_599_999, 30_000)).toBe('59分59秒');
    expect(formatSeriesOffsetJa(90_061_000, 30_000)).toBe('1501分1秒');
  });

  it('bucket が 59999ms でも秒の細かさ、60000ms から分の細かさになる', () => {
    expect(formatSeriesOffsetJa(60_000, 59_999)).toBe('1分0秒');
    expect(formatSeriesOffsetJa(210_000, 60_000)).toBe('3分');
  });

  it('bucket が 1分以上1時間未満なら 分 だけを切り捨てで返す', () => {
    expect(formatSeriesOffsetJa(300_000, 60_000)).toBe('5分');
    expect(formatSeriesOffsetJa(3_599_999, 60_000)).toBe('59分');
    expect(formatSeriesOffsetJa(3_600_000, 60_000)).toBe('60分');
  });

  it('bucket が 1時間以上1日未満なら 時間 だけを切り捨てで返す', () => {
    expect(formatSeriesOffsetJa(18_000_000, 3_600_000)).toBe('5時間');
    expect(formatSeriesOffsetJa(86_399_999, 3_600_000)).toBe('23時間');
    expect(formatSeriesOffsetJa(86_400_000, 3_600_000)).toBe('24時間');
  });

  it('bucket が 86400000ms ちょうどから 日 だけを切り捨てで返す', () => {
    expect(formatSeriesOffsetJa(86_400_000, 86_400_000)).toBe('1日');
    expect(formatSeriesOffsetJa(10_368_000_000, 86_400_000)).toBe('120日');
    expect(formatSeriesOffsetJa(864_000_000_000, 86_400_000)).toBe('10000日');
  });

  it('bucket が 1分未満では 1時間を超えても分秒のままになる', () => {
    expect(formatSeriesOffsetJa(3_600_000, 30_000)).toBe('60分0秒');
  });

  it('offset の負の値は 0 に丸まる', () => {
    expect(formatSeriesOffsetJa(-1, 30_000)).toBe('0分0秒');
    expect(formatSeriesOffsetJa(-210_000, 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa(-86_400_000, 86_400_000)).toBe('0日');
  });

  it('offset の null / undefined / 空文字 / 絵文字 / 全角文字は 0 になる', () => {
    expect(formatSeriesOffsetJa(null, 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa(undefined, 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa('', 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa(NaN, 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa('😀', 60_000)).toBe('0分');
    expect(formatSeriesOffsetJa('２１００００', 60_000)).toBe('0分');
  });

  it('offset の数値文字列は数値として扱う', () => {
    expect(formatSeriesOffsetJa('210000', 30_000)).toBe('3分30秒');
    expect(formatSeriesOffsetJa('300000', 60_000)).toBe('5分');
  });

  it('bucket が null / undefined / 0 / 空文字 / NaN のときは 60000ms として扱う', () => {
    expect(formatSeriesOffsetJa(0, undefined)).toBe('0分');
    expect(formatSeriesOffsetJa(300_000, null)).toBe('5分');
    expect(formatSeriesOffsetJa(300_000, 0)).toBe('5分');
    expect(formatSeriesOffsetJa(300_000, '')).toBe('5分');
    expect(formatSeriesOffsetJa(300_000, NaN)).toBe('5分');
  });

  it('bucket の絵文字と全角数字は 60000ms として扱い、数値文字列は数値として扱う', () => {
    expect(formatSeriesOffsetJa(210_000, '😀')).toBe('3分');
    expect(formatSeriesOffsetJa(210_000, '３００００')).toBe('3分');
    expect(formatSeriesOffsetJa(210_000, '30000')).toBe('3分30秒');
  });

  it('bucket が負なら 1分未満の分岐に入る', () => {
    expect(formatSeriesOffsetJa(210_000, -1)).toBe('3分30秒');
  });
});

describe('formatBeyondWeekJa', () => {
  it('定数は 7日分である', () => {
    expect(MARKETING_TIMELINE_MAX_MINUTES).toBe(10_080);
    expect(MARKETING_TIMELINE_MAX_MINUTES * 60_000).toBe(604_800_000);
  });

  it('7日ちょうど以下は null になる', () => {
    expect(formatBeyondWeekJa(0)).toBeNull();
    expect(formatBeyondWeekJa(86_400_000)).toBeNull();
    expect(formatBeyondWeekJa(604_799_999)).toBeNull();
    expect(formatBeyondWeekJa(604_800_000)).toBeNull();
  });

  it('7日を 1ms でも超えると日数で返す', () => {
    expect(formatBeyondWeekJa(604_800_001)).toBe('7日');
  });

  it('7日を超える値は formatLongGapJa と同じ表記になる', () => {
    expect(formatBeyondWeekJa(2_592_000_000)).toBe('30日');
    expect(formatBeyondWeekJa(138_153_600_000)).toBe('4年139日');
    expect(formatBeyondWeekJa(864_000_000_000)).toBe('27年145日');
  });

  it('負の値と null / undefined / 空文字 / NaN は null になる', () => {
    expect(formatBeyondWeekJa(-1)).toBeNull();
    expect(formatBeyondWeekJa(-604_800_001)).toBeNull();
    expect(formatBeyondWeekJa(null)).toBeNull();
    expect(formatBeyondWeekJa(undefined)).toBeNull();
    expect(formatBeyondWeekJa('')).toBeNull();
    expect(formatBeyondWeekJa(NaN)).toBeNull();
  });

  it('数値文字列は数値として扱い、全角数字と絵文字は 0 として null になる', () => {
    expect(formatBeyondWeekJa('2592000000')).toBe('30日');
    expect(formatBeyondWeekJa('２５９２００００００')).toBeNull();
    expect(formatBeyondWeekJa('😀')).toBeNull();
  });

  it('Infinity は Infinity年 になる', () => {
    expect(formatBeyondWeekJa(Infinity)).toBe('Infinity年');
    expect(formatBeyondWeekJa(-Infinity)).toBeNull();
  });
});

describe('formatLongGapJa', () => {
  it('1日未満は null になる', () => {
    expect(formatLongGapJa(0)).toBeNull();
    expect(formatLongGapJa(1)).toBeNull();
    expect(formatLongGapJa(86_399_999)).toBeNull();
  });

  it('1日ちょうどから日数で返す', () => {
    expect(formatLongGapJa(86_400_000)).toBe('1日');
    expect(formatLongGapJa(2_592_000_000)).toBe('30日');
    expect(formatLongGapJa(5_875_200_000)).toBe('68日');
  });

  it('端数のミリ秒は切り捨てる', () => {
    expect(formatLongGapJa(86_400_001)).toBe('1日');
    expect(formatLongGapJa(172_799_999)).toBe('1日');
  });

  it('365日で 1年 になり、余りがなければ日を付けない', () => {
    expect(formatLongGapJa(31_449_600_000)).toBe('364日');
    expect(formatLongGapJa(31_536_000_000)).toBe('1年');
    expect(formatLongGapJa(63_072_000_000)).toBe('2年');
  });

  it('1年以上は 年 と余りの 日 を返す', () => {
    expect(formatLongGapJa(31_622_400_000)).toBe('1年1日');
    expect(formatLongGapJa(347_155_200_000)).toBe('11年3日');
    expect(formatLongGapJa(864_000_000_000)).toBe('27年145日');
  });

  it('負の値と null / undefined / 空文字 / NaN は null になる', () => {
    expect(formatLongGapJa(-86_400_000)).toBeNull();
    expect(formatLongGapJa(-1)).toBeNull();
    expect(formatLongGapJa(null)).toBeNull();
    expect(formatLongGapJa(undefined)).toBeNull();
    expect(formatLongGapJa('')).toBeNull();
    expect(formatLongGapJa(NaN)).toBeNull();
  });

  it('数値文字列は数値として扱い、全角数字と絵文字は 0 として null になる', () => {
    expect(formatLongGapJa('2592000000')).toBe('30日');
    expect(formatLongGapJa('２５９２００００００')).toBeNull();
    expect(formatLongGapJa('😀')).toBeNull();
    expect(formatLongGapJa('🎉🎉🎉')).toBeNull();
  });

  it('Infinity は Infinity年 になる', () => {
    expect(formatLongGapJa(Infinity)).toBe('Infinity年');
    expect(formatLongGapJa(-Infinity)).toBeNull();
  });
});
