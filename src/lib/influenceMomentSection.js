/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力のある人のコメント章の HTML
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / コメント本文
 * 【書けるstorageキー】なし
 * 【正本宣言】窓の長さは influenceMomentAnalytics.js。ここは表示だけ
 *
 * influenceMomentSection.js — マーケレポートの章。記録が無い欄は出さない。
 */

import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { faceOnErrorAttr } from './faceOnError.js';
import { formatInfluencePace, INFLUENCE_MOMENT_WINDOW_MS } from './influenceMomentAnalytics.js';
import { operatorDisplayName } from './marketingOperatorReport.js';
import { isSafeForeignProfileUrl } from './personDisplayResolver.js';
import { FOLLOWER_NOUN } from './platform/followerCountSample.js';
import { resolveReportUserThumbSrc } from './reportUserThumb.js';
import { isTwLogin } from './twitch/twIrcParse.js';
import { buildUserProfileLinkedLabelHtml } from './userProfileLinkHtml.js';
import { buildYtChannelUrl } from './youtube/ytSupportRanking.js';

/**
 * @param {number} ms
 */
function clock(ms) {
  const d = new Date(ms);
  const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

/**
 * @param {string} platformId
 */
function nounFor(platformId) {
  const table = /** @type {Record<string, string>} */ (FOLLOWER_NOUN);
  return table[platformId] || 'フォロワー';
}

/**
 * @param {number} before
 * @param {number} after
 */
function formatChange(before, after) {
  const diff = after - before;
  const sign = diff > 0 ? '+' : '';
  return `${before.toLocaleString('ja-JP')} → ${after.toLocaleString('ja-JP')} (${sign}${diff.toLocaleString('ja-JP')})`;
}

/**
 * ニコニコ以外の仮の数字 ID を、ニコニコのユーザーページにはしない。
 * @param {string} platformId
 * @param {import('./influenceMomentAnalytics.js').InfluenceMoment} moment
 * @param {string} name
 */
function personLabelHtml(platformId, moment, name) {
  if (platformId === 'niconico' || platformId === '') return buildUserProfileLinkedLabelHtml(moment.userId, name);
  const label = escapeHtml(name);
  let href = '';
  if (platformId === 'youtube') href = buildYtChannelUrl(moment.serviceId);
  else if (platformId === 'twitch' && isTwLogin(moment.login)) href = `https://www.twitch.tv/${moment.login.toLowerCase()}`;
  if (!href || !isSafeForeignProfileUrl(href, platformId)) return label;
  return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" class="nl-user-profile-link">${label}</a>`;
}

/**
 * @param {import('./influenceMomentAnalytics.js').InfluenceMomentAnalysis | null | undefined} analysis
 * @param {{ maskShare?: boolean, identiconResolver?: (uid: string, size?: number) => string }} [opts]
 * @returns {string}
 */
export function renderInfluenceMomentSection(analysis, opts = {}) {
  const moments = analysis && Array.isArray(analysis.moments) ? analysis.moments : [];
  if (!moments.length) return '';
  const platformId = String(analysis?.platformId || '');
  const noun = analysis?.noun || nounFor(platformId);
  const minutes = INFLUENCE_MOMENT_WINDOW_MS / 60_000;
  const maskShare = opts.maskShare === true;
  const cards = moments.map((m) => {
    const name = operatorDisplayName(
      {
        name: m.nickname,
        nickname: m.nickname,
        uid: m.userId,
        userId: m.userId,
        login: m.login,
        platformId,
      },
      { platformId, maskShare },
    );
    const nameHtml = maskShare ? escapeHtml(name) : personLabelHtml(platformId, m, name);
    const thumbSrc = maskShare
      ? ''
      : resolveReportUserThumbSrc({
        userId: m.userId,
        avatarUrl: m.avatarUrl,
        identiconResolver: opts.identiconResolver,
        platformId,
      });
    const thumb = thumbSrc
      ? `<img class="mkt-gift-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, m.userId)}>`
      : '<span class="mkt-gift-thumb mkt-gift-thumb--empty"></span>';
    const lines = [`${noun} ${m.followerCount.toLocaleString('ja-JP')}`];
    const change = m.change;
    if (change) {
      const paceBefore = formatInfluencePace(change.commentsBefore);
      const paceAfter = formatInfluencePace(change.commentsAfter);
      if (paceBefore && paceAfter) {
        lines.push('前後の変化');
        lines.push(`コメント 前${minutes}分 ${paceBefore}件/分 → 後${minutes}分 ${paceAfter}件/分`);
      }
      if (change.peopleBefore != null && change.peopleAfter != null) {
        lines.push(`コメントした人 前${minutes}分 ${change.peopleBefore.toLocaleString('ja-JP')}人 → 後${minutes}分 ${change.peopleAfter.toLocaleString('ja-JP')}人`);
      }
      if (change.streamerBefore != null && change.streamerAfter != null) {
        lines.push(`配信者の${noun} ${formatChange(change.streamerBefore, change.streamerAfter)}`);
      }
    }
    const body = lines.map((line) => `<div class="mkt-gm-delta">${escapeHtml(line)}</div>`).join('');
    return `<div class="mkt-gm-card">
<div class="mkt-gm-time">${escapeHtml(clock(m.at))}</div>
<div class="mkt-gm-gift">${thumb}<span class="mkt-gm-sender">${nameHtml}さんがコメントした</span></div>
${body}
</div>`;
  }).join('');
  const omitted = Math.max(0, Math.floor(Number(analysis?.omitted) || 0));
  const more = omitted > 0 ? `<p class="mkt-note">ほか ${omitted.toLocaleString('ja-JP')}件は載せていません。</p>` : '';
  return `<section class="mkt-section mkt-gift-moments mkt-influence-moments">
<h2>影響力のある人のコメント</h2>
<p class="mkt-note">前${minutes}分と後${minutes}分が記録の範囲に揃ったコメントだけ前後の変化を出します。</p>
<style>.mkt-influence-moments .mkt-gm-card{color:#e2e8f0}.mkt-shell--warm .mkt-influence-moments .nl-user-profile-link{color:#93c5fd}</style>
<div class="mkt-gm-cards" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))">${cards}</div>${more}
</section>`;
}
