/**
 * watchFrameCapture.js — v0.1.2317: 横の欄の「📷 スクショ」を、YouTube・ニコ生以外の配信ページでも使えるようにする。
 *   (Twitch・Kick・ツイキャス・SHOWROOM・ミクチャ・ふわっち・ABEMA・TikTok)
 *   以前は YouTube の道(YT_CAPTURE_FRAME = youtube.com のタブだけを探す)へ流していたので、ほかのサービスでは
 *   いつも「キャプチャに失敗しました。」だった。
 *   撮り方はニコ生と同じ(src/lib/videoCapture.js の「いちばん大きく見えている video を PNG にする」)。
 *   横の欄 → その視聴タブ(frameId 0)へ直接たずねる。新しい Observer・タイマー・通信は足さない。
 *
 * DOM は引数の doc だけを触る(platform/ は src/lib 直下の純粋性検査の対象外)。
 */
import { pickLargestVisibleVideo, captureVideoToPngDataUrl } from '../videoCapture.js';

/** 視聴タブの content script が答える問い合わせ */
export const WATCH_FRAME_CAPTURE_IN_PAGE = 'NLS_CAPTURE_FRAME_IN_PAGE';

/**
 * 視聴ページの動画の今のコマを PNG にする(ニコ生の content script と同じ撮り方)。
 * @param {Document} doc
 * @returns {Promise<{ ok: true, mime: string, dataUrl: string } | { ok: false, errorCode: string }>}
 */
export async function captureWatchFrame(doc) {
  try {
    const video = pickLargestVisibleVideo(doc);
    if (!video) return { ok: false, errorCode: 'no_video' };
    return await captureVideoToPngDataUrl(video);
  } catch {
    return { ok: false, errorCode: 'capture_failed' };
  }
}

/**
 * 視聴ページ(content script)に、横の欄からの「📷 スクショ」の問い合わせの答え口を1つだけ付ける。
 * @param {{ runtime?: any, doc?: Document, root?: any }} [deps]
 * @returns {boolean} 付けたら true(もう付いている・付けられないときは false)
 */
export function installWatchFrameCaptureListener(deps = {}) {
  const root = deps.root || globalThis;
  const runtime = deps.runtime || root?.chrome?.runtime;
  const doc = deps.doc || root?.document;
  if (!runtime?.onMessage?.addListener || !doc) return false;
  if (root.__nlWatchFrameCaptureInstalled) return false;
  root.__nlWatchFrameCaptureInstalled = true;
  try {
    runtime.onMessage.addListener((/** @type {any} */ msg, /** @type {any} */ _sender, /** @type {(r: any) => void} */ sendResponse) => {
      if (!msg || msg.type !== WATCH_FRAME_CAPTURE_IN_PAGE) return undefined;
      void captureWatchFrame(doc).then((res) => {
        try { sendResponse(res); } catch { /* 横の欄が閉じた */ }
      });
      return true;
    });
  } catch {
    return false; // context invalidated
  }
  return true;
}

/**
 * 横の欄の側: 視聴タブへたずねて、ニコ生版の「スクショ」の答えの形({ ok, dataUrl, liveId } / { ok:false, errorCode })にする。
 * @param {(tabId: number, message: any, options?: any) => Promise<any>} sendToTab 本物の chrome.tabs.sendMessage
 * @param {number} tabId
 * @param {string} liveId ファイル名に使う配信の id
 */
export async function requestWatchFrameCapture(sendToTab, tabId, liveId) {
  /** @type {any} */
  let res = null;
  try {
    res = await sendToTab(tabId, { type: WATCH_FRAME_CAPTURE_IN_PAGE }, { frameId: 0 });
  } catch {
    res = null; // そのタブに content script が無い(拡張を入れる前から開いていたタブなど)
  }
  if (res && res.ok === true && typeof res.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
    return { ok: true, dataUrl: res.dataUrl, mime: String(res.mime || 'image/png'), liveId: String(liveId || '') };
  }
  return { ok: false, errorCode: String(res?.errorCode || 'capture_failed') };
}
