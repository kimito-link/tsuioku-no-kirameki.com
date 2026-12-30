/**
 * streamerTotalOgHtml.js — 配信者ごとの応援者順位(/live/total/?streamer=<ID>)の OGP カード用 HTML(純関数)。
 *
 * ★なぜ要るか(2026-12-13)
 *   「この順位を X でシェア」(streamerRankingShare.js)で貼られたリンクが、X や Discord で
 *   「総合ランキング」の汎用カードのまま出ると、誰の順位なのか分からない。カードの見出しに配信者名を入れる。
 *
 * ■ 出す: 配信者名だけ(順位一覧 API が公開している値)。
 *   出さない: 応援者名・数値。カードは初回取得を保持するので投稿後に古くなる値は載せない(liveOgHtml と同じ方針)。
 * ■ 画面遷移の仕掛け(スクリプト・meta の自動移動)は一切入れない。body は一言とリンクだけ。
 * ■ 全 content は escapeHtml。配信者が分からないときは /live/total/ と同じ汎用カード。
 *
 * @module streamerTotalOgHtml
 */

import { escapeHtml } from './htmlText.js';
import { trimToCodePoints } from './liveRankingView.js';
import { streamerTotalPageUrl, SHARE_STREAMER_NAME_MAX } from './streamerRankingShare.js';

export const STREAMER_TOTAL_OG_IMAGE = 'https://tsuioku-no-kirameki.com/images/og-live-total.png';
/** 汎用カードの見出し・説明(/live/total/index.html の og:* と同文)。 */
export const TOTAL_OG_TITLE = '総合ランキング（ギフト・広告・コメント）';
export const TOTAL_OG_DESCRIPTION = '配信をまたいで一番応援している人。今週・今月・全期間。';
const SITE_NAME = '追憶のきらめき ランキング';
const STREAMER_ID_RE = /^[1-9]\d{0,17}$/;

/**
 * 配信者ごとの順位の見出し(カードの og:title とページのタブ名で同じ文を使う)。名前が空なら総合の見出し。
 * @param {unknown} name
 * @returns {string}
 */
export function streamerTotalHeadline(name) {
  const n = trimToCodePoints(name, SHARE_STREAMER_NAME_MAX);
  return n ? `${n}の応援者ランキング（ギフト・広告・コメント）` : TOTAL_OG_TITLE;
}

/**
 * @param {{ id?: unknown, name?: unknown, period?: unknown }} [input] 配信者 ID・名前(空なら汎用カード)・期間
 * @returns {string} 完全な HTML 文字列
 */
export function buildStreamerTotalOgHtml(input) {
  const id = String((input && input.id) ?? '');
  const name = STREAMER_ID_RE.test(id) ? trimToCodePoints(input && input.name, SHARE_STREAMER_NAME_MAX) : '';
  const title = streamerTotalHeadline(name);
  const desc = name
    ? `${name}の配信を、ギフト・広告・コメントで一番応援している人。今週・今月・全期間。`
    : TOTAL_OG_DESCRIPTION;
  const url = streamerTotalPageUrl(name ? id : '', input && input.period);

  const t = escapeHtml(title);
  const d = escapeHtml(desc);
  const u = escapeHtml(url);
  const img = escapeHtml(STREAMER_TOTAL_OG_IMAGE);
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8">'
    + `<title>${t}</title><meta name="robots" content="noindex">`
    + `<meta property="og:type" content="website"><meta property="og:site_name" content="${escapeHtml(SITE_NAME)}">`
    + `<meta property="og:url" content="${u}">`
    + `<meta property="og:title" content="${t}"><meta property="og:description" content="${d}">`
    + `<meta property="og:image" content="${img}"><meta property="og:image:type" content="image/png">`
    + `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`
    + `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">`
    + `<meta name="twitter:image:alt" content="${escapeHtml(SITE_NAME)}">`
    + `</head><body><p>${t}</p>`
    + `<p><a href="${u}">追憶のきらめき ランキングで、応援している人を見る</a></p>`
    + '</body></html>';
}

/**
 * 配信者一覧(live:total:streamer の index = { id: [name, at, icon] })から名前を引く。壊れていれば ''。
 * @param {unknown} index
 * @param {string} id
 * @returns {string}
 */
export function streamerNameFromIndex(index, id) {
  if (!index || typeof index !== 'object' || !STREAMER_ID_RE.test(id)) return '';
  const row = /** @type {Record<string, unknown>} */ (index)[id];
  return Array.isArray(row) && typeof row[0] === 'string' ? row[0] : '';
}
