// loadingMark.js — 「読み込み中」の見た目の正本(会場・横の欄・視聴ページの中の欄・全サービス共通)。
// 使い方: 要素に data-nl-loading を付けるだけで、回る輪が出る。文字はその要素の本文のまま(文字を読む検査や判定を壊さない)。
//   text  文字の左に小さい輪
//   panel 大きい輪と文字と、下に流れる線(中身がまだ何も無い所に置く)
//   line  流れる線だけ(箱の下端に重ねる空の要素。中身を押し下げない)
// 「読み込み中」と書いてあるのにこの部品を通っていない所は、single-source-rules と e2e の loading-mark.spec.js が赤にする。
// popup.html は JS より先に描くので、下の CSS の写しを持つ(loadingMark.test.js が1文字ずつ突き合わせる)。
import { setAttrIfChanged, removeAttrIfPresent, setTextIfChanged } from './domWriteIfChanged.js';

export const LOADING_ATTR = 'data-nl-loading';

/** @typedef {'text' | 'panel' | 'line'} LoadingKind */

/** 画面の文字が「まだ読んでいる」意味か。コメントの本文には使わない(拡張が書く札だけ)。 @param {unknown} text */
export function isLoadingText(text) {
  return /読み込み中|読み込んでいます|接続中|取得中/.test(String(text ?? ''));
}

/** @param {Element | null | undefined} el @param {LoadingKind | '' | false | null} kind 空なら外す */
export function markLoading(el, kind) {
  if (!el) return;
  if (kind) setAttrIfChanged(el, LOADING_ATTR, kind);
  else removeAttrIfPresent(el, LOADING_ATTR);
}

/** 文字を書き、読み込み中の文なら輪も付ける。数が入れば輪は外れる。 @param {Element | null | undefined} el @param {string} text */
export function setTextWithLoading(el, text) {
  setTextIfChanged(el, text);
  markLoading(el, isLoadingText(text) ? 'text' : '');
}

/** HTML を文字列で組む所のための属性(先頭に空白つき)。 @param {unknown} text */
export function loadingAttrHtml(text) {
  return isLoadingText(text) ? ` ${LOADING_ATTR}="text"` : '';
}

/** @param {Document} doc @param {LoadingKind} kind @param {string} [text] */
export function createLoadingMark(doc, kind, text = '') {
  const el = doc.createElement('div');
  if (kind !== 'line') el.setAttribute('role', 'status');
  el.textContent = text;
  markLoading(el, kind);
  return el;
}

/** 文字と輪の色は、置く画面が --nl-loading-color で渡す(横の欄は青、会場は黄)。ボタンの中だけはボタンの文字色のまま。 */
export const LOADING_MARK_CSS = `
[data-nl-loading][data-nl-loading]:not(button) { color: var(--nl-loading-color, currentcolor); }
:is([data-nl-loading='text'], [data-nl-loading='panel'])::before {
  content: '';
  display: inline-block;
  box-sizing: border-box;
  width: 1em;
  height: 1em;
  margin-right: 0.4em;
  border: 0.18em solid color-mix(in srgb, currentcolor 25%, transparent);
  border-top-color: currentcolor;
  border-radius: 50%;
  vertical-align: -0.12em;
  animation: nl-loading-spin 0.8s linear infinite;
}
[data-nl-loading='panel'] {
  position: relative;
  box-sizing: border-box;
  width: fit-content;
  padding: 0 12px 14px;
  overflow: hidden;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
  text-align: center;
}
[data-nl-loading='panel']::before {
  display: block;
  width: 36px;
  height: 36px;
  margin: 0 auto 10px;
  border-width: 4px;
}
[data-nl-loading='line'] {
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  overflow: hidden;
  pointer-events: none;
}
[data-nl-loading='panel']::after,
[data-nl-loading='line']::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 3px;
  background: linear-gradient(90deg, transparent, currentcolor, transparent) 0 0 / 40% 100% no-repeat;
  animation: nl-loading-flow 1.2s ease-in-out infinite;
}
[data-nl-loading][hidden] { display: none; }
@keyframes nl-loading-spin { to { transform: rotate(360deg); } }
@keyframes nl-loading-flow { from { transform: translateX(-40%); } to { transform: translateX(100%); } }
@keyframes nl-loading-blink { 50% { opacity: 0.4; } }
@media (prefers-reduced-motion: reduce) {
  [data-nl-loading]::before,
  [data-nl-loading]::after { animation: nl-loading-blink 2s linear infinite; }
}
`;
