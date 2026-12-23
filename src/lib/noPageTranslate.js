// noPageTranslate.js — 拡張が配信ページの中に出す部品を、Chrome のページ翻訳の対象から外す。
//   2026-12-23 りんく(TikTok): ページ翻訳が会場の文字まで書き換え、「送信」が「応募」、「動かす」が「動き」になっていた。
//   配信ページの html / body の直下に足すものは、すべて appendPageUi を通す(noPageTranslate.wiring.test.js が見張る)。
// @layer L1 — 渡された要素に印を付けて足すだけ

/**
 * @template {Element} T
 * @param {T} el
 * @returns {T}
 */
export function keepFromPageTranslate(el) {
  el.setAttribute('translate', 'no');
  return el;
}

/**
 * @param {Element} parent
 * @param {Element} el
 */
export function appendPageUi(parent, el) {
  parent.appendChild(keepFromPageTranslate(el));
}
