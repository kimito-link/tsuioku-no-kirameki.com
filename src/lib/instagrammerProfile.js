/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】保存済みの Instagram の投稿のカードから、レポートに出すインスタグラマーのプロフィールを決めること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【正本宣言】インスタグラマーのプロフィールの項目と「未取得」の出し方はここだけ。
 *   数字は保存されたカードと、この端末に保存済みのフォロワー数の控えだけを使う。無い値は作らず「未取得」。
 */

import { escapeHtml } from './htmlEscape.js';
import { videoMetricCount } from './videoWatch/videoFacts.js';
import { igProfileUrl } from './instagram/igParse.js';
import { readInfluenceCount } from './influentialViewer.js';

export const INSTAGRAMMER_MISSING = '未取得';

/** @param {unknown} n */
const num = (n) => {
  const v = videoMetricCount(n);
  return v == null ? INSTAGRAMMER_MISSING : v.toLocaleString('ja-JP');
};

/**
 * 反応率 = (いいね + コメント) ÷ フォロワー数。どれかが未取得、またはフォロワー数が 0 なら null。
 * @param {number | null} likes
 * @param {number | null} comments
 * @param {number | null} followers
 */
export function instagrammerEngagementRate(likes, comments, followers) {
  if (likes == null || comments == null || followers == null || followers <= 0) return null;
  return (likes + comments) / followers;
}

/** @param {number | null} rate */
export function instagrammerEngagementText(rate) {
  if (rate == null) return INSTAGRAMMER_MISSING;
  return `${(Math.round(rate * 1000) / 10).toLocaleString('ja-JP')}%`;
}

/**
 * 保存済みの投稿のカード1枚から、プロフィールの値。Instagram のカードでなければ null。
 * @param {any} wrap 保存済みのカードの包み { videoId, card }
 * @param {{ influenceCache?: unknown, nowMs?: number }} [opts]
 */
export function instagrammerProfileFromCard(wrap, opts = {}) {
  const card = wrap && typeof wrap === 'object' && wrap.card && typeof wrap.card === 'object' ? wrap.card : null;
  if (!card || String(card.platform || '') !== 'instagram') return null;
  const facts = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const username = String(card.ownerId || '').trim().replace(/^@/, '');
  const name = String(card.ownerName || '').trim();
  const icon = /^https:\/\//.test(String(card.ownerIconUrl || '')) ? String(card.ownerIconUrl) : '';
  const likes = videoMetricCount(facts.likes);
  const comments = videoMetricCount(facts.commentTotal);
  const views = videoMetricCount(card.viewCount ?? facts.views);
  let followers = videoMetricCount(facts.followers);
  if (followers == null && username) {
    const saved = readInfluenceCount(opts.influenceCache, `ig:${username.toLowerCase()}`, opts.nowMs ?? Date.now());
    followers = typeof saved === 'number' ? saved : null;
  }
  const pageKey = String(wrap.videoId || card.pageKey || card.videoId || '');
  const code = pageKey.startsWith('igpost:') ? pageKey.slice('igpost:'.length) : '';
  return {
    username,
    name,
    iconUrl: icon,
    profileUrl: igProfileUrl(username),
    postUrl: code ? `https://www.instagram.com/p/${code}/` : '',
    followers,
    likes,
    comments,
    views,
    engagement: instagrammerEngagementRate(likes, comments, followers),
    savedAt: Number(wrap.at) > 0 ? Number(wrap.at) : null,
  };
}

/** @param {ReturnType<typeof instagrammerProfileFromCard>} p */
export function instagrammerProfileHtml(p) {
  if (!p) return '';
  const nameText = p.name || p.username || INSTAGRAMMER_MISSING;
  const nameHtml = p.profileUrl
    ? `<a href="${escapeHtml(p.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(nameText)}</a>`
    : escapeHtml(nameText);
  const iconHtml = p.iconUrl
    ? `<img src="${escapeHtml(p.iconUrl)}" alt="" width="48" height="48" style="border-radius:50%;vertical-align:middle;margin-right:8px">`
    : '';
  const rows = [
    ['名前', `${iconHtml}${nameHtml}`],
    ['アカウント', escapeHtml(p.username ? `@${p.username}` : INSTAGRAMMER_MISSING)],
    ['フォロワー', escapeHtml(num(p.followers))],
    ['この投稿のいいね', escapeHtml(num(p.likes))],
    ['この投稿のコメント', escapeHtml(num(p.comments))],
    ['この投稿の再生', escapeHtml(num(p.views))],
    ['反応率（いいね＋コメント）÷フォロワー', escapeHtml(instagrammerEngagementText(p.engagement))],
  ];
  return `<h3>インスタグラマーのプロフィール</h3>
<p class="mkt-note">この端末に保存した投稿の記録にある値です。読めていない項目は「未取得」と書いています。反応率は、いいねとコメントの合計をフォロワー数で割った値です。</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><tbody>${rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>`;
}
