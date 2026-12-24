// videoBoardScrollAnchor.js — 動画ボード(#nlsb-viewer-behavior-board)や「▼ 続きを見る」の追記で
// 上のコメント一覧の高さが伸びたとき、下の「この動画のデータ」「詳しい状況」を見ている利用者の
// スクロール位置が押し出されないよう scrollTop を伸びた分だけ進める。
import { isNlMainNearBottom } from '../../lib/nlMainScrollReveal.js';

/**
 * @param {Element | null | undefined} el
 * @returns {HTMLElement | null}
 */
export function findPrimaryScroller(el) {
  const doc = el?.ownerDocument;
  const primary = doc?.getElementById?.('nlPopupPrimary');
  if (primary && primary.scrollHeight > primary.clientHeight + 2) return primary;
  let cur = el?.parentElement;
  while (cur) {
    if (cur.scrollHeight > cur.clientHeight + 2) return cur;
    cur = cur.parentElement;
  }
  return primary || null;
}

/**
 * 利用者が「▼ 続きを見る」より下（この動画のデータ・詳しい状況）を見ているか。
 * @param {HTMLElement | null} scroller
 * @param {Element | null | undefined} host
 * @returns {boolean}
 */
export function shouldAnchorBelowVideoVenue(scroller, host) {
  if (!scroller) return false;
  const top = Number(scroller.scrollTop) || 0;
  const sh = Number(scroller.scrollHeight) || 0;
  const ch = Number(scroller.clientHeight) || 0;
  // いちばん上は題名と件数を見ているところ。中身が少ないうちは最下部でもあるので、先に外す
  if (top <= 0 || sh <= ch + 2) return false;
  if (isNlMainNearBottom({ scrollTop: top, scrollHeight: sh, clientHeight: ch })) return true;
  const more = host?.querySelector?.('.nlsb-nvv__more');
  if (more && typeof more.getBoundingClientRect === 'function' && typeof scroller.getBoundingClientRect === 'function') {
    const mr = more.getBoundingClientRect();
    const sr = scroller.getBoundingClientRect();
    if (sr.height > 0 && mr.bottom < sr.top + sr.height * 0.5) return true;
  }
  return false;
}

/**
 * DOM 更新の前後で scroller.scrollHeight の差分を測り、下側を見ているなら scrollTop を同量だけ進める。
 * @template T
 * @param {Element | null | undefined} host
 * @param {() => T} mutate
 * @returns {T}
 */
export function withVideoBoardScrollAnchor(host, mutate) {
  const scroller = findPrimaryScroller(host);
  const anchor = shouldAnchorBelowVideoVenue(scroller, host);
  const beforeH = scroller ? Number(scroller.scrollHeight) || 0 : 0;
  const beforeTop = scroller ? Number(scroller.scrollTop) || 0 : 0;
  const res = mutate();
  if (anchor && scroller) {
    const afterH = Number(scroller.scrollHeight) || 0;
    const delta = afterH - beforeH;
    if (delta !== 0) {
      scroller.scrollTop = Math.max(0, beforeTop + delta);
    }
  }
  return res;
}
