/**
 * 埋め込みパネルのボタン列が画面の外に落ちたとき、画面下へ戻す判定。
 * content-entry の描画から切り出した。DOM の読み方だけを受け取り、配置の決定はここで行う。
 */

/**
 * パネル上端のボタン列（読み上げ・マーケ）が画面に残るために必要な高さ。
 * これより上端が下だと、スクロールしない視聴ページでは押せない。
 */
export const INLINE_PANEL_TOOLBAR_VISIBLE_PX = 48;

/**
 * 埋め込みパネルの上端がビューポートの下に出て、読み上げとマーケのボタンに届かないか。
 * 横付きがページ構造で下に落ち、挿入点が画面の下にあるときに true。
 * 画面内にボタン列が見えていれば false（今の下付き・横付きを崩さない）。
 * @param {{ panelTop?: unknown, viewportHeight?: unknown, minVisiblePx?: unknown }} [p]
 * @returns {boolean}
 */
export function inlinePanelToolbarOffscreen(p = {}) {
  const top = Number(p.panelTop);
  const vh = Number(p.viewportHeight);
  const asked = Number(p.minVisiblePx);
  const minVisible = Number.isFinite(asked) && asked > 0 ? asked : INLINE_PANEL_TOOLBAR_VISIBLE_PX;
  if (!Number.isFinite(top) || !Number.isFinite(vh) || vh <= 0) return false;
  return top > vh - minVisible;
}

/** 右下の「会場モード」（bottom 20px・高さ 44px）の上に空ける幅。20+44+12。 */
export const INLINE_PANEL_VENUE_CLEAR_PX = 76;

/**
 * 画面下固定の bottom。オフセットが無いときは従来どおりセーフエリアだけ。
 * @param {unknown} bottomOffsetPx
 * @returns {string}
 */
export function dockHostBottomCss(bottomOffsetPx) {
  const n = Number(bottomOffsetPx);
  const px = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  return px
    ? `calc(${px}px + env(safe-area-inset-bottom, 0px))`
    : 'env(safe-area-inset-bottom, 0px)';
}

/**
 * 横付きがページ構造で下に落ち、読み上げとマーケが画面の外なら true。
 * 挿入点の矩形で見る（host が display:none のあいだ自身の矩形は 0）。
 * 会場を開いているあいだ、矩形が取れないとき、画面内に収まっているときは false。
 * @param {{
 *   beside?: boolean,
 *   insertAfter?: { getBoundingClientRect?: () => { top?: number, bottom?: number } } | null,
 *   bodyFallback?: boolean,
 *   scrollHeight?: unknown,
 *   venueOpen?: boolean,
 *   viewportHeight?: unknown,
 * }} [p]
 * @returns {boolean}
 */
export function shouldRescueAnchoredToolbar(p = {}) {
  if (p.venueOpen) return false;
  let top = NaN;
  try {
    const el = p.insertAfter;
    const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    if (p.beside && rect) top = Number(rect.top);
    else if (rect) top = Number(rect.bottom);
    else if (p.bodyFallback) top = Number(p.scrollHeight);
  } catch {
    top = NaN;
  }
  return inlinePanelToolbarOffscreen({ panelTop: top, viewportHeight: p.viewportHeight });
}
