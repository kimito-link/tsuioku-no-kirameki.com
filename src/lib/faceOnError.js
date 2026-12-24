/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】顔の画像が読めないとき、正本のゆっくり顔へ差し替える
 * 【この箱に入らないもの】fetch / storage / chrome.* / 顔の決め方(正本は avatarFallbackFromUrl.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】顔画像の失敗時の差し替えはこのファイルのみ
 */
import { escapeAttr } from '../shared/html/escape.js';
import { createIdenticonSvg } from './anonymousIdenticon.js';
import { avatarFallbackFaceForUrl, avatarFallbackKey, noAvatarFace } from './avatarFallbackFromUrl.js';

/** 書き出す HTML で、読めなければゆっくり顔に替える <img> の印 */
const FACE_MARK = 'data-face-on-error';

/**
 * @param {unknown} src
 * @returns {string}
 */
function faceForFailedSrc(src) {
  return avatarFallbackFaceForUrl(src) || noAvatarFace();
}

/**
 * @param {unknown} src
 * @returns {boolean}
 */
function isDataSrc(src) {
  return /^data:/i.test(String(src || ''));
}

/**
 * @param {HTMLImageElement} img
 */
export function showFaceOnError(img) {
  if (!img || typeof img.addEventListener !== 'function') return;
  const apply = () => {
    const src = String(img.src || '');
    // data: の顔でまた error になっても差し替えない
    if (isDataSrc(src)) return;
    const face = faceForFailedSrc(src);
    if (!face || face === src) return;
    img.src = face;
  };
  img.addEventListener('error', apply);
  // <template> の中の img は読み込みが始まっていないのに complete になる。画面に入ってからの error に任せる
  if (img.ownerDocument.defaultView && img.complete && img.naturalWidth === 0 && img.src) apply();
}

/**
 * 書き出す HTML の顔の <img> に付ける印。読めなかったときは faceOnErrorScriptHtml() がゆっくり顔に替える。
 * 埋め込みの絵(data:)は読み込みに失敗しないので付けない。
 * @param {unknown} src
 * @returns {string}
 */
export function faceOnErrorAttr(src) {
  return isDataSrc(src) ? '' : FACE_MARK;
}

/**
 * 書き出す HTML の <head> に1つだけ置く。顔を1枚ずつ持たせるとレポートが人数分太るので、読めなかった顔だけその場で描く。
 * @returns {string}
 */
export function faceOnErrorScriptHtml() {
  return `<script>(function(){
var draw=(${createIdenticonSvg})();
var keyOf=${avatarFallbackKey};
document.addEventListener('error',function(e){
var img=e.target;
if(!img||img.tagName!=='IMG'||!img.hasAttribute('${FACE_MARK}'))return;
var src=img.getAttribute('src')||'';
if(/^data:/i.test(src))return;
img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(draw(keyOf(src),64));
},true);
})();</script>`;
}

/**
 * スクリプトを使えない HTML(メディアキット)の顔。背景に2枚重ね、上の画像が読めなければ下のゆっくり顔が見える。
 * @param {string} src
 * @returns {string} style 属性
 */
export function faceBackgroundStyleAttr(src) {
  const layers = [src, faceForFailedSrc(src)].map((u) => `url("${u.replace(/["\\\n]/g, encodeURIComponent)}")`);
  return `style="background-image:${escapeAttr(layers.join(','))}"`;
}
