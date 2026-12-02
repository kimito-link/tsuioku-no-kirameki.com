import { describe, it, expect } from 'vitest';
import { pickYtCaptureVideo, captureYtFrameInPage } from './ytFrameCapture.js';

/** @param {Partial<{ videoWidth: number, videoHeight: number, paused: boolean, w: number, h: number }>} o */
const vid = (o = {}) => ({
  videoWidth: o.videoWidth ?? 0,
  videoHeight: o.videoHeight ?? 0,
  paused: o.paused ?? false,
  currentTime: 12,
  getBoundingClientRect: () => ({ left: 10, top: 20, width: o.w ?? 0, height: o.h ?? 0 }),
});

describe('pickYtCaptureVideo', () => {
  it('映っている再生中を先に選ぶ(空の 0×0 は選ばない)', () => {
    const empty = vid();
    const paused = vid({ videoWidth: 640, videoHeight: 360, paused: true });
    const playing = vid({ videoWidth: 1280, videoHeight: 720 });
    expect(pickYtCaptureVideo([empty, paused, playing])).toBe(playing);
    expect(pickYtCaptureVideo([empty, paused])).toBe(paused);
  });
  it('どれも 0×0 のときは、見えている一番大きい枠(撮る準備の待ち・タブ画面の切り出し用)', () => {
    const small = vid({ w: 10, h: 10 });
    const big = vid({ w: 800, h: 450 });
    expect(pickYtCaptureVideo([small, big])).toBe(big);
    expect(pickYtCaptureVideo([])).toBeNull();
  });
});

describe('captureYtFrameInPage', () => {
  /** @param {any[]} videos */
  const docOf = (videos) => ({
    querySelectorAll: () => videos,
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => 'data:image/png;base64,AAAA',
    }),
    defaultView: { devicePixelRatio: 2 },
  });
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async (/** @type {number} */ ms) => { t += ms; } };
  };

  it('映っている video があればすぐ撮る', async () => {
    const res = await captureYtFrameInPage({ doc: /** @type {any} */ (docOf([vid({ videoWidth: 640, videoHeight: 360 })])), ...clock() });
    expect(res).toMatchObject({ ok: true, dataUrl: 'data:image/png;base64,AAAA' });
  });
  it('0×0 のあと映像が出たら、待って撮れる(開いた直後・広告の切り替わり)', async () => {
    const v = vid({ w: 800, h: 450 });
    const c = clock();
    const sleep = async (/** @type {number} */ ms) => {
      await c.sleep(ms);
      if (c.now() >= 600) { v.videoWidth = 1280; v.videoHeight = 720; }
    };
    const res = await captureYtFrameInPage({ doc: /** @type {any} */ (docOf([v])), now: c.now, sleep });
    expect(res.ok).toBe(true);
  });
  it('待っても 0×0 なら not_ready(no-video ではない)を返す', async () => {
    const res = await captureYtFrameInPage({ doc: /** @type {any} */ (docOf([vid({ w: 800, h: 450 })])), ...clock() });
    expect(res).toEqual({ ok: false, reason: 'not_ready', errorCode: 'not_ready' });
  });
  it('video が1つも無ければ no_video(ハイフンなし)', async () => {
    const res = await captureYtFrameInPage({ doc: /** @type {any} */ (docOf([])), ...clock() });
    expect(res).toMatchObject({ ok: false, reason: 'no_video', errorCode: 'no_video' });
  });
  it('ブラウザの制限(SecurityError)は tainted_canvas', async () => {
    const doc = docOf([vid({ videoWidth: 640, videoHeight: 360, w: 640, h: 360 })]);
    doc.createElement = () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => { const e = new Error('Tainted canvases may not be exported.'); e.name = 'SecurityError'; throw e; },
    });
    const res = await captureYtFrameInPage({ doc: /** @type {any} */ (doc), ...clock() });
    expect(res).toMatchObject({ ok: false, errorCode: 'tainted_canvas' });
  });
});
