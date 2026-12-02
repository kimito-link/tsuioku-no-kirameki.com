import { describe, expect, it } from 'vitest';
import { isNicoLiveWatchUrl } from './broadcastUrl.js';

describe('isNicoLiveWatchUrl: 壊れたURL・文字表記・長いID', () => {
  it.each([undefined, null, '', '　', '😀', 'https://[broken/watch/lv1'])('未取得やURLとして読めない入力はfalse (%#)', input => {
    expect(isNicoLiveWatchUrl(input)).toBe(false);
  });
  it('queryの全角・絵文字で視聴ページの判定を変えない', () => {
    expect(isNicoLiveWatchUrl('https://live.nicovideo.jp/watch/lv1?memo=全角😀')).toBe(true);
  });
  it('liveホストではwatchパスの有無を判定し、ID文字列の変換は行わない', () => {
    expect(isNicoLiveWatchUrl('https://live.nicovideo.jp/watch/ＬＶ１２')).toBe(true);
  });
  it.each(['https://live.nicovideo.jp@evil.invalid/watch/lv1', 'https://example.invalid/?url=https://live.nicovideo.jp/watch/lv1'])('ユーザー名やqueryに含む公式URLをホストと誤認しない (%#)', input => {
    expect(isNicoLiveWatchUrl(input)).toBe(false);
  });
  it.each([
    'https://nicovideo.jp.evil.invalid/watch/lv1',
    'https://live.nicovideo.jp.evil.invalid/watch/lv1',
    'https://evil-nicovideo.jp/watch/lv1',
    'https://notnicovideo.jp/watch/lv1',
  ])('偽装ホストを公式 nicovideo.jp と誤認しない (%#)', input => {
    expect(isNicoLiveWatchUrl(input)).toBe(false);
  });
  it('完全一致または正規サブドメインの公式ホストはtrue', () => {
    expect(isNicoLiveWatchUrl('https://nicovideo.jp/watch/lv1')).toBe(true);
    expect(isNicoLiveWatchUrl('https://live.nicovideo.jp/watch/lv1')).toBe(true);
    expect(isNicoLiveWatchUrl('https://sp.live.nicovideo.jp/watch/lv1')).toBe(true);
  });
  it('ローカルモックのポート境界を守る', () => {
    expect(isNicoLiveWatchUrl('http://localhost:3456/watch/lv1')).toBe(true);
    expect(isNicoLiveWatchUrl('http://localhost:3457/watch/lv1')).toBe(false);
  });
  it('長い数字のIDでもURL判定は完了する', () => {
    expect(isNicoLiveWatchUrl('https://live.nicovideo.jp/watch/lv' + '9'.repeat(10_000))).toBe(true);
  });
});
