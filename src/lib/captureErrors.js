/**
 * captureErrors.js — 「📷 スクショ」が撮れなかったときの理由コードの決まりと、利用者に出す日本語。
 *
 *   以前は YouTube の入口が 'no-video'(ハイフン)、横の欄の文言表が 'no_video'(アンダースコア)と書き分けていて、
 *   どれも表に当たらず「キャプチャに失敗しました。」としか出なかった。コードは小文字のアンダースコアに1本化し、
 *   入口ごとの書き方の違い(no-video / no-tab / SecurityError など)はここで同じコードに直す。
 *   純粋関数だけ(DOM・chrome は触らない)。
 */

/** 理由コード(これ以外は 'capture_failed' に寄せる) */
export const CAPTURE_ERROR_CODES = Object.freeze([
  'not_watch',
  'no_video',
  'no_tab',
  'not_ready',
  'tainted_canvas',
  'capture_failed',
]);

/**
 * どの入口の書き方でも、決まったコードにそろえる。
 * @param {unknown} raw 'no-video' / 'no_video' / 'no-tab' / 'SecurityError: …' / Error など
 * @returns {string}
 */
export function normalizeCaptureErrorCode(raw) {
  const o = /** @type {any} */ (raw && typeof raw === 'object' ? raw : null);
  const s = String(o ? `${o.name || ''} ${o.message || ''}` : raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!s) return 'capture_failed';
  if (CAPTURE_ERROR_CODES.includes(s)) return s;
  if (s === 'no_canvas') return 'capture_failed';
  if (/securityerror|tainted/.test(s)) return 'tainted_canvas';
  if (/no_?video|video_not_found/.test(s)) return 'no_video';
  if (/no_?tab|receiving_end_does_not_exist|could_not_establish_connection/.test(s)) return 'no_tab';
  if (/not_?ready|have_nothing/.test(s)) return 'not_ready';
  return 'capture_failed';
}

/**
 * 利用者に出す日本語(「何が起きたか」と「次に何をすればよいか」)。
 * @param {string | undefined} code どの書き方でもよい(normalizeCaptureErrorCode を通す)
 */
export function screenshotErrorMessage(code) {
  switch (normalizeCaptureErrorCode(code)) {
    case 'not_watch':
      return 'watchページのタブを開いた状態で試してください。';
    case 'no_video':
      return '動画プレイヤーが見つかりません。動画のページを開いて、再生が始まってから試してください。';
    case 'no_tab':
      return '動画のページと通信できません。そのタブを開いたまま、ページを読み込み直してからもう一度試してください。';
    case 'not_ready':
      return '動画の映像がまだ出ていません(広告中・読み込み中・配信の開始待ちなど)。映像が映ってからもう一度試してください。';
    case 'tainted_canvas':
      return 'ブラウザの制限でこの配信は直接キャプチャできません。';
    default:
      return 'キャプチャに失敗しました。もう一度試してください。';
  }
}
