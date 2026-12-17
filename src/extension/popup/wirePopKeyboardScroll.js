/**
 * 横の欄(POP)をキーボードで上下できるようにする。
 * .nl-main だけが縦にスクロールし、html/body は overflow:hidden。
 * キーは焦点のある要素から届くので、焦点が body にあると PageDown などがどこもスクロールしない。
 * 入力欄・選択欄・自分でキーを使う部品の上では横取りしない。
 */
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

/** @param {Document} doc */
export function wirePopKeyboardScroll(doc = document) {
  if (doc.documentElement.hasAttribute('data-nl-pop-keys')) return;
  doc.documentElement.setAttribute('data-nl-pop-keys', '1');
  doc.addEventListener('keydown', (e) => {
    if (!SCROLL_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.defaultPrevented) return;
    if (!popKeyScrollAllowedTarget(e.target)) return;
    const main = /** @type {HTMLElement|null} */ (doc.querySelector('.nl-main'));
    if (!main || main.scrollHeight <= main.clientHeight + 2) return;
    // 焦点の中に、まだその向きへ動ける内側のスクロール欄があればそちらに任せる。
    let el = e.target instanceof Element ? e.target : null;
    while (el && el !== main) {
      if (el.scrollHeight > el.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return;
      el = el.parentElement;
    }
    const next = nextPopScrollTopForKey(e.key, main);
    if (next == null) return;
    e.preventDefault();
    main.scrollTop = next;
  });
}
