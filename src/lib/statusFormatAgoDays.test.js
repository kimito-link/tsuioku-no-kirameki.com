import { describe, expect, it } from 'vitest';
import { buildLiveBlockText, formatAgo } from './statusFormat.js';

describe('formatAgo: 何日も前は日で数える', () => {
  it('23時間までは時間、24時間からは日', () => {
    expect(formatAgo(23 * 3_600_000)).toBe('23時間');
    expect(formatAgo(24 * 3_600_000)).toBe('1日');
    expect(formatAgo(72 * 3_600_000)).toBe('3日');
  });

  it('状態ページの「最終取り込み」も日で出る', () => {
    const text = buildLiveBlockText({ lv: 'lv1', broadcasterName: 'テスト', lastIngestAgoMs: 72 * 3_600_000 });
    expect(text).toContain('最終取り込み 3日前');
    expect(text).not.toContain('72時間前');
  });
});
