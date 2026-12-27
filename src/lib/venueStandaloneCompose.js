/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】切り離した別ウィンドウの会場(venue.html / yt-venue.html)にコメント入力欄を出すかの判定と結果文言の整形
 * 【この箱に入らないもの】DOM 操作・chrome.* の送信・ストレージ読み書き
 */
import { vodIdentityFromPageKey } from './videoWatch/vodWatchUrl.js';
import { canPostVideoComment } from './videoWatch/videoCommentPost.js';

/**
 * OBS キャプチャ用の別ウィンドウか(venueBar.js と同じ判定)。
 * @param {unknown} search location.search または URLSearchParams 文字列
 * @param {unknown} [windowName] window.name
 * @returns {boolean}
 */
export function isObsCaptureWindow(search, windowName = '') {
  return String(windowName || '').includes('OBS') || String(search || '').includes('obs=');
}

/**
 * 別ウィンドウの対象キー(配信キーまたは動画の鍵)がコメント送信に対応しているか。
 * ライブ配信は全サービス対応。動画・録画は公式コメント欄があるサービスだけ対応(canPostVideoComment が正本)。
 * @param {unknown} streamKey
 * @returns {boolean}
 */
export function canPostStandaloneStreamKey(streamKey) {
  const key = String(streamKey || '').trim();
  if (!key) return true;
  const vod = vodIdentityFromPageKey(key);
  return !vod || canPostVideoComment(vod.platform);
}

/**
 * 別ウィンドウの会場にコメント入力欄を出すか。
 * - OBS キャプチャ用ウィンドウ(?obs= または window.name に OBS)には出さない
 * - 開き元から明示的に入力欄なし(?nocompose=1)が渡されたときは出さない
 * - 動画・録画キーが分かっている場合は canPostStandaloneStreamKey で判定する
 * @param {URLSearchParams | string | null | undefined} searchParams
 * @param {unknown} [windowName]
 * @param {unknown} [streamKey]
 * @returns {boolean}
 */
export function shouldShowStandaloneCompose(searchParams, windowName = '', streamKey = '') {
  const sp = searchParams instanceof URLSearchParams ? searchParams : new URLSearchParams(String(searchParams || ''));
  if (isObsCaptureWindow(sp.toString(), windowName)) return false;
  if (sp.get('nocompose') === '1') return false;
  const key = String(streamKey || sp.get('vid') || '').trim();
  return canPostStandaloneStreamKey(key);
}

/**
 * ニコ生別ウィンドウから postCommentToLiveTab で送った結果を、利用者向けの分かりやすい文言に整える。
 * @param {{ ok?: boolean, error?: unknown } | null | undefined} res
 * @returns {{ ok: boolean, error: string }}
 */
export function formatStandaloneNicoPostResult(res) {
  if (res && res.ok === true) return { ok: true, error: '' };
  const err = String(res?.error || '').trim();
  if (!err || err === 'watchタブが見つかりません。') {
    return { ok: false, error: 'この配信のニコ生タブが見つかりません。視聴ページを開いてください。' };
  }
  return { ok: false, error: err };
}
