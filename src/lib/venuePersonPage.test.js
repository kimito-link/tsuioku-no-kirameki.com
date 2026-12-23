import { afterEach, describe, expect, it } from 'vitest';
import { setPersonDisplayResolver } from './personDisplayResolver.js';
import { venuePersonPageLinkHtml, venuePersonPageUrl, venueRowPageUrl } from './venuePersonPage.js';

afterEach(() => setPersonDisplayResolver(null));

describe('会場で押した人のページ', () => {
  it('ニコ生は数値 ID の人だけユーザーページへ', () => {
    expect(venuePersonPageUrl({ uid: '10000001', platformId: 'niconico' })).toBe('https://www.nicovideo.jp/user/10000001');
    expect(venuePersonPageUrl({ uid: 'a:AbCdEfGh12345678', platformId: 'niconico' })).toBe('');
  });
  it('数字だけのハンドルを、ニコニコの同じ番号の人にしない', () => {
    expect(venuePersonPageUrl({ uid: '12345678', platformId: 'youtube', channelUrl: 'https://www.youtube.com/@12345678' })).toBe('https://www.youtube.com/@12345678');
    expect(venuePersonPageUrl({ uid: '12345678', platformId: 'youtube' })).toBe('');
  });
  it('そのサービスのページでない住所は使わない', () => {
    expect(venueRowPageUrl('https://example.com/@hana', 'youtube')).toBe('');
    expect(venueRowPageUrl('javascript:alert(1)', 'youtube')).toBe('');
  });
  it('行き先のサービスの言い方でボタンを出し、行き先が無ければ出さない', () => {
    expect(venuePersonPageLinkHtml('https://www.youtube.com/@hana')).toContain('チャンネルを開く');
    expect(venuePersonPageLinkHtml('https://www.tiktok.com/@hana')).toContain('プロフィールを開く');
    expect(venuePersonPageLinkHtml('https://www.nicovideo.jp/user/1')).toContain('ユーザーページを開く');
    expect(venuePersonPageLinkHtml('')).toBe('');
  });
});
