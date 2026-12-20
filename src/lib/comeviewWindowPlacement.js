// comeviewWindowPlacement.js — 会場の「コメビュ」で開く別窓の位置と高さ。
// 2026-12-17 りんく: コメビュを出しているあいだも会場の下の操作を押せるように。
//   既定の位置だと窓の真ん中あたりに出て、会場の下の操作の列に重なることがあった。
//   → 開いた元の窓の右上に寄せ、下の会場の操作の段(入力欄まで)の高さぶんを空けて収める。

/** 会場の下の操作の列と発言欄と余白のぶん(px)。 */
export const COMEVIEW_BOTTOM_RESERVE_PX = 190;
const MIN_HEIGHT = 320;

/**
 * @param {{ left?: number, top?: number, width?: number, height?: number } | null | undefined} parent 開いた元のブラウザ窓
 * @param {{ width?: number, height?: number }} [size] 今までの大きさ
 * @returns {{ width: number, height: number, left?: number, top?: number }}
 */
export function comeviewWindowPlacement(parent, size = {}) {
  const width = size.width || 400;
  const height = size.height || 640;
  const pw = Number(parent && parent.width);
  const ph = Number(parent && parent.height);
  if (!(pw > 0 && ph > 0)) return { width, height };
  const pl = Number(parent && parent.left) || 0;
  const pt = Number(parent && parent.top) || 0;
  const w = Math.min(width, pw);
  const h = Math.max(Math.min(height, MIN_HEIGHT), Math.min(height, ph - COMEVIEW_BOTTOM_RESERVE_PX));
  return {
    width: Math.round(w),
    height: Math.round(h),
    left: Math.round(pl + pw - w),
    top: Math.round(Math.max(0, pt))
  };
}
