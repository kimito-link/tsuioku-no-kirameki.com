/**
 * 横の欄(POP)の外に焦点があるときのスクロールキーを、POP の中へ転送する決まり。
 * サイドパネルは外側の sidepanel.html に焦点があるとキーが中の popup へ届かず、
 * ページ内パネルは焦点がページにあるとキーがページを動かしてしまう。
 */
export const POP_KEY_SCROLL_MESSAGE = 'NLS_POP_KEY_SCROLL';
export const POP_POINTER_OVER_MESSAGE = 'NLS_POP_POINTER_OVER';
export const POP_SCROLL_KEYS = Object.freeze(['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp']);

/**
 * 転送してよいキーか。修飾キー付き・変換中・すでに使われたキーは転送しない。
 * @param {{ key?: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, isComposing?: boolean, defaultPrevented?: boolean }} e
 */
export function shouldForwardPopScrollKey(e) {
  if (!e || !POP_SCROLL_KEYS.includes(String(e.key))) return false;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return false;
  return true;
}

/**
 * 入力欄・選択欄など、キーを自分で使う部品の上では転送しない。
 * @param {EventTarget|null} t
 */
export function popScrollKeyTargetIsEditor(t) {
  if (!(t instanceof Element)) return false;
  return !!t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="listbox"], [role="menu"], [role="slider"], [role="tablist"], [role="textbox"], [role="combobox"]');
}
