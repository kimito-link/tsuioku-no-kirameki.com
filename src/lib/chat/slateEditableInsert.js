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
 * @param {string | null} text
 * @param {string} [inputType]
 */
function dispatchBeforeInput(el, text, inputType = 'insertText') {
  try {
    el.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType,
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
  dispatchPaste(el, text);
}

/**
 * @param {HTMLElement} el
 * @param {string} text
 */
function dispatchPaste(el, text) {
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
 * 欄の中の「利用者の文字」だけを読む(Slate の [data-slate-placeholder] は空扱いのため除く)。
 * @param {Element} el
 * @returns {string}
 */
function editableUserText(el) {
  if (!el) return '';
  if (typeof el.querySelector === 'function' && el.querySelector('[data-slate-placeholder]')) {
    /** @type {string[]} */
    const parts = [];
    const walk = (/** @type {Node} */ node) => {
      if (node.nodeType === 3) {
        parts.push(String(node.nodeValue || ''));
        return;
      }
      if (node.nodeType === 1) {
        const elem = /** @type {Element} */ (node);
        if (elem.hasAttribute('data-slate-placeholder')) return;
        for (const child of elem.childNodes) walk(child);
      }
    };
    walk(el);
    return normEditableText(parts.join(''));
  }
  return normEditableText(String(el.textContent || ''));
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
  if (typeof anyEl.value === 'string' && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
    return normEditableText(anyEl.value) === want;
  }
  return editableUserText(el) === want;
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
  // 大きさ 0(祖先が display:none や幅・高さ 0)。レイアウトの無い環境(テストの DOM)では html 自体も 0 なので、そのときは見ない
  const html = el.ownerDocument && el.ownerDocument.documentElement;
  const hasLayout = !!(
    html &&
    typeof html.getClientRects === 'function' &&
    html.getClientRects().length > 0 &&
    (typeof html.getBoundingClientRect !== 'function' || html.getBoundingClientRect().width > 0)
  );
  if (hasLayout) {
    if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
    }
  }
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
 * 欄へフォーカスし、空のブロック(<p><br></p> 等・Lexical)なら内側へカーソルを置き、文字があれば全選択する。
 * @param {HTMLElement} el
 */
function focusAndPrepareSelection(el) {
  if (typeof el.focus === 'function') el.focus();
  const doc = el.ownerDocument;
  const view = (doc && doc.defaultView) || (typeof globalThis !== 'undefined' ? globalThis : undefined);
  const sel = (doc && typeof doc.getSelection === 'function' && doc.getSelection())
    || (view && typeof view.getSelection === 'function' && view.getSelection());
  if (!sel || !doc || typeof doc.createRange !== 'function') return;
  const range = doc.createRange();
  const hasUserText = editableUserText(el).length > 0;
  const firstBlock = !hasUserText && el.childElementCount === 1 ? el.firstElementChild : null;
  if (firstBlock && !firstBlock.hasAttribute('data-slate-placeholder') && /^(P|DIV)$/i.test(firstBlock.tagName)) {
    range.setStart(firstBlock, 0);
    range.collapse(true);
  } else {
    range.selectNodeContents(el);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * 会場や横の欄から送った直後は、公式の欄にフォーカスも選択も乗っていない。
 * Lexical / Slate は selectionchange・focus を非同期で取り込むため、1拍置いてから文字入れへ進む。
 * @param {HTMLElement} el
 * @param {(ms: number) => Promise<unknown>} nap
 * @param {number} stepMs
 */
async function focusAndSettleEditableAsync(el, nap, stepMs) {
  const doc = el.ownerDocument;
  const wasFocused = !!(doc && doc.activeElement === el);
  focusAndPrepareSelection(el);
  if (!wasFocused) await nap(stepMs);
}

/**
 * 残った文字を消し、非同期の反映(Lexical)が終わるまで短く待つ。消え切らずに次の入れ方を重ねる(2回・3回入る)のを防ぐ。
 * @param {HTMLElement} el
 * @param {(ms: number) => Promise<unknown>} nap
 * @param {number} stepMs
 */
async function clearEditableAsync(el, nap, stepMs) {
  if (!el.isConnected || !editableUserText(el)) return;
  focusAndSelectContents(el);
  try {
    el.ownerDocument.execCommand('selectAll', false);
    el.ownerDocument.execCommand('delete', false);
  } catch {
    /* 消せなくても下の beforeinput へ進む */
  }
  const clearWait = Math.min(180, Math.max(stepMs * 4, 60));
  for (let t = 0; t <= clearWait; t += stepMs) {
    if (!el.isConnected || !editableUserText(el)) return;
    await nap(stepMs);
  }
  if (!el.isConnected || !editableUserText(el)) return;
  focusAndSelectContents(el);
  try {
    el.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'deleteContentBackward',
    }));
  } catch {
    /* InputEvent 非対応 */
  }
  await nap(stepMs);
}

/**
 * Slate が受け取った文字がサイトの送信用の値へ写るまで待つ拍数(Twitch 実測で 67〜356ms・CPU 4倍遅くて 188〜309ms)。
 * 1回の長い待ちでなく拍に分けると、ページが重いときは拍も遅れて、そのぶん長く待てる。
 */
const SLATE_SETTLE_STEPS = 4;
/** Slate が選択範囲を取り込む間隔(100ms)より少し長い1拍 */
const SLATE_TICK_MS = 150;

/**
 * Slate の欄か。Slate は beforeinput と paste だけを自分の値へ取り込み、execCommand の文字は画面に出るだけで値は空のまま残る
 *   (2026-12-25 Twitch の本物のページで実測。画面の文字だけ見て送信を押すと、Twitch は空の発言として黙って止めていた)。
 * @param {Element} el
 */
function isSlateEditable(el) {
  return el.getAttribute('data-slate-editor') === 'true';
}

/**
 * Slate の欄を空にする。フォーカスが移った直後は Slate が前のカーソル位置を戻し、全選択が外れることがある
 *   (そのまま消すと末尾の1文字だけ消え、後ろに文が足される)。空になったのを確かめ、残っていれば選び直す。
 * @param {HTMLElement} el
 * @param {(ms: number) => Promise<unknown>} nap
 */
async function emptySlateEditable(el, nap) {
  if (el.ownerDocument.activeElement !== el) {
    el.focus();
    await nap(SLATE_TICK_MS);
  }
  for (let attempt = 0; attempt < 4 && el.isConnected && editableUserText(el); attempt += 1) {
    focusAndSelectContents(el);
    await nap(SLATE_TICK_MS);
    const selected = normEditableText(String(el.ownerDocument.getSelection()));
    if (selected !== editableUserText(el)) continue;
    dispatchBeforeInput(el, null, 'deleteContentBackward');
    await nap(SLATE_TICK_MS);
  }
}

/**
 * Slate の欄へ文字を入れる(beforeinput → paste)。
 * @param {HTMLElement} el
 * @param {string} want
 * @param {(ms: number) => Promise<unknown>} nap
 * @param {number} waitMs
 * @returns {Promise<ChatInsertResult>}
 */
async function insertIntoSlateAsync(el, want, nap, waitMs) {
  /** @type {Array<['beforeinput' | 'paste', () => void]>} */
  const ways = [
    ['beforeinput', () => dispatchBeforeInput(el, want)],
    ['paste', () => dispatchPaste(el, want)],
  ];
  for (const [via, apply] of ways) {
    // 画面にだけ残った文字(Slate の値は空)は消せないが、入れると描き直される。混ざった文は下の一致で落ちる
    await emptySlateEditable(el, nap);
    focusAndPrepareSelection(el);
    await nap(SLATE_TICK_MS);
    // 触れたとたんにサイトが欄を閉じることがある(Twitch のルールの同意待ち)。閉じた欄には何も書かない
    if (el.getAttribute('contenteditable') === 'false') return { ok: false, reason: 'value-not-set' };
    apply();
    for (let t = 0; t <= waitMs; t += SLATE_TICK_MS) {
      await nap(SLATE_TICK_MS);
      if (!chatEditableHasExactText(el, want)) continue;
      for (let i = 0; i < SLATE_SETTLE_STEPS; i += 1) await nap(SLATE_TICK_MS);
      // 待つあいだに欄が作り直されたら、外れた欄の文では送れない。呼び出し側が新しい欄へ入れ直す
      if (el.isConnected && chatEditableHasExactText(el, want)) return { ok: true, via };
    }
  }
  if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
  await emptySlateEditable(el, nap);
  return { ok: false, reason: 'value-not-set' };
}

/**
 * @typedef {{ ok: true, via: 'execCommand' | 'paste' | 'beforeinput' | 'value' } | { ok: false, reason: 'value-not-set' | 'empty' | 'input-hidden' }} ChatInsertResult
 */

/**
 * Instagram などで、押す前に止めたときに追憶が contenteditable へ書いた文を消す。
 * @param {HTMLElement} el
 * @param {(ms: number) => Promise<unknown>} sleep
 */
export async function clearChatEditableAsync(el, sleep) {
  await clearEditableAsync(el, sleep, 30);
}

/**
 * 公式の欄へ文字を入れ、欄が文と同じになったのを確かめてから返す。
 *   入れ方は execCommand → paste → beforeinput の順(Slate の欄は beforeinput → paste だけ)。1つ試すごとに waitMs まで反映を待つ(Lexical は非同期)。
 *   文が重なって入ったら消え切るのを待ってから次へ。最後まで同じにならなければ value-not-set(欄は空に戻す)。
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
      if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
      el.focus();
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, want);
      else el.value = want;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      try {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: want }));
      } catch {
        /* InputEvent 非対応でも Event('input') は飛ばしてある */
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      for (let t = 0; t <= waitMs; t += stepMs) {
        if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
        if (normEditableText(el.value) === wantN) return { ok: true, via: 'value' };
        await nap(stepMs);
      }
    }
    return { ok: false, reason: 'value-not-set' };
  }

  if (isSlateEditable(el)) return insertIntoSlateAsync(el, want, nap, waitMs);

  /** @type {Array<['execCommand' | 'paste' | 'beforeinput', () => void]>} */
  const ways = [
    ['execCommand', () => {
      focusAndPrepareSelection(el);
      try {
        el.ownerDocument.execCommand('insertText', false, want);
      } catch {
        /* 非対応なら次へ */
      }
    }],
    ['paste', () => {
      focusAndPrepareSelection(el);
      dispatchPaste(el, want);
    }],
    ['beforeinput', () => {
      focusAndPrepareSelection(el);
      dispatchBeforeInput(el, want);
    }],
  ];
  for (const [via, apply] of ways) {
    if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
    const existing = editableUserText(el);
    if (existing && existing !== wantN) {
      await clearEditableAsync(el, nap, stepMs);
      if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
    }
    if (chatEditableHasExactText(el, want)) return { ok: true, via };
    await focusAndSettleEditableAsync(el, nap, stepMs);
    if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
    apply();
    for (let t = 0; t <= waitMs; t += stepMs) {
      if (!el.isConnected) return { ok: false, reason: 'input-hidden' };
      if (chatEditableHasExactText(el, want)) return { ok: true, via };
      const now = editableUserText(el);
      // 文が重なった(例: 2回分入った)なら待っても直らない。消して次の入れ方へ
      if (now.length > wantN.length && now.includes(wantN)) break;
      await nap(stepMs);
    }
  }
  if (el.isConnected && editableUserText(el) && !chatEditableHasExactText(el, want)) {
    await clearEditableAsync(el, nap, stepMs);
  }
  return { ok: false, reason: 'value-not-set' };
}
