/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】顔の画像が読めないとき、正本のゆっくり顔へ差し替える
 * 【この箱に入らないもの】fetch / storage / chrome.* / 顔の決め方(正本は avatarFallbackFromUrl.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】顔画像の失敗時の差し替えはこのファイルのみ
 */
import { escapeAttr } from '../shared/html/escape.js';
import { createIdenticonSvg, identiconDataUrlFromSeed, identiconSeed, letterFaceDataUrl } from './anonymousIdenticon.js';
import { avatarFallbackFaceForUrl, avatarFallbackKey, noAvatarFace } from './avatarFallbackFromUrl.js';
import { faceLetterOf, letterFaceSvg } from './letterFace.js';
import { personFaceKey } from './personFaceKey.js';

/** 書き出す HTML で、読めなければゆっくり顔に替える <img> の印 */
const FACE_MARK = 'data-face-on-error';

/**
 * @param {unknown} src
 * @param {unknown} [personKey]
 * @returns {string}
 */
function faceForFailedSrc(src, personKey) {
  return avatarFallbackFaceForUrl(src, personKey) || noAvatarFace();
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
 * @param {unknown} [personKey] 利用者 ID
 */
export function showFaceOnError(img, personKey) {
  if (!img || typeof img.addEventListener !== 'function') return;
  const apply = () => {
    const src = String(img.src || '');
    // data: の顔でまた error になっても差し替えない
    if (isDataSrc(src)) return;
    const face = faceForFailedSrc(src, personKey);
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
 * 印の値はその人の顔を決める数字(利用者 ID は書かない。URL から分かるニコの人は省く)。頭文字の丸の人は「数字:文字」。
 * @param {unknown} src
 * @param {unknown} [personKey]
 * @returns {string}
 */
export function faceOnErrorAttr(src, personKey) {
  if (isDataSrc(src)) return '';
  const url = String(src || '');
  const person = personFaceKey(personKey);
  const key = avatarFallbackKey(url, person);
  const letter = faceLetterOf(key);
  if (letter) return `${FACE_MARK}="${identiconSeed(key)}:${escapeAttr(letter)}"`;
  return key === avatarFallbackKey(url) ? FACE_MARK : `${FACE_MARK}="${identiconSeed(person)}"`;
}

/**
 * 印の付いた <img>(拡張の画面に出すもの)の、読めなかったときの顔。
 * @param {HTMLImageElement} img
 * @returns {string}
 */
export function faceForMarkedImg(img) {
  const [seed, letter] = (img.getAttribute(FACE_MARK) || '').split(/:(.*)/s);
  if (letter) return letterFaceDataUrl(letter, Number(seed));
  return seed ? identiconDataUrlFromSeed(Number(seed)) : faceForFailedSrc(img.currentSrc || img.src);
}

/**
 * 書き出す HTML の <head> に1つだけ置く。顔を1枚ずつ持たせるとレポートが人数分太るので、読めなかった顔だけその場で描く。
 * @returns {string}
 */
export function faceOnErrorScriptHtml() {
  return `<script>(function(){
var draw=(${createIdenticonSvg})().draw;
var letterFace=${letterFaceSvg};
var keyOf=${avatarFallbackKey};
document.addEventListener('error',function(e){
var img=e.target;
if(!img||img.tagName!=='IMG'||!img.hasAttribute('${FACE_MARK}'))return;
var src=img.getAttribute('src')||'';
if(/^data:/i.test(src))return;
var mark=img.getAttribute('${FACE_MARK}'),seed=mark.split(':')[0],letter=mark.slice(seed.length+1);
img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(letter?letterFace(letter,Number(seed)):draw(seed?Number(seed):keyOf(src),64));
},true);
})();</script>`;
}

/**
 * 拡張の画面で、印の付いた <img> の読み込み失敗を1か所で受ける(あとから足した行にも効く)。
 * @param {Document} doc
 */
export function watchMarkedFaces(doc) {
  doc.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.hasAttribute(FACE_MARK) || isDataSrc(img.src)) return;
    img.src = faceForMarkedImg(img);
  }, true);
}

/**
 * スクリプトを使えない HTML(メディアキット)の顔。背景に2枚重ね、上の画像が読めなければ下のゆっくり顔が見える。
 * @param {string} src
 * @param {unknown} [personKey]
 * @returns {string} style 属性
 */
export function faceBackgroundStyleAttr(src, personKey) {
  const layers = [src, faceForFailedSrc(src, personKey)].map((u) => `url("${u.replace(/["\\\n]/g, encodeURIComponent)}")`);
  return `style="background-image:${escapeAttr(layers.join(','))}"`;
}
