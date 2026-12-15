/** @vitest-environment happy-dom */
// ポップアップの人数と、HTML レポート／マーケ分析の人数が、同じ配信で同じになることを固定する。
//   1) 「記録した投稿者（ユニーク）」: 配信者本人のコメントを数えない（レポート・マーケと同じ決まり）
//   2) ギフトの「N 人を記録中」: マーケの「アイテムを投げた人」と同じ数え方（匿名も1人ずつ）
import { describe, expect, it } from 'vitest';
import { buildWatchMetaCardAudienceViewModel } from './buildWatchMetaCardAudienceViewModel.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { aggregationBroadcasterUserId } from './excludeBroadcasterFromCommentEntries.js';
import { buildGiftQuickStatsHtml } from './giftQuickStatsHtml.js';
import { resolveMarketingSupportParticipationCounts } from './marketingSupportParticipationCounts.js';
import { buildAudienceParticipationLeadSectionHtml } from './marketingChartsHtml.js';

const nowMs = 1_700_000_000_000;
const prevForReactions = { viewerCount: null, concurrentEstimated: null };

const comments = [
  { liveId: 'lv1', userId: '10001', text: 'こんばんは', capturedAt: nowMs - 60_000 },
  { liveId: 'lv1', userId: '10002', text: 'わこつ', capturedAt: nowMs - 50_000 },
  { liveId: 'lv1', userId: 'a:hash1', text: '初見です', capturedAt: nowMs - 40_000 },
  { liveId: 'lv1', userId: '10001', text: '888', capturedAt: nowMs - 30_000 },
  // 配信者本人（応援される側）
  { liveId: 'lv1', userId: '99999', text: 'ありがとう！', capturedAt: nowMs - 20_000 }
];

describe('ポップアップとレポート・マーケの人数が揃う', () => {
  it('配信者が分かっているとき、ポップアップの投稿者数はレポートの「コメントした人」と同じ（配信者を数えない）', () => {
    const snapshot = { liveId: 'lv1', viewerCountFromDom: 10, recentActiveUsers: 1, broadcasterUserId: '99999' };
    const vm = buildWatchMetaCardAudienceViewModel(snapshot, { nowMs, prevForReactions, commentEntries: comments });
    const bUid = aggregationBroadcasterUserId(snapshot);
    const gap = analyzeAudienceEngagementGap({ liveId: 'lv1', comments }, { broadcasterUserId: bUid, liveId: 'lv1' });
    const mkt = aggregateMarketingReport(comments, 'lv1', { broadcasterUserId: bUid });
    expect(vm.uniqueUsers.text).toBe('3');
    expect(vm.uniqueUsers.title).toContain('配信者本人は数えない');
    expect(Number(vm.uniqueUsers.text)).toBe(gap.uniqueCommenters);
    expect(Number(vm.uniqueUsers.text)).toBe(mkt.identifiedUsers);
  });

  it('配信者が分からないときは、レポートと同じく誰も除かない', () => {
    const snapshot = { liveId: 'lv1', viewerCountFromDom: 10, recentActiveUsers: 1 };
    const vm = buildWatchMetaCardAudienceViewModel(snapshot, { nowMs, prevForReactions, commentEntries: comments });
    const gap = analyzeAudienceEngagementGap({ liveId: 'lv1', comments }, { broadcasterUserId: aggregationBroadcasterUserId(snapshot), liveId: 'lv1' });
    expect(vm.uniqueUsers.text).toBe('4');
    expect(Number(vm.uniqueUsers.text)).toBe(gap.uniqueCommenters);
  });

  it('ギフトの「N 人を記録中」はマーケの「アイテムを投げた人」と同じ数（匿名の送り主も1人ずつ数える）', () => {
    const giftUsers = [
      { userId: '20001', nickname: 'A', capturedAt: 3 },
      { userId: '20002', nickname: 'B', capturedAt: 2 },
      { userId: '__anon_ななし', nickname: 'ななし', capturedAt: 1 },
      { userId: 'a:hash9', nickname: '184さん', capturedAt: 4 }
    ];
    const giftEvents = [{ userId: '20003' }, { userId: '' }];
    const giftHistoryThrows = [{ userId: '20004' }, { userId: '__anon_ななし' }, { userId: '__anon_むめい' }];
    const support = resolveMarketingSupportParticipationCounts({ giftUsers, giftEvents, giftHistoryThrows });
    const html = buildGiftQuickStatsHtml(giftUsers, { giftEvents, giftHistoryThrows });
    expect(support.uniqueGiftThrowers).toBe(7);
    expect(html).toContain(`${support.uniqueGiftThrowers} 人を記録中`);
    expect(html).toContain('うち匿名 3 人');
    // マーケ・HTML レポートの「アイテムを投げた人」カードも同じ数・匿名の内訳を添える
    const lead = buildAudienceParticipationLeadSectionHtml(
      { level: 'unknown', totalVisitors: 0, uniqueCommenters: 0 },
      /** @type {any} */ ({ uniqueUsers: 0, identifiedUsers: 0 }),
      { supportParticipation: support }
    );
    const card = new DOMParser().parseFromString(lead, 'text/html').querySelector('.mkt-participation-lead-card--gift');
    expect(card?.querySelector('.mkt-participation-lead-card__value')?.textContent).toBe('7人');
    expect(card?.querySelector('.mkt-participation-lead-card__hint')?.textContent).toBe('手元記録のギフト送り主（うち匿名 3 人）');
  });
});
