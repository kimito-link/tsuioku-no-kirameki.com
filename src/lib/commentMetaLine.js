// commentMetaLine.js — コメント 1 件の下に出す小さな灰色の 1 行(返信先・👍・コメントに付いたギフト)。純関数・通信なし。
// v0.1.2272(TNKC-49): 例「↩ ゆっくり太郎 ・ 👍1.2万 ・ 🎁 バラ ×3」。何も無ければ ''(空の行は出さない)。
//   どのサービスの行でも、まず commentMetaOf で同じ形 CommentMeta にそろえてから文字にする(サービスごとの違いはここだけ)。
//   今取れているもの: 返信先・👍 は YouTube の動画のコメントだけ。ギフトは「本文のあるコメントに付いたもの」だけ
//   (YouTube のスーパーチャット・Twitch の Bits・Kick の Kicks・ツイキャス/ふわっち などの名前つきギフトに書かれた一言)。
//   ギフトだけの行(本文が自動の「バラ ×3」など)は、もう別のギフトの行・ギフトの欄に出ているので重ねない。
import { parseLikeText } from './likeText.js';
import { isYtGiftOnlyCommentRow } from './youtube/ytGiftOnlyRow.js';

/**
 * @typedef {{
 *   replyToName: string,
 *   likeCount: number,
 *   giftName: string,
 *   giftCount: number,
 *   giftHasMessage: boolean,
 * }} CommentMeta
 */

const NAME_MAX = 12;
const GIFT_COUNT_MAX = 99999;

/** @type {Intl.Segmenter | null} */
let segmenter = null;
/** @param {string} s @returns {string[]} */
function graphemes(s) {
  try {
    if (!segmenter && typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  } catch {
    segmenter = null;
  }
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

/**
 * 名前を短くする(前後と続きの空白をまとめ、先頭の @ を 1 つ取り、max 文字(書記素)を超えたら max 文字 + …)。
 * @param {unknown} name
 * @param {number} [max]
 * @returns {string}
 */
export function shortName(name, max = NAME_MAX) {
  if (typeof name !== 'string') return '';
  const limit = Number.isInteger(max) && max > 0 ? max : NAME_MAX;
  let s = name.trim();
  if (s.startsWith('@')) s = s.slice(1);
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const g = graphemes(s);
  return g.length <= limit ? s : `${g.slice(0, limit).join('')}…`;
}

// 末尾の個数: 「×」「✕」はいつでも、英字の x / X は前に空白があるときだけ(「Xbox360」「Box3」を個数にしない)
const TRAILING_COUNT_RE = /^(.+?)(?:\s*[×✕]\s*|\s+[xX]\s*)([0-9０-９]+)$/;

/**
 * 「バラ ×3」→ { name:'バラ', count:3 }。個数が無ければ 1。文字列でない・空なら { name:'', count:0 }。
 * @param {unknown} raw
 * @returns {{ name: string, count: number }}
 */
export function parseGift(raw) {
  if (typeof raw !== 'string') return { name: '', count: 0 };
  const s = raw.trim();
  if (!s) return { name: '', count: 0 };
  const m = TRAILING_COUNT_RE.exec(s);
  if (!m) return { name: s, count: 1 };
  const name = m[1].trim();
  if (!name) return { name: s, count: 1 };
  const n = Number.parseInt(m[2].replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)), 10);
  return { name, count: Number.isFinite(n) ? Math.min(GIFT_COUNT_MAX, Math.max(1, n)) : 1 };
}

