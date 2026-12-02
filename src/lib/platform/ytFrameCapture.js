/**
 * ytFrameCapture.js — YouTube 視聴ページの「📷 スクショ」の、動画の選び方・待ち方・タブ画面の切り出しの決まり。
 *
 *   ・配信やショートでは、前後の動画の空の video(0×0)が先に見つかったり、開いた直後・広告の切り替わり・配信の開始待ちで
 *     videoWidth がまだ 0 だったりする。すぐ失敗にせず、映っている video を選び、無ければ短く待つ。
 *   ・それでも取れないときは、理由コード(not_ready など)を返し、利用者に日本語の理由と次の一手を出す(captureErrors.js)。
 *     タブの画面を撮る道(captureVisibleTab)は <all_urls> か activeTab が要り、横の欄のボタンでは activeTab が付かないので使わない。
 *   DOM は引数で受ける。新しい Observer・常駐タイマーは足さない(待つのは「撮って」と言われた間だけ)。
 */
import { normalizeCaptureErrorCode } from '../captureErrors.js';

/** 映像が出るのを待つ上限(ミリ秒)と見る間隔 */
export const YT_CAPTURE_WAIT_MS = 2000;
export const YT_CAPTURE_POLL_MS = 150;

/** 動画の候補を集める CSS(ショートの中・ミニプレイヤー・どれでもない video まで) */
export const YT_CAPTURE_VIDEO_SELECTOR =
  '#movie_player video.html5-main-video, video.html5-main-video, #movie_player video, ytd-reel-video-renderer video, video';

/**
 * 候補から撮る video を選ぶ。映っている(videoWidth>0)再生中 → 映っている → 見えている最大の枠 → 先頭、の順。
 * @template {{ videoWidth: number, paused?: boolean, getBoundingClientRect?: () => { width: number, height: number } }} V
 * @param {ArrayLike<V>} list
 * @returns {V | null}
 */
export function pickYtCaptureVideo(list) {
  const cands = Array.from(list || []);
  const shown = cands.filter((v) => v && v.videoWidth > 0);
  const playing = shown.find((v) => !v.paused);
  if (playing) return playing;
  if (shown[0]) return shown[0];
  const area = (/** @type {V} */ v) => {
    try {
      const r = v.getBoundingClientRect?.();
      return r ? r.width * r.height : 0;
    } catch {
      return 0;
    }
  };
  let best = null;
  let bestArea = 0;
  for (const v of cands) {
    const a = area(v);
    if (a > bestArea) {
      best = v;
      bestArea = a;
    }
  }
  return best || cands[0] || null;
}

/**
 * 視聴ページで動画の今のコマを PNG にする。映像がまだ 0×0 なら短く待つ。
 *   失敗したときは { ok:false, reason, errorCode }(コードは captureErrors.js の決まり)。
 * @param {{ doc: Document, sleep?: (ms: number) => Promise<void>, now?: () => number, waitMs?: number, pollMs?: number }} env
 * @returns {Promise<{ ok: true, dataUrl: string, currentTime: number } | { ok: false, reason: string, errorCode: string }>}
 */
export async function captureYtFrameInPage(env) {
  const doc = env.doc;
  const sleep = env.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const now = env.now || (() => Date.now());
  const waitMs = env.waitMs ?? YT_CAPTURE_WAIT_MS;
  const pollMs = env.pollMs ?? YT_CAPTURE_POLL_MS;
  const pick = () => pickYtCaptureVideo(/** @type {HTMLVideoElement[]} */ ([...doc.querySelectorAll(YT_CAPTURE_VIDEO_SELECTOR)]));
  /** @param {string} code */
  const fail = (code) => ({ ok: /** @type {const} */ (false), reason: code, errorCode: code });
  let video = pick();
  const deadline = now() + waitMs;
  while (!(video && video.videoWidth) && now() < deadline) {
    await sleep(pollMs);
    video = pick();
  }
  if (!video) return fail('no_video');
  if (!video.videoWidth || !video.videoHeight) return fail('not_ready');
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fail('capture_failed');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl.startsWith('data:image/png')) return fail('capture_failed');
    return { ok: true, dataUrl, currentTime: video.currentTime };
  } catch (e) {
    return fail(normalizeCaptureErrorCode(e));
  }
}
