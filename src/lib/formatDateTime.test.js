import { describe, it, expect, afterEach } from 'vitest';
import { formatDateTime } from './formatDateTime.js';

describe('formatDateTime', () => {
  it('正常な epoch ms → ja-JP 形式', () => {
    // 2026-04-30 10:00:00 UTC のテストは TZ 依存になるので、形式だけ確認。
    const result = formatDateTime(Date.UTC(2026, 3, 30, 10, 0, 0));
    // 2026/04/30 形式の数値部分を含むこと
    expect(result).toMatch(/2026/);
    expect(result).toMatch(/\d{2}/);
  });

  it('0 → "-"', () => {
    expect(formatDateTime(0)).toBe('-');
  });

  it('負値 → "-"', () => {
    expect(formatDateTime(-100)).toBe('-');
  });

  it('NaN → "-"', () => {
    expect(formatDateTime(NaN)).toBe('-');
  });

  it('null → "-"', () => {
    expect(formatDateTime(null)).toBe('-');
  });

  it('undefined → "-"', () => {
    expect(formatDateTime(undefined)).toBe('-');
  });

  it('文字列の数値 → 整形（数値変換可）', () => {
    const result = formatDateTime(String(Date.UTC(2026, 0, 1, 0, 0, 0)));
    expect(result).toMatch(/2026/);
  });

  it('非数値文字列 → "-"', () => {
    expect(formatDateTime('abc')).toBe('-');
  });

  it('Infinity → "-"', () => {
    expect(formatDateTime(Infinity)).toBe('-');
  });
});

describe('formatDateTime: 日本時間で書く(PC の時間帯に左右されない)', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = savedTz;
  });

  // 日本時間 12/22 23:30 に始まり 12/23 01:10 に終わる配信と、0時をまたぐ前後のコメント。
  const start2330 = Date.UTC(2026, 11, 22, 14, 30, 0);
  const at2359 = Date.UTC(2026, 11, 22, 14, 59, 59);
  const at0000 = Date.UTC(2026, 11, 22, 15, 0, 0);
  const end0110 = Date.UTC(2026, 11, 22, 16, 10, 0);
  const expected = [
    '2026/12/22 23:30:00',
    '2026/12/22 23:59:59',
    '2026/12/23 00:00:00',
    '2026/12/23 01:10:00'
  ];

  for (const tz of ['Asia/Tokyo', 'UTC', 'America/Los_Angeles']) {
    it(`TZ=${tz} の PC でもレポートの表の日時はコメント CSV(+09:00)と同じ日本時間`, () => {
      process.env.TZ = tz;
      expect([start2330, at2359, at0000, end0110].map(formatDateTime)).toEqual(expected);
    });
  }
});
