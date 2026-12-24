/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】アイコンが無く名前はある人の顔(名前の頭1文字の丸)の、文字・色・絵
 * 【この箱に入らないもの】名前が無い人の顔(anonymousIdenticon.js)・どの人に出すかの順番
 * 【書けるstorageキー】なし
 * 【正本宣言】頭文字の丸の文字の選び方と色はこのファイルのみ
 */
import { identiconSeed } from './anonymousIdenticon.js';
import { personFaceKey } from './personFaceKey.js';
import { supportGridStrongNickname } from './supportGridDisplayTier.js';
import { videoAuthorFaceInitial } from './videoWatch/videoReplyAuthor.js';

/** 白い文字が読める濃さの色(どれもコントラスト比 4.5 以上)。 */
export const LETTER_FACE_COLORS = [
  '#a13a32', '#9c4a1a', '#7d5a12', '#4f6b1f', '#23703f', '#1b6f68',
  '#1f6690', '#33539e', '#5b46a0', '#84398f', '#a0356a', '#5c5f66'
];

/**
 * 丸に入れる1文字。「匿名」「ゲスト」など本人が付けていない名前は ''(顔の絵のまま)。
 * @param {unknown} name
 * @param {unknown} userId
 * @returns {string}
 */
export function letterOfName(name, userId) {
  const s = String(name || '').trim();
  if (/^匿名\d*$/.test(s) || !supportGridStrongNickname(s, String(userId || ''))) return '';
  const word = s.replace(/^[^\p{L}\p{N}]+/u, '');
  return videoAuthorFaceInitial(word || s).toUpperCase();
}

/**
 * 頭文字の丸の絵(SVG の data URL)。同じ人はどの画面でも同じ色。
 * @param {unknown} userId
 * @param {unknown} name
 * @returns {string} 名前が無い人は ''
 */
export function letterFaceDataUrl(userId, name) {
  const letter = letterOfName(name, userId);
  if (!letter) return '';
  const color = LETTER_FACE_COLORS[identiconSeed(personFaceKey(userId) || String(name)) % LETTER_FACE_COLORS.length];
  const text = letter.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/>` +
    `<text x="32" y="33" fill="#fff" font-family="sans-serif" font-size="36" font-weight="700" text-anchor="middle" dominant-baseline="central">${text}</text></svg>`
  )}`;
}
