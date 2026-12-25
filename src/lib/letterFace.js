/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】アイコンが無く名前はある人の顔(名前の頭1文字の丸)の、文字・色・絵と、この画面で分かった名前の控え
 * 【この箱に入らないもの】名前が無い人の顔(anonymousIdenticon.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】頭文字の丸の文字の選び方と色はこのファイルのみ
 *
 * 顔を出す所は anonymousIdenticonDataUrl(人の鍵) を呼ぶだけでよい。名前を読む所が noteFaceName で知らせておけば、
 * 横の欄・会場・コメビュ・レポートのどこでも、その人は同じ丸になる(2026-12-24 りんく)。
 */
import { isNiconicoAnonymousUserId, isNiconicoAutoUserPlaceholderNickname, isNiconicoGuestPlaceholderNickname } from './nicoAnonymousDisplay.js';
import { isGenericComeviewName } from './comeviewRows.js';
import { personFaceKey } from './personFaceKey.js';

/** 見た目の1文字(つなげた絵文字を半分にしない)。 @param {string} text */
export function firstGrapheme(text) {
  return new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next().value?.segment || '';
}

/** こちらで補った呼び名(匿名12・u/123・（未取得）など)。本人の名前ではない。 */
const FILLED_IN_NAME_RE = /^(?:匿名\d*(?:·.*)?|u\/.*|[（(]未取得[）)]|guest|ユーザー|—|ID未取得|ID \d+|名前未取得)$/i;

/**
 * 丸に入れる1文字。ニコニコの匿名の人と、本人の名前が分からない人は ''(顔の絵のまま)。
 * @param {unknown} name
 * @param {unknown} userId
 * @returns {string}
 */
export function letterOfName(name, userId) {
  const s = String(name || '').trim();
  // 名前が ID のままの人は本人の名前が分からない人。@ハンドルは本人が付けた名前なので使う
  if (!s || (s === String(userId || '').trim() && !s.startsWith('@')) || isNiconicoAnonymousUserId(userId)) return '';
  if (FILLED_IN_NAME_RE.test(s) || isGenericComeviewName(s) || isNiconicoGuestPlaceholderNickname(s) || isNiconicoAutoUserPlaceholderNickname(s)) return '';
  return firstGrapheme(s.replace(/^[^\p{L}\p{N}]+/u, '') || s).toUpperCase();
}

const REMEMBER_MAX = 20_000;
/** @type {Map<string, string>} 人の鍵 → 丸に入れる1文字 */
const letters = new Map();

/**
 * この人の名前を知らせる。先に分かった名前を使い続ける(画面を見ている間に丸の文字を変えない)。
 * @param {unknown} userId
 * @param {unknown} name
 */
export function noteFaceName(userId, name) {
  const key = personFaceKey(userId);
  if (!key || !name || letters.has(key)) return;
  const letter = letterOfName(name, userId);
  if (!letter) return;
  letters.set(key, letter);
  if (letters.size > REMEMBER_MAX) letters.delete(/** @type {string} */ (letters.keys().next().value));
}

/** 名前の控え(nls_user_comment_profile_v1 の形)をまとめて知らせる。 @param {Record<string, { nickname?: unknown }> | null | undefined} profiles */
export function noteFaceNamesFromProfiles(profiles) {
  for (const uid in profiles || {}) noteFaceName(uid, profiles?.[uid]?.nickname);
}

/** 丸に入れる1文字。名前を知らない人は ''。 @param {unknown} userId */
export function faceLetterOf(userId) {
  return letters.size ? letters.get(personFaceKey(userId)) || '' : '';
}

/**
 * 頭文字の丸の絵。書き出すレポートへ文字列のまま埋め込む(faceOnError.js)ので、この関数の外にある物を使わない。
 * 色はどれも、白い文字が読める濃さ(コントラスト比 4.5 以上)。
 * @param {string} letter
 * @param {number} seed 人の鍵から作った数字(identiconSeed)
 * @returns {string}
 */
export function letterFaceSvg(letter, seed) {
  const colors = ['#a13a32', '#9c4a1a', '#7d5a12', '#4f6b1f', '#23703f', '#1b6f68', '#1f6690', '#33539e', '#5b46a0', '#84398f', '#a0356a', '#5c5f66'];
  const text = letter.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${colors[seed % colors.length]}"/>` +
    `<text x="32" y="33" fill="#fff" font-family="sans-serif" font-size="36" font-weight="700" text-anchor="middle" dominant-baseline="central">${text}</text></svg>`;
}

export function clearFaceNamesForTest() {
  letters.clear();
}
