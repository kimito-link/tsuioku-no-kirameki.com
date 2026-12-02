// slateSendConfirm.js — Slate(contenteditable) や textarea の送信確認で「今の公式の欄」を読む。
//   Twitch / Kick は送信後に入力欄のノードが差し替わることがある。外れた欄の textContent を
//   短い待ちだけで見ると、「文字が入力欄に残っています」と誤ることがある。
// @layer L1 — 今見えている欄の文字を読むだけ

/**
 * 入力欄の見える文字。ゼロ幅スペースは無視する（Slate が残すことがある）。
 * @param {{ value?: unknown, textContent?: unknown } | null | undefined} el
 * @returns {string}
 */
export function normalizeChatInputText(el) {
  if (!el) return '';
  const isArea =
    (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) ||
    (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement);
  const raw = isArea ? String(el.value ?? '') : String(el.textContent ?? '');
  return raw.replace(/\u200B/g, '').trim();
}

/**
 * 書き込んだ欄が DOM から外れても、今見えている公式の欄を優先する。
 * 外れた欄に文字が残っていて、今の欄が空（または欄自体が差し替わって消えた）なら、
 * 「送ったあと欄が差し替わった」と読む（残っているとは見ない）。
 *
 * @param {{ isConnected?: boolean, value?: unknown, textContent?: unknown } | null | undefined} written
 * @param {{ value?: unknown, textContent?: unknown } | null | undefined} live
 * @returns {string}
 */
export function readSlateCommentConfirmText(written, live) {
  if (live) return normalizeChatInputText(live);
  if (written && written.isConnected === false) return '';
  return normalizeChatInputText(written);
}
