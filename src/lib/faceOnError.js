/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】顔の画像が読めないとき、正本のゆっくり顔へ差し替える
 * 【この箱に入らないもの】fetch / storage / chrome.* / 顔の決め方(正本は avatarFallbackFromUrl.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】顔画像の失敗時の差し替えはこのファイルのみ
 */
import { escapeAttr } from '../shared/html/escape.js';
import { avatarFallbackFaceForUrl, noAvatarFace } from './avatarFallbackFromUrl.js';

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
 * 顔の URL を、onerror の単引用符の中に入れても壊れない形にする。
 * @param {string} value
 * @returns {string}
 */
function jsSingleQuoted(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, '\\u0027');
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
  if (img.complete && img.naturalWidth === 0 && img.src) apply();
}

/**
 * 書き出す HTML の <img> に付ける onerror。埋め込みの絵(data:)は読み込みに失敗しないので付けない(レポートが太るだけ)。
 * @param {unknown} src
 * @returns {string}
 */
export function faceOnErrorAttr(src) {
  if (isDataSrc(src)) return '';
  const face = faceForFailedSrc(src);
  return `onerror="this.onerror=null;this.src='${escapeAttr(jsSingleQuoted(face))}'"`;
}
