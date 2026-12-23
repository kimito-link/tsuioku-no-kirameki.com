// venueOverlayHost.js — 会場の根(#nlsb-venue-root)を、ページ全体を覆える位置に保つ。
//   契約: html または body の直下。それ以外の箱（映像列など）に入ると、その箱に
//   transform / filter があると position:fixed が画面ではなくその箱基準になり、
//   映像の下や公式チャットの左にひな壇が重なる。
//   新しい監視は足さない。既存の見回り(venue-inline の sync)から呼び、ずれたら戻す。
// @layer L1 — 親を見て、必要なら documentElement へ移すだけ

import { appendPageUi } from './noPageTranslate.js';

export const VENUE_OVERLAY_ROOT_ID = 'nlsb-venue-root';

/**
 * 会場の根が、画面全体を覆える親の直下にいないか。
 * @param {Element | null | undefined} root
 * @param {Document | null | undefined} doc
 * @returns {boolean}
 */
export function venueOverlayHostNeedsReattach(root, doc) {
  if (!root || !doc || !doc.documentElement) return false;
  const parent = root.parentElement;
  if (!parent) return true;
  // 全画面の間は、全画面の要素の中に居ないと見えない(venueBar.js の relocateRootForFullscreen が入れる)
  if (doc.fullscreenElement?.contains(root)) return false;
  return parent !== doc.documentElement && parent !== doc.body;
}

/**
 * ずれていたら html 直下へ戻す（appendChild は移動）。すでに正しい位置なら触らない。
 * @param {Element | null | undefined} root
 * @param {Document | null | undefined} doc
 * @returns {boolean} 移したとき true
 */
export function reattachVenueOverlayHost(root, doc) {
  if (!root || !doc || !doc.documentElement) return false;
  if (!venueOverlayHostNeedsReattach(root, doc)) return false;
  try {
    appendPageUi(doc.documentElement, root);
    return true;
  } catch {
    return false;
  }
}
