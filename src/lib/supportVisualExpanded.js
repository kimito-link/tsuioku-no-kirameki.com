/**
 * 応援ビジュアル（アイコン列・グリッド・診断）の開閉を storage に保存するときの正規化。
 * 明示的な true/false のみをユーザー設定として扱い、それ以外は inline か否かで既定を返す。
 */

/** @param {unknown} raw @param {{ inlineMode?: boolean }} [opts] */
export function normalizeSupportVisualExpanded(raw, opts = {}) {
  const inlineMode = opts.inlineMode === true;
  if (raw === true) return true;
  if (raw === false) return false;
  return inlineMode;
}

/** ユーザーが <summary> を押してから toggle が届くまでの猶予(toggle は押した後に非同期で届く) */
export const SUPPORT_VISUAL_USER_TOGGLE_MS = 1500;

/**
 * v0.1.2317: <details> の開閉が「ユーザーが <summary> を押した」ものかを見分ける。
 *   横の欄は、保存してあった「開いている」を戻すとき(プログラムの open=true)にも toggle が届く。
 *   toggle は非同期なので、戻すときの抑止フラグはもう下りていて、開いた欄まで下へスクロールしていた
 *   (横の欄が 2,000〜4,800px 下で開く・最初の scrollTop=0 と競争)。押したときだけ true にする。
 *   キーボード(Enter/Space)でも <summary> には click が来る。
 * @param {{ querySelector?: Function } | null | undefined} details
 * @param {() => number} [now]
 * @returns {() => boolean} 直前の toggle がユーザーの操作なら true
 */
export function trackSummaryUserToggle(details, now = () => Date.now()) {
  let at = -Infinity;
  const summary = details && typeof details.querySelector === 'function' ? details.querySelector(':scope > summary') : null;
  if (summary && typeof summary.addEventListener === 'function') summary.addEventListener('click', () => { at = now(); });
  return () => now() - at < SUPPORT_VISUAL_USER_TOGGLE_MS;
}
