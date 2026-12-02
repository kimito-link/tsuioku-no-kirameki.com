/** @vitest-environment happy-dom */
// v0.1.2317: 📷 スクショが YouTube・ニコ生以外でいつも「キャプチャに失敗しました」だった(YouTube のタブだけを探していた)。
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  WATCH_FRAME_CAPTURE_IN_PAGE,
  captureWatchFrame,
  installWatchFrameCaptureListener,
  requestWatchFrameCapture,
} from './watchFrameCapture.js';

const read = (p) => readFileSync(`${process.cwd()}/${p}`, 'utf8');

describe('requestWatchFrameCapture(横の欄 → 視聴タブ)', () => {
  it('その視聴タブの main frame へたずね、ニコ生版の答えの形にする', async () => {
    const send = vi.fn(async () => ({ ok: true, mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }));
    const res = await requestWatchFrameCapture(send, 42, 'lv123');
    expect(send).toHaveBeenCalledWith(42, { type: WATCH_FRAME_CAPTURE_IN_PAGE }, { frameId: 0 });
    expect(res).toEqual({ ok: true, dataUrl: 'data:image/png;base64,AAAA', mime: 'image/png', liveId: 'lv123' });
  });
  it('ページが理由を返したら、その理由(横の欄の日本語に変わる)', async () => {
    const res = await requestWatchFrameCapture(async () => ({ ok: false, errorCode: 'tainted_canvas' }), 1, 'lv1');
    expect(res).toEqual({ ok: false, errorCode: 'tainted_canvas' });
  });
  it('答える content script が無い(拡張を入れる前のタブ)ときは capture_failed で、投げない', async () => {
    const res = await requestWatchFrameCapture(async () => { throw new Error('Receiving end does not exist.'); }, 1, 'lv1');
    expect(res).toEqual({ ok: false, errorCode: 'capture_failed' });
  });
  it('画像でない dataUrl は成功にしない', async () => {
    const res = await requestWatchFrameCapture(async () => ({ ok: true, dataUrl: 'javascript:1' }), 1, 'lv1');
    expect(res.ok).toBe(false);
  });
});

describe('installWatchFrameCaptureListener(視聴ページの答え口)', () => {
  it('1回だけ付け、自分の問い合わせにだけ答える', async () => {
    /** @type {any[]} */
    const listeners = [];
    const runtime = { onMessage: { addListener: (fn) => listeners.push(fn) } };
    const root = {};
    expect(installWatchFrameCaptureListener({ runtime, doc: document, root })).toBe(true);
    expect(installWatchFrameCaptureListener({ runtime, doc: document, root })).toBe(false);
    expect(listeners.length).toBe(1);
    expect(listeners[0]({ type: 'YT_CAPTURE_FRAME_IN_PAGE' }, {}, () => {})).toBeUndefined();
    document.body.innerHTML = '';
    const got = await new Promise((resolve) => {
      expect(listeners[0]({ type: WATCH_FRAME_CAPTURE_IN_PAGE }, {}, resolve)).toBe(true);
    });
    expect(got).toEqual({ ok: false, errorCode: 'no_video' });
  });
  it('動画が無いページは no_video', async () => {
    document.body.innerHTML = '<div>no player</div>';
    expect(await captureWatchFrame(document)).toEqual({ ok: false, errorCode: 'no_video' });
  });
});

describe('配線(どのサービスでも答え口がある)', () => {
  it('横の欄の shim は YouTube 以外のタブを YT_CAPTURE_FRAME(youtube.com だけを探す)へ流さない', () => {
    const src = read('extension-youtube/src/ytNicoShim.js');
    const i = src.indexOf("if (type === 'NLS_CAPTURE_SCREENSHOT')");
    const block = src.slice(i, src.indexOf("if (type === 'NLS_EXPORT_INTERCEPT_CACHE')", i));
    const direct = block.indexOf('requestWatchFrameCapture(realSendMessage, tabId');
    expect(direct).toBeGreaterThan(0);
    expect(block.indexOf('!isYtWatchLikeUrl(')).toBeGreaterThan(0);
    expect(direct).toBeLessThan(block.indexOf("type: 'YT_CAPTURE_FRAME'"));
  });
  it('yt-page-boot(Twitch・Kick・SHOWROOM・ミクチャ・ふわっち・TikTok・ABEMA)とツイキャスの content script が答え口を付ける', () => {
    const boot = read('src/extension/yt-page-boot.js');
    expect(boot).toContain('installWatchFrameCaptureListener()');
    expect(boot).toMatch(/youtube\\\.com\$\/i\.test\(String\(location\.hostname/);
    expect(read('extension-youtube/src/tc-content-entry.js')).toContain('installWatchFrameCaptureListener();');
    const manifest = JSON.parse(read('extension/manifest.json'));
    const hostsWith = (file) => manifest.content_scripts.filter((c) => c.js.includes(file)).flatMap((c) => c.matches).join(' ');
    const covered = `${hostsWith('dist/yt-page-boot.js')} ${hostsWith('dist/yt-tc-content.js')}`;
    for (const host of ['twitch.tv', 'kick.com', 'twitcasting.tv', 'showroom-live.com', 'mixch.tv', 'whowatch.tv', 'tiktok.com', 'abema.tv']) {
      expect(covered).toContain(host);
    }
  });
});

describe('YouTube のスクショ(ショート)', () => {
  it('空の video(0×0)でなく、映っている video を選ぶ', () => {
    const lib = read('src/lib/platform/ytFrameCapture.js');
    expect(lib).toContain('ytd-reel-video-renderer video');
    expect(lib).toContain('v.videoWidth > 0');
    expect(lib).toContain('!v.paused');
    const src = read('extension-youtube/src/content-chat-entry.js');
    const body = src.slice(src.indexOf("msg.type !== 'YT_CAPTURE_FRAME_IN_PAGE'"), src.indexOf('function setupLeaderboardReader'));
    expect(body).toContain('captureYtFrameInPage(');
  });
});
