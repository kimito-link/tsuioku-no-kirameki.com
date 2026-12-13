/**
 * streamerRankingShare.js — 配信者ごとの応援者順位(/live/total/?streamer=<ID>)を X に流す下書きの純関数。
 *
 * ★なぜ要るか(2026-12-13)
 *   配信者が「今週いちばん応援してくれた人」へお礼を言う場面で、そのまま順位ページを貼れるようにする。
 *   投稿を見た人が順位ページへ来る入口にもなる。
 *
 * ■ この箱に入るもの: 「配信者名・期間・各欄の 1 位 → 本文 / ページ URL / intent URL」の変換だけ。
 *   intent URL の組み立ては xIntentUrl.js を呼ぶ(ここで書き直さない)。
 * ■ 本文に数値(pt・件)は入れない。投稿した瞬間から古くなる値は載せない(live-ranking-share-DESIGN と同じ方針)。
 *
 * @module streamerRankingShare
 */

import { buildXIntentUrl } from './xIntentUrl.js';
import { trimToCodePoints as trimTo } from './liveRankingView.js';

export const STREAMER_TOTAL_PAGE_URL = 'https://tsuioku-no-kirameki.com/live/total/';
export const STREAMER_SHARE_HASHTAGS = ['ニコ生'];
/** 配信者名・応援者名の上限(コードポイント)。X の 280(全角は 2)に収めるため。 */
export const SHARE_STREAMER_NAME_MAX = 18;
export const SHARE_SUPPORTER_NAME_MAX = 12;

const STREAMER_ID_RE = /^[1-9]\d{0,17}$/;

/** @type {Record<string, string>} */
const PERIOD_LABEL = { week: '今週', month: '今月', all: '全期間' };
const KINDS = [
  { kind: 'gift', title: 'ギフト' },
  { kind: 'ad', title: '広告' },
  { kind: 'comment', title: 'コメント' }
];

/** URL の ?period= に載せる期間。今週は既定なので載せない。 */
const URL_PERIODS = new Set(['month', 'all']);

/**
 * URL の ?period= を期間に直す。知らない値・無しは今週。
 * @param {unknown} v
 * @returns {'week'|'month'|'all'}
 */
export function periodFromQuery(v) {
  const s = String(v ?? '');
  return URL_PERIODS.has(s) ? /** @type {'month'|'all'} */ (s) : 'week';
}

/**
 * 順位ページの URL。ID が数字でなければ全体ページ。
 * 期間が今月・全期間なら ?period= も付ける(シェアの本文「（今月）」と開いた画面をそろえるため)。
 * @param {unknown} id
 * @param {unknown} [period]
 */
export function streamerTotalPageUrl(id, period) {
  const s = String(id ?? '');
  const q = [];
  if (STREAMER_ID_RE.test(s)) q.push(`streamer=${s}`);
  const p = periodFromQuery(period);
  if (p !== 'week') q.push(`period=${p}`);
  return q.length ? `${STREAMER_TOTAL_PAGE_URL}?${q.join('&')}` : STREAMER_TOTAL_PAGE_URL;
}

/**
 * 下書きの本文。1 行目は「〇〇の応援者(今週)」、続けて各欄の 1 位の名前(いる欄だけ)。
 * @param {{ streamer?: { id?: unknown, name?: unknown }|null, boards?: any }|null|undefined} data
 * @param {string} period 'week' | 'month' | 'all'
 * @returns {string}
 */
export function streamerRankingShareText(data, period) {
  const st = data && data.streamer ? data.streamer : null;
  const name = trimTo(st ? (st.name || st.id) : '', SHARE_STREAMER_NAME_MAX);
  const label = PERIOD_LABEL[period] || PERIOD_LABEL.week;
  const head = name ? `${name}の応援者（${label}）` : `配信の応援者（${label}）`;
  const lines = [head];
  for (const k of KINDS) {
    const board = data && data.boards && data.boards[k.kind] ? data.boards[k.kind][period] : null;
    const top = board && Array.isArray(board.rows) ? board.rows[0] : null;
    const who = top ? trimTo(top.name || top.uid, SHARE_SUPPORTER_NAME_MAX) : '';
    if (who) lines.push(`${k.title}1位 ${who}さん`);
  }
  return lines.join('\n');
}

/**
 * 「X でシェア」の href。
 * @param {{ streamer?: { id?: unknown, name?: unknown }|null, boards?: any }|null|undefined} data
 * @param {string} period
 * @returns {string}
 */
export function streamerRankingShareUrl(data, period) {
  const id = data && data.streamer ? data.streamer.id : '';
  return buildXIntentUrl({
    text: streamerRankingShareText(data, period),
    url: streamerTotalPageUrl(id, period),
    hashtags: STREAMER_SHARE_HASHTAGS
  });
}
