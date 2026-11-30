// slateEditableInsert.js — Slate(contenteditable) へ、公式チャットと同じ経路で文字を入れる。
//   textContent の直接代入はしない。DOM だけ変わってプレースホルダが残ると、送信が空扱いになるため。
// @layer L2 — ページ上の入力欄へイベントを届けるだけ(権限・通信・タイマーなし)。

/**
 * プレースホルダ要素が、まだ見えているか。
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
export function slatePlaceholderIsVisible(el) {
  if (!el || typeof el.querySelectorAll !== 'function') return false;
  const scope = el.parentElement && el.parentElement !== el ? el.parentElement : el;
  /** @type {Element[]} */
  const nodes = [];
  const add = (/** @type {Element} */ root) => {
    for (const n of root.querySelectorAll('[data-slate-placeholder]')) nodes.push(n);
  };
  add(el);
  if (scope !== el) add(scope);
  const seen = new Set();
  for (const n of nodes) {
    if (seen.has(n)) continue;
    seen.add(n);
    if (isShown(n)) return true;
  }
  return false;
}

/**
 * @param {Element} n
 * @returns {boolean}
 */
function isShown(n) {
  if (n.hasAttribute('hidden')) return false;
  const styleAttr = String(n.getAttribute('style') || '');
  if (/display\s*:\s*none/i.test(styleAttr) || /visibility\s*:\s*hidden/i.test(styleAttr)) return false;
  const view = n.ownerDocument && n.ownerDocument.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const cs = view.getComputedStyle(n);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    } catch {
      /* 計算できなければ、属性上は見えている扱い */
    }
  }
  return true;
}

/**
 * @param {HTMLElement} el
 */
function focusAndSelectContents(el) {
  if (typeof el.focus === 'function') el.focus();
  const doc = el.ownerDocument;
  const view = (doc && doc.defaultView) || (typeof globalThis !== 'undefined' ? globalThis : undefined);
  const sel = (doc && typeof doc.getSelection === 'function' && doc.getSelection())
    || (view && typeof view.getSelection === 'function' && view.getSelection());
  if (!sel || !doc || typeof doc.createRange !== 'function') return;
  const range = doc.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * @param {HTMLElement} el
 * @param {string} text
 */
function dispatchBeforeInput(el, text) {
  try {
    el.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    }));
  } catch {
    /* InputEvent 非対応 */
  }
}

/**
 * @param {HTMLElement} el
 * @param {string} text
 */
function insertViaExecCommand(el, text) {
  const doc = el.ownerDocument;
  focusAndSelectContents(el);
  dispatchBeforeInput(el, text);
  try {
    doc.execCommand('selectAll', false);
    doc.execCommand('delete', false);
    doc.execCommand('insertText', false, text);
  } catch {
    /* execCommand 非対応・拒否 */
  }
}

/**
 * @param {HTMLElement} el
 * @param {string} text
 */
function insertViaPaste(el, text) {
  focusAndSelectContents(el);
  try {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    }));
  } catch {
    /* DataTransfer / ClipboardEvent 非対応 */
  }
}

/**
 * Slate が文字を受け取り、空扱いのプレースホルダが消えたか。
 * textContent 一致だけでは不十分(プレースホルダが残ったまま DOM だけ書き換わることがある)。
 * @param {Element | null | undefined} el
 * @param {string} text
 * @returns {boolean}
 */
export function slateEditableLooksAccepted(el, text) {
  if (!el) return false;
  if (slatePlaceholderIsVisible(el)) return false;
  const raw = String(el.textContent || '').replace(/\u200B/g, '').trim();
  if (!raw) return false;
  const want = String(text || '').trim();
  return !!want && (raw === want || raw.includes(want));
}

/**
 * @typedef {{ ok: true, via: 'execCommand' | 'paste' } | { ok: false, reason: 'value-not-set' | 'empty' }} SlateInsertResult
 */

/**
 * @param {HTMLElement | null | undefined} el
 * @param {string} text
 * @returns {SlateInsertResult}
 */
export function insertTextIntoSlateEditable(el, text) {
  const want = String(text || '');
  if (!el || !want) return { ok: false, reason: 'empty' };
  insertViaExecCommand(el, want);
  if (slateEditableLooksAccepted(el, want)) return { ok: true, via: 'execCommand' };
  insertViaPaste(el, want);
  if (slateEditableLooksAccepted(el, want)) return { ok: true, via: 'paste' };
  return { ok: false, reason: 'value-not-set' };
}
