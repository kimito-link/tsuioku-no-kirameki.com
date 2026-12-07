/**
 * 会場の席の箱(.nlsb-seating)の背景の濃さを、下に映像があるかで付け外しする(判定は src/lib/venueSeatingBackdrop.js)。
 *   venueBar.js は行数の上限があるので、DOM を読む部分はここに置く。
 */
import { seatingNeedsSolidBackdrop } from '../lib/venueSeatingBackdrop.js';

export const SEATING_BACKDROP_CSS = `
  .nlsb-seating.nlsb-seating--solid {
    background: rgb(9 13 19 / 92%);
  }`;

/**
 * 画面に見えている一番大きい映像。
 * @param {Element[]} [nodes] 候補(別窓は中央の埋め込み)。省略時はページの video 全部
 * @returns {Element | null}
 */
export function largestVisibleVideo(nodes) {
  const list = nodes || Array.from(document.querySelectorAll('video'));
  const area = (/** @type {Element} */ v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  return list.filter((v) => { const r = v.getBoundingClientRect(); return r.width > 0 && r.bottom > 0; }).sort((a, b) => area(b) - area(a))[0] || null;
}

/**
 * 席の箱の下が映像でなくページの文字なら濃い背景にする(文字が透けて残像に見えるのを防ぐ)。
 * @param {HTMLElement} seating
 * @param {boolean} active 会場が開いていて、放送ページの中に出ているとき
 */
export function syncSeatingBackdrop(seating, active) {
  if (!active) return;
  const videoEl = largestVisibleVideo();
  seating.classList.toggle('nlsb-seating--solid', seatingNeedsSolidBackdrop(seating.getBoundingClientRect(), videoEl ? videoEl.getBoundingClientRect() : null));
}
