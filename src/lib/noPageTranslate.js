// noPageTranslate.js — 拡張が配信ページの中に出す部品を、Chrome のページ翻訳の対象から外す。
//   2026-12-23 りんく(TikTok): ページ翻訳が会場の文字まで書き換え、「送信」が「応募」、「動かす」が「動き」になっていた。
//   配信ページに足す部品の根元は、すべて appendPageUi を通す。忘れると赤になる:
//     noPageTranslate.wiring.test.js(書き方) と tests/e2e/pageTranslateGuard.js(実際に出た部品)。
//   それでも書き換わったときは pageTranslateProbe.js が状態ページに出す。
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
 * @param {Node|null} [before] この要素の前に入れる(省くと末尾)
 */
export function appendPageUi(parent, el, before = null) {
  parent.insertBefore(keepFromPageTranslate(el), before);
}

/**
 * いつも同じ文字のボタンに、文字と控えを一緒に入れる。画面の文字が控えと違えば、誰かに書き換えられている。
 * @param {Element} el
 * @param {string} text
 */
export function setFixedLabel(el, text) {
  el.textContent = text;
  el.setAttribute('data-nls-label', text);
}
