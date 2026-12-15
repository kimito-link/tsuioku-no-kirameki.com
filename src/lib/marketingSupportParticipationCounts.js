/**
 * マーケ分析・HTMLレポート先頭 KPI: ギフト投げ主・広告した人の人数。
 */

import { isAnonymousStyleNicoUserId } from '../domain/user/identity.js';
import { parseNicoadCommentText } from './parseGiftComment.js';
import { computeCommentParticipationPct } from './audienceEngagementGap.js';

/**
 * @param {unknown} uid
 * @returns {boolean}
 */
function isNumericUserId(uid) {
  return /^\d{5,14}$/.test(String(uid || '').trim());
}

/**
 * アイテムを投げた人の人数（ポップアップ「N 人を記録中」とマーケ・HTML レポート「アイテムを投げた人」の正本）。
 *
 * - 番号ID（数値）の人: 送り主一覧・個別イベント・公式履歴をまとめて1人ずつ。
 * - 匿名の人: 送り主一覧と公式履歴のキー（`a:hash` や、IDが無いときの `__anon_<名前>`）で1人ずつ。
 *   匿名でもアイテムを投げた本人なので人数に入れる（広告した人も匿名を名前で数えている）。
 *   `__anon_<名前>` は同じ名前の匿名が1人にまとまる（少なめに出る側）。
 * - 個別イベントの ID 無しは数えない（イベント1回ごとに別人扱いになり、多く出るため）。
 *
 * @param {readonly { userId?: unknown }[]|null|undefined} giftUsers
 * @param {readonly { userId?: unknown }[]|null|undefined} [giftEvents]
 * @param {readonly { userId?: unknown }[]|null|undefined} [giftHistoryThrows]
 * @returns {{ total: number, identified: number, anonymous: number }}
 */
export function summarizeGiftThrowers(giftUsers, giftEvents, giftHistoryThrows) {
  /** @type {Set<string>} */
  const identified = new Set();
  /** @type {Set<string>} */
  const anonymous = new Set();
  for (const list of [giftUsers, giftHistoryThrows]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const uid = String(raw?.userId || '').trim();
      if (!uid) continue;
      if (isNumericUserId(uid)) identified.add(uid);
      else anonymous.add(uid);
    }
  }
  if (Array.isArray(giftEvents)) {
    for (const raw of giftEvents) {
      const uid = String(raw?.userId || '').trim();
      if (isNumericUserId(uid)) identified.add(uid);
    }
  }
  return {
    total: identified.size + anonymous.size,
    identified: identified.size,
    anonymous: anonymous.size
  };
}

/**
 * @param {readonly { userId?: unknown }[]|null|undefined} giftUsers
 * @param {readonly { userId?: unknown }[]|null|undefined} [giftEvents]
 * @param {readonly { userId?: unknown }[]|null|undefined} [giftHistoryThrows]
 * @returns {number}
 */
export function countUniqueGiftThrowers(giftUsers, giftEvents, giftHistoryThrows) {
  return summarizeGiftThrowers(giftUsers, giftEvents, giftHistoryThrows).total;
}

/**
 * @param {readonly { userId?: unknown, nickname?: unknown, name?: unknown, contribution?: unknown, score?: unknown }[]|null|undefined} adContributionRanking
 * @param {readonly { text?: unknown }[]|null|undefined} [comments]
 * @returns {number}
 */
export function countUniqueAdContributors(adContributionRanking, comments) {
  /** @type {Set<string>} */
  const keys = new Set();
  for (const raw of Array.isArray(adContributionRanking) ? adContributionRanking : []) {
    const uid = String(raw?.userId || '').trim();
    const contribution = Math.max(
      Number(raw?.contribution) || 0,
      Number(raw?.score) || 0
    );
    if (!Number.isFinite(contribution) || contribution <= 0) continue;
    if (uid && !isAnonymousStyleNicoUserId(uid)) {
      keys.add(isNumericUserId(uid) ? `uid:${uid}` : `id:${uid}`);
      continue;
    }
    const name = String(raw?.nickname ?? raw?.name ?? '').trim();
    if (name) keys.add(`name:${name}`);
  }
  if (keys.size > 0) return keys.size;

  for (const c of Array.isArray(comments) ? comments : []) {
    const parsed = parseNicoadCommentText(String(c?.text ?? '').trim());
    if (!parsed?.sender) continue;
    keys.add(`nicoad:${parsed.sender}`);
  }
  return keys.size;
}

/**
 * @param {{
 *   giftUsers?: readonly unknown[],
 *   giftEvents?: readonly unknown[],
 *   giftHistoryThrows?: readonly unknown[],
 *   adContributionRanking?: readonly unknown[],
 *   comments?: readonly unknown[]
 * }} input
 * @returns {{
 *   uniqueGiftThrowers: number,
 *   anonymousGiftThrowers: number,
 *   uniqueAdContributors: number,
 *   giftParticipationPct: number,
 *   adParticipationPct: number
 * }}
 */
export function resolveMarketingSupportParticipationCounts(input = {}) {
  const gift = summarizeGiftThrowers(
    input.giftUsers,
    input.giftEvents,
    input.giftHistoryThrows
  );
  const uniqueAdContributors = countUniqueAdContributors(
    input.adContributionRanking,
    input.comments
  );
  return {
    uniqueGiftThrowers: gift.total,
    anonymousGiftThrowers: gift.anonymous,
    uniqueAdContributors,
    giftParticipationPct: 0,
    adParticipationPct: 0
  };
}

/**
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 * @param {ReturnType<typeof resolveMarketingSupportParticipationCounts>} support
 * @returns {{ giftParticipationPct: number, adParticipationPct: number }}
 */
export function supportParticipationPctAgainstVisitors(gap, support) {
  const visitors = Number(gap?.totalVisitors) || 0;
  if (visitors <= 0) {
    return { giftParticipationPct: 0, adParticipationPct: 0 };
  }
  return {
    giftParticipationPct: computeCommentParticipationPct(
      support.uniqueGiftThrowers,
      visitors
    ),
    adParticipationPct: computeCommentParticipationPct(
      support.uniqueAdContributors,
      visitors
    )
  };
}
