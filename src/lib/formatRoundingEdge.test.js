import { describe, expect, it } from 'vitest';
import { formatAgo } from './statusFormat.js';
import { formatFollowerSampleText } from './platform/followerCountSample.js';

describe('formatAgo: 繰り上がりの境目で「60秒」「60分」と出さない', () => {
  it('59.6 秒は「1分」', () => {
    expect(formatAgo(59_600)).toBe('1分');
  });
  it('59 分 59 秒は「1時間」', () => {
    expect(formatAgo(3_599_000)).toBe('1時間');
  });
  it('ふつうの値は前と同じ', () => {
    expect(formatAgo(5_000)).toBe('5秒');
    expect(formatAgo(59_000)).toBe('59秒');
    expect(formatAgo(90_000)).toBe('2分');
    expect(formatAgo(7_200_000)).toBe('2時間');
    expect(formatAgo(-1)).toBe('?');
  });
});

describe('人数の概数(万・億)で「10000万」と出さない', () => {
  it('99,999,999 人は「1億人」', () => {
    expect(formatFollowerSampleText({ count: 99_999_999, rounded: true }, 'ja-compact')).toBe('1億人');
  });
  it('ふつうの値は前と同じ', () => {
    expect(formatFollowerSampleText({ count: 139_000, rounded: true }, 'ja-compact')).toBe('13.9万人');
    expect(formatFollowerSampleText({ count: 123_000_000, rounded: true }, 'ja-compact')).toBe('1.23億人');
  });
});
