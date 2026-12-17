/**
 * 横の欄(POP)をキーボードで上下できるようにする。
 * .nl-main だけが縦にスクロールし、html/body は overflow:hidden。
 * キーは焦点のある要素から届くので、焦点が body にあると PageDown などがどこもスクロールしない。
 * 入力欄・選択欄・自分でキーを使う部品の上では横取りしない。
 */
import { POP_KEY_SCROLL_MESSAGE, POP_POINTER_OVER_MESSAGE } from '../../lib/popScrollKeyForward.js';

const SCROLL_KEYS = new Set(['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp']);

/** @param {EventTarget|null} t */
export function popKeyScrollAllowedTarget(t) {
  if (!(t instanceof Element)) return true;
  if (t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="listbox"], [role="menu"], [role="slider"], [role="tablist"]')) return false;
  return true;
}

/**
 * @param {string} key
 * @param {{ scrollTop: number, scrollHeight: number, clientHeight: number }} m
 * @returns {number|null} 次の scrollTop。扱わないキーは null。
 */
export function nextPopScrollTopForKey(key, m) {
  const max = Math.max(0, (Number(m.scrollHeight) || 0) - (Number(m.clientHeight) || 0));
  const top = Number(m.scrollTop) || 0;
  const page = Math.max(40, Math.round((Number(m.clientHeight) || 0) * 0.9));
  const line = 40;
  let next;
  if (key === 'PageDown') next = top + page;
  else if (key === 'PageUp') next = top - page;
  else if (key === 'Home') next = 0;
  else if (key === 'End') next = max;
  else if (key === 'ArrowDown') next = top + line;
  else if (key === 'ArrowUp') next = top - line;
  else return null;
  return Math.max(0, Math.min(max, next));
}

/** .nl-main をキーの分だけ動かす。動かせたら true。 @param {Document} doc @param {string} key @param {EventTarget|null} target */
function scrollPopForKey(doc, key, target) {
    const main = /** @type {HTMLElement|null} */ (doc.querySelector('.nl-main'));
    if (!main || main.scrollHeight <= main.clientHeight + 2) return false;
    // 焦点の中に、まだその向きへ動ける内側のスクロール欄があればそちらに任せる。
    let el = target instanceof Element ? target : null;
    while (el && el !== main) {
      if (el.scrollHeight > el.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return false;
      el = el.parentElement;
    }
    const next = nextPopScrollTopForKey(key, main);
    if (next == null) return false;
    main.scrollTop = next;
    return true;
}

/** @param {Document} doc */
export function wirePopKeyboardScroll(doc = document) {
  if (doc.documentElement.hasAttribute('data-nl-pop-keys')) return;
  doc.documentElement.setAttribute('data-nl-pop-keys', '1');
  doc.addEventListener('keydown', (e) => {
    if (!SCROLL_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.defaultPrevented) return;
    if (!popKeyScrollAllowedTarget(e.target)) return;
    if (scrollPopForKey(doc, e.key, e.target)) e.preventDefault();
  });
  // サイドパネルの外側・視聴ページのページ内パネル転送(popScrollKeyForwarders)からの合図。
  const win = doc.defaultView;
  if (win && win.parent !== win) {
    win.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || typeof d !== 'object' || d.type !== POP_KEY_SCROLL_MESSAGE || typeof d.key !== 'string') return;
      if (e.source !== win.parent) return;
      if (!popKeyScrollAllowedTarget(doc.activeElement)) return;
      scrollPopForKey(doc, d.key, doc.activeElement);
    });
    // ページ内パネル: ポインタが乗った/外れたことを視聴ページへ知らせる(popScrollKeyForwarders)。
    if (/[?&]inline=1/.test(win.location.search) && !/[?&]dock=/.test(win.location.search)) {
      const tell = (/** @type {boolean} */ over) => {
        try { win.parent.postMessage({ type: POP_POINTER_OVER_MESSAGE, over }, '*'); } catch { /* no-op */ }
      };
      doc.documentElement.addEventListener('pointerenter', () => tell(true));
      doc.documentElement.addEventListener('pointerleave', () => tell(false));
    }
  }
}
