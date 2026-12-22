// likeText.js — コメントの「高評価」の表示(「4」「1.2万」「1.5K」など)を数にする(純関数・通信なし)。
// v0.1.2270(TNKC-50): 会場モードの動画の吹き出しに小さく「👍N」を出すため。0 や読めないときは何も出さない。

import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from './jaCompoundCount.js';

const MULTIPLIER_BY_UNIT = new Map([
  ['万', 10_000],
  ['億', 100_000_000],
  ['K', 1_000],
  ['M', 1_000_000],
]);

// 先頭の数を 1 つ読む。「1万2345」のような数は丸ごと(1 つめの括弧)、それ以外は数と単位(2・3 つめ)。
const LIKE_NUMBER_RE = new RegExp(
  String.raw`(${JA_COMPOUND_COUNT_SOURCE})|(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)\s*(?:(万|億|[KkMm])(?![A-Za-z]))?`,
);

/**
 * @typedef {{ value: number | null, exact: boolean, state: 'unknown' | 'zero' | 'ok' }} LikeTextParse
 */

/**
 * 表示の文字(全角数字・「,」・「万」「K」など)から高評価の数を読む。分からなければ state:'unknown'。
 * 「1.2万」のような丸めた表示は exact:false。
 * @param {unknown} text
 * @returns {LikeTextParse}
 */
export function parseLikeText(text) {
  /** @type {LikeTextParse} */
  const unknown = { value: null, exact: false, state: 'unknown' };
  if (typeof text !== 'string') return unknown;
  const s = text
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ',')
    .replace(/．/g, '.');
  if (/\d+\.\d+\.\d+/.test(s)) return unknown;
  const m = s.match(LIKE_NUMBER_RE);
  if (!m) return unknown;
  const compound = m[1] ? parseJaCompoundCount(m[1]) : null;
  if (compound) {
    return { value: compound.value, exact: compound.exact, state: compound.value === 0 ? 'zero' : 'ok' };
  }
  if (!m[2]) return unknown;
  const token = m[2].replace(/,/g, '');
  const dot = token.indexOf('.');
  const intPart = dot >= 0 ? token.slice(0, dot) : token;
  const fracPart = dot >= 0 ? token.slice(dot + 1) : '';
  const digits = intPart + fracPart || '0';
  const multiplier = m[3] ? BigInt(MULTIPLIER_BY_UNIT.get(m[3].toUpperCase()) || 1) : 1n;
  const value = Number((BigInt(digits) * multiplier) / 10n ** BigInt(fracPart.length));
  return { value, exact: m[3] === undefined, state: value === 0 ? 'zero' : 'ok' };
}

/**
 * コメント 1 件のいいねの数。likeCount が無ければ表示の文字(likes)を読む。どちらも分からなければ null(0 と混ぜない)。
 *   YouTube は 1 万以上を「1.3万」と丸めて送るので likeCount が入らない。likeCount だけを足すと、いちばん人気の人が 0 になる。
 * @param {any} c
 * @returns {number | null}
 */
export function commentLikeCount(c) {
  const raw = c?.likeCount;
  if (raw != null && String(raw).trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  return parseLikeText(c?.likes).value;
}

/**
 * コメントの並びのいいねの合計。1 件も数が分からなければ null。
 * @param {any} comments
 * @returns {number | null}
 */
export function sumCommentLikes(comments) {
  const known = (Array.isArray(comments) ? comments : []).map(commentLikeCount).filter((n) => n != null);
  return known.length ? known.reduce((/** @type {number} */ a, b) => a + Number(b), 0) : null;
}

/**
 * 札に出す短い数。1 万以上は「1.3万」(丸めた数を 13000 と正確そうに見せない・狭い札からはみ出さない)。
 * @param {number} n
 * @returns {string}
 */
export function likeCountLabel(n) {
  return n < 10000 ? String(n) : `${Math.floor(n / 1000) / 10}万`;
}
