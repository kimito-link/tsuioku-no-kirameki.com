/**
 * 【層】L2 ページの物を探す層(渡された doc を読むだけ・通信・storage なし)
 * 【この箱に入るもの】Instagram のリール(/reels/<コード>/)で、コメント欄を開くボタンを探すこと
 * 【書けるstorageキー】なし
 */

const COMMENT_ICON = 'svg[aria-label="コメント"], svg[aria-label="Comment"]';

/**
 * いま見えているリールのコメントボタン。前後のリールのボタンも同じページにあるので、画面のまん中に一番近い物を選ぶ。
 * @param {Document} doc
 * @returns {HTMLElement | null}
 */
export function igReelCommentButton(doc) {
  const height = doc.defaultView?.innerHeight || 0;
  let best = null;
  let bestGap = Infinity;
  for (const svg of doc.querySelectorAll(COMMENT_ICON)) {
    const button = /** @type {HTMLElement | null} */ (svg.closest('button, [role="button"]'));
    if (!button) continue;
    const r = button.getBoundingClientRect();
    if (r.width === 0 || r.bottom <= 0 || r.top >= height) continue;
    const gap = Math.abs((r.top + r.bottom) / 2 - height / 2);
    if (gap < bestGap) [best, bestGap] = [button, gap];
  }
  return best;
}
