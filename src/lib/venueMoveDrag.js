// venueMoveDrag.js — 会場の箱を上の持ち手で動かすときの位置の計算（純粋）。

/** これより動かしたら「つかんで動かした」とみなす */
export const VENUE_MOVE_THRESHOLD_PX = 4;
/** 画面のふちからこれだけは離す */
export const VENUE_MOVE_MARGIN_PX = 4;

/**
 * 覚えた位置を読む。数でなければ null。
 * @param {unknown} saved
 * @returns {{ dx: number, dy: number } | null}
 */
export function normalizeVenueMoveSaved(saved) {
  if (!saved || typeof saved !== 'object') return null;
  const dx = Number(/** @type {any} */ (saved).dx);
  const dy = Number(/** @type {any} */ (saved).dy);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return { dx: Math.round(dx), dy: Math.round(dy) };
}

/**
 * 動かした先が画面の外へ出ないように直す。
 * rect は今の位置（今の offset を当てたあとの見た目の箱）。
 * @param {{ dx: number, dy: number }} next
 * @param {{ left: number, top: number, width: number, height: number }} rect
 * @param {{ dx: number, dy: number }} offset
 * @param {{ width: number, height: number }} view
 */
export function clampVenueMove(next, rect, offset, view) {
  const m = VENUE_MOVE_MARGIN_PX;
  const dx0 = Number(next && next.dx) || 0;
  const dy0 = Number(next && next.dy) || 0;
  const cur = offset || { dx: 0, dy: 0 };
  let left = rect.left + (dx0 - (Number(cur.dx) || 0));
  let top = rect.top + (dy0 - (Number(cur.dy) || 0));
  let dx = dx0;
  let dy = dy0;
  const maxLeft = Math.max(m, view.width - m - rect.width);
  const maxTop = Math.max(m, view.height - m - rect.height);
  if (left > maxLeft) { dx -= left - maxLeft; left = maxLeft; }
  if (left < m) dx += m - left;
  if (top > maxTop) { dy -= top - maxTop; top = maxTop; }
  if (top < m) dy += m - top;
  return { dx: Math.round(dx), dy: Math.round(dy) };
}

const NO_MOVE_SELECTOR = 'a, button:not(.nlsb-move-grip), input, textarea, select, .nlsb-topbar-cell, .nlsb-topbar-list, .nlsb-topbar, .nl-story-userlane-cell';

/**
 * その場所から動かし始めてよいか。顔・リンク・ボタン（持ち手以外）からは始めない。
 * @param {EventTarget | null} target
 * @param {Element} handle
 */
export function isVenueMoveStart(target, handle) {
  if (!target || !(/** @type {any} */ (target).closest) || !handle) return false;
  const el = /** @type {Element} */ (target);
  if (!handle.contains(el)) return false;
  if (el.closest('.nlsb-move-grip')) return true;
  return !el.closest(NO_MOVE_SELECTOR);
}