/** @param {number} n */
function likeText(n) {
  if (n < 10000) return String(n);
  const v = Math.floor(n / 1000) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/**
 * CommentMeta → 1 行の文字。返信先の名前は shortName で 1 回だけ短くする(二重に切らない)。
 * ギフトは giftHasMessage が true のときだけ(本文の無いギフトは別の行に出ている)。
 * @param {Partial<CommentMeta> | null | undefined} meta
 * @returns {string}
 */
export function commentMetaLine(meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  /** @type {string[]} */
  const parts = [];
  const reply = shortName(m.replyToName);
  if (reply) parts.push(`↩ ${reply}`);
  const likes = m.likeCount;
  if (typeof likes === 'number' && Number.isInteger(likes) && likes > 0) parts.push(`👍${likeText(likes)}${likes >= 10000 ? '万' : ''}`);
  if (m.giftHasMessage === true && typeof m.giftName === 'string') {
    const name = m.giftName.replace(/\s+/g, ' ').trim();
    if (name) {
      const c = m.giftCount;
      parts.push(`🎁 ${name}${typeof c === 'number' && Number.isInteger(c) && c >= 2 ? ` ×${Math.min(GIFT_COUNT_MAX, c)}` : ''}`);
    }
  }
  return parts.join(' ・ ');
}

/** 金額の書き方(円にしない・その通貨のまま)。 @param {number} amount @param {string} currency */
function amountLabel(amount, currency) {
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return '';
  const cur = String(currency || '').toUpperCase();
  if (cur === 'BITS') return `${a.toLocaleString('ja-JP')} Bits`;
  if (cur === 'KICKS') return `${a.toLocaleString('ja-JP')} KICKs`;
  if (/^[A-Z]{3}$/.test(cur)) {
    try {
      return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: cur }).format(a);
    } catch {
      /* 知らない通貨コード */
    }
  }
  return '';
}

/** @param {unknown} v */
function posInt(v) {
  const n = Number(v);
  return typeof v !== 'boolean' && v != null && v !== '' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * どのサービスの行でも、今ある項目だけから CommentMeta を作る(新しく取らない・保存しない)。
 *   ・動画のコメント(videoCommentDetail): replyTo・likeCount / likes(「1.2万」)
 *   ・ライブの記録の行(ytNicoShim の形): ytKind 'superchat' で本文があり、ギフトだけの行でないときだけギフト
 *     名前: ytGiftName(ツイキャス・ふわっち 等)> 金額(スーパーチャット ¥500 / 500 Bits / 100 Kicks)
 * @param {any} row
 * @returns {CommentMeta}
 */
export function commentMetaOf(row) {
  /** @type {CommentMeta} */
  const out = { replyToName: '', likeCount: 0, giftName: '', giftCount: 0, giftHasMessage: false };
  if (!row || typeof row !== 'object') return out;
  const replyTo = typeof row.replyToName === 'string' && row.replyToName.trim()
    ? row.replyToName
    : (typeof row.replyTo === 'string' ? row.replyTo : '');
  if (replyTo) out.replyToName = replyTo.trim().slice(0, 80);
  const lc = posInt(row.likeCount);
  if (lc) out.likeCount = lc;
  else if (typeof row.likes === 'string' && row.likes.trim()) {
    const p = parseLikeText(row.likes);
    if (p.state === 'ok' && p.value != null && p.value > 0) out.likeCount = Math.floor(p.value);
  }
  if (String(row.ytKind || '') === 'superchat') {
    const text = String(row.text || '').trim();
    const platform = String(row.ytPlatform || '');
    const named = parseGift(String(row.ytGiftName || ''));
    let name = named.name;
    let count = Math.max(posInt(row.ytGiftCount), named.count > 1 ? named.count : 0);
    if (!name) {
      const amt = amountLabel(Number(row.ytAmount), String(row.ytCurrency || ''));
      if (amt) name = platform && platform !== 'youtube' ? amt : `スーパーチャット ${amt}`;
      count = 0;
    }
    if (name) {
      out.giftName = name.slice(0, 60);
      out.giftCount = count;
      // 本文がギフトの名前だけ(「バラ」「バラ ×3」)なら、ギフトだけの行=一言は無い
      //   Twitch の Bits は本文に「Cheer100」の印が入るので、印だけなら一言は無い
      const words = String(row.ytCurrency || '').toUpperCase() === 'BITS' ? text.replace(/(?:^|\s)[A-Za-z]+\d+(?=\s|$)/g, ' ').trim() : text;
      out.giftHasMessage = !!words && !isYtGiftOnlyCommentRow(row) && text !== name && text !== `${name} ×${count}`;
    }
  }
  return out;
}

/**
 * 行 → 1 行の文字(無ければ '')。
 * @param {any} row
 * @returns {string}
 */
export function commentMetaLineOf(row) {
  return commentMetaLine(commentMetaOf(row));
}
