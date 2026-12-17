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


// ───────── 2026-12-17: 文字入れの共通口(Kick・Twitch・TikTok・ABEMA・YouTube の contenteditable) ─────────
//   ★りんく実機(Kick): 会場から送ると、ときどき「公式の入力欄に文字を入れられませんでした」。
//   実ページ(Kick・未ログイン・headless)で測ると、Kick の欄(Lexical)は execCommand の直後はまだ空で、
//   次のタスクで文字が反映される。上の同期版はその瞬間に「入っていない」と見て paste も重ね、
//   失敗と言いながら欄には同じ文が3回入っていた(合図の beforeinput・execCommand・paste の3回)。
//   ここでは 1 つの入れ方ごとに「欄が文と同じになるまで」少し待ってから判断し、文が重なったら消してから次の入れ方へ進む。

/** @param {string} s */
function normEditableText(s) {
  return String(s || '').replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * 欄の文字が、送りたい文と同じか(含むだけでは同じとしない。重なって入った文を送らないため)。
 * @param {Element | null | undefined} el
 * @param {string} text
 * @returns {boolean}
 */
export function chatEditableHasExactText(el, text) {
  if (!el) return false;
  const want = normEditableText(text);
  if (!want) return false;
  if (slatePlaceholderIsVisible(el)) return false;
  const anyEl = /** @type {any} */ (el);
  const raw = typeof anyEl.value === 'string' && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')
    ? anyEl.value
    : String(el.textContent || '');
  return normEditableText(raw) === want;
}

/**
 * 画面に出ていて触れる欄か(display:none・大きさ 0・切り離し済みは触れない)。
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
export function chatInputIsUsable(el) {
  if (!el || !el.isConnected) return false;
  const view = el.ownerDocument && el.ownerDocument.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const cs = view.getComputedStyle(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    } catch {
      /* 計算できなければ下の判定へ */
    }
  }
  // 大きさ 0(祖先が display:none など)。レイアウトの無い環境(テストの DOM)では html 自体も 0 なので、そのときは見ない
  const html = el.ownerDocument && el.ownerDocument.documentElement;
  const hasLayout = !!(html && typeof html.getClientRects === 'function' && html.getClientRects().length > 0);
  if (hasLayout && typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
  return true;
}

/**
 * セレクタに合う欄のうち、触れるものを先に返す(見えない予備の欄や、切り替え途中の古い欄を拾わない)。
 * 追憶自身の会場(#nlsb-venue-root)の欄は返さない。
 * @param {ParentNode | null | undefined} root
 * @param {string} selector
 * @returns {HTMLElement | null}
 */
export function findUsableChatInput(root, selector) {
  if (!root || typeof root.querySelectorAll !== 'function' || !selector) return null;
  /** @type {HTMLElement[]} */
  const all = [];
  try {
    for (const n of root.querySelectorAll(selector)) {
      if (n instanceof HTMLElement && !n.closest('#nlsb-venue-root')) all.push(n);
    }
  } catch {
    return null;
  }
  return all.find((n) => chatInputIsUsable(n)) || all[0] || null;
}

/**
 * 欄が出てくるまで待つ(Kick・Twitch は再接続や絵文字の窓のあとに欄を作り直す)。
 * @param {() => (HTMLElement | null)} find
 * @param {{ timeoutMs?: number, intervalMs?: number, sleep?: (ms: number) => Promise<unknown> }} [opts]
 * @returns {Promise<{ input: HTMLElement | null, usable: boolean }>}
 */
export async function waitForUsableChatInput(find, opts = {}) {
  const timeoutMs = Math.max(0, Number(opts.timeoutMs ?? 3000));
  const intervalMs = Math.max(10, Number(opts.intervalMs ?? 150));
  const nap = opts.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const t0 = Date.now();
  let input = find();
  while (!(input && chatInputIsUsable(input)) && Date.now() - t0 < timeoutMs) {
    await nap(intervalMs);
    input = find();
  }
  return { input, usable: !!(input && chatInputIsUsable(input)) };
}

/**
 * @param {HTMLElement} el
 */
function clearEditable(el) {
  focusAndSelectContents(el);
  try {
    el.ownerDocument.execCommand('delete', false);
  } catch {
    /* 消せなくても次の入れ方で全選択して上書きする */
  }
}

/**
 * @param {Element} el
 * @returns {string}
 */
function editableTextOf(el) {
  return normEditableText(String(el.textContent || ''));
}

/**
 * @typedef {{ ok: true, via: 'execCommand' | 'paste' | 'beforeinput' | 'value' } | { ok: false, reason: 'value-not-set' | 'empty' | 'input-hidden' }} ChatInsertResult
 */

/**
 * 公式の欄へ文字を入れ、欄が文と同じになったのを確かめてから返す。
 *   入れ方は execCommand → paste → beforeinput の順。1つ試すごとに waitMs まで反映を待つ(Lexical は非同期)。
 *   文が重なって入ったら消して次へ。最後まで同じにならなければ value-not-set(欄は空に戻す)。
 * @param {HTMLElement | null | undefined} el
 * @param {string} text
 * @param {{ waitMs?: number, stepMs?: number, allowHidden?: boolean, sleep?: (ms: number) => Promise<unknown> }} [opts]
 *   allowHidden: 小さく隠れていても入れてみる(ミクチャは窓が狭いと欄を隠す)
 * @returns {Promise<ChatInsertResult>}
 */
export async function insertTextIntoChatEditableAsync(el, text, opts = {}) {
  const want = String(text || '');
  if (!el || !normEditableText(want)) return { ok: false, reason: 'empty' };
  if (!el.isConnected || (!opts.allowHidden && !chatInputIsUsable(el))) return { ok: false, reason: 'input-hidden' };
  const waitMs = Math.max(0, Number(opts.waitMs ?? 600));
  const stepMs = Math.max(5, Number(opts.stepMs ?? 30));
  const nap = opts.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const wantN = normEditableText(want);

  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      el.focus();
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, want);
      else el.value = want;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      for (let t = 0; t <= waitMs; t += stepMs) {
        if (normEditableText(el.value) === wantN) return { ok: true, via: 'value' };
        await nap(stepMs);
      }
    }
    return { ok: false, reason: 'value-not-set' };
  }

  /** @type {Array<['execCommand' | 'paste' | 'beforeinput', () => void]>} */
  const ways = [
    ['execCommand', () => {
      focusAndSelectContents(el);
      try {
        el.ownerDocument.execCommand('insertText', false, want);
      } catch {
        /* 非対応なら次へ */
      }
    }],
    ['paste', () => insertViaPaste(el, want)],
    ['beforeinput', () => {
      focusAndSelectContents(el);
      dispatchBeforeInput(el, want);
    }],
  ];
  for (const [via, apply] of ways) {
    if (editableTextOf(el) && editableTextOf(el) !== wantN) {
      clearEditable(el);
      await nap(stepMs);
    }
    if (chatEditableHasExactText(el, want)) return { ok: true, via };
    apply();
    for (let t = 0; t <= waitMs; t += stepMs) {
      if (chatEditableHasExactText(el, want)) return { ok: true, via };
      const now = editableTextOf(el);
      // 文が重なった(例: 2回分入った)なら待っても直らない。消して次の入れ方へ
      if (now.length > wantN.length && now.includes(wantN)) break;
      await nap(stepMs);
    }
  }
  if (editableTextOf(el) && !chatEditableHasExactText(el, want)) clearEditable(el);
  return { ok: false, reason: 'value-not-set' };
}
