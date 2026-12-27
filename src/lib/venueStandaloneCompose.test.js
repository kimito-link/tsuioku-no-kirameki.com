import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  isObsCaptureWindow,
  canPostStandaloneStreamKey,
  shouldShowStandaloneCompose,
  formatStandaloneNicoPostResult,
} from './venueStandaloneCompose.js';

describe('venueStandaloneCompose', () => {
  it('OBS キャプチャ用ウィンドウは入力欄を出さない', () => {
    expect(isObsCaptureWindow('?lv=lv123&obs=1', '')).toBe(true);
    expect(isObsCaptureWindow('?lv=lv123', 'OBS-venue')).toBe(true);
    expect(isObsCaptureWindow('?lv=lv123&pf=youtube', '')).toBe(false);
    expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv123&obs=1'), '')).toBe(false);
    expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv123'), 'OBS')).toBe(false);
  });

  it('nocompose=1 が指定されているときは入力欄を出さない', () => {
    expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv123&pf=twitch&nocompose=1'), '')).toBe(false);
  });

  it('ライブ配信とコメント欄のある動画は入力欄を出す', () => {
    for (const key of [
      '',
      'lv345678901',
      'dQw4w9WgXcQ',
      'sm9',
      'so12345678',
      'nm999',
      'tw.streamer.1',
      'kk.streamer.1',
      'tc.user.1',
      'ww.12345',
      'sr.room.1',
      'mx.12345.1',
      'tt.user.1',
      'ab.ch1.1',
      'ttvid:user_name/7123456789012345678',
    ]) {
      expect(canPostStandaloneStreamKey(key), key).toBe(true);
      expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv900000000001'), '', key), key).toBe(true);
    }
  });

  it('Instagram の投稿・リールの別ウィンドウにも入力欄を出す', () => {
    expect(shouldShowStandaloneCompose(new URLSearchParams(), '', 'igpost:CxYz123AbCd')).toBe(true);
  });

  it('公式コメント欄の無い録画・アーカイブでは入力欄を出さない', () => {
    for (const key of [
      'twvod:123456789',
      'kkvod:channel/01a20f53-1234-5678-9abc-def012345678',
      'tcmov:user/123456789',
      'abep:ep_12345',
      'srpl:roomkey/12345',
      'mxarc:123456/arc_1',
      'mxoff:off_1',
      'wwarc:12345678',
    ]) {
      expect(canPostStandaloneStreamKey(key), key).toBe(false);
      expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv900000000001'), '', key), key).toBe(false);
      expect(shouldShowStandaloneCompose(new URLSearchParams('lv=lv900000000001&vid=' + encodeURIComponent(key)), ''), key).toBe(false);
    }
  });

  it('ニコ生タブが閉じているときの送信失敗理由が利用者向けに整形される', () => {
    expect(formatStandaloneNicoPostResult({ ok: true, error: '' })).toEqual({ ok: true, error: '' });
    expect(formatStandaloneNicoPostResult({ ok: false, error: 'watchタブが見つかりません。' })).toEqual({
      ok: false,
      error: 'この配信のニコ生タブが見つかりません。視聴ページを開いてください。',
    });
    expect(formatStandaloneNicoPostResult({ ok: false, error: 'コメント欄が見つかりません。' })).toEqual({
      ok: false,
      error: 'コメント欄が見つかりません。',
    });
  });

  it('venueBar.js は OBS 以外の別ウィンドウで composeBox を作り、ギフト系はページ内のみに保つ', () => {
    const src = readFileSync('src/extension/venueBar.js', 'utf8');
    expect(src).toContain("const composeBox = !isObsCapture && typeof options.postComment === 'function'");
    expect(src).toContain("const giftBtn = !isStandalone && typeof options.openGift === 'function'");
    expect(src).toContain('const giftStrip = !isStandalone && options.giftItems');
  });

  it('ニコ生の別ウィンドウ venue.html にも、ページ内に入力欄が無いときの nocompose=1 を渡す', () => {
    const bg = readFileSync('extension/background.js', 'utf8');
    const at = bg.indexOf("chrome.runtime.getURL('venue.html')");
    expect(at).toBeGreaterThan(0);
    const block = bg.slice(at, at + 600);
    expect(block).toContain("msg.noCompose === true ? '&nocompose=1' : ''");
    expect(block).toContain('${noCompose}');
    const relay = readFileSync('extension-youtube/src/background-nico-relay.js', 'utf8');
    expect(relay).toContain("msg.noCompose === true ? '&nocompose=1' : ''");
  });
});
