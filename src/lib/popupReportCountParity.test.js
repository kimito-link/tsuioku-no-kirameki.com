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
import { aggregateCommentsByUser } from './userRooms.js';
import { userLaneCandidatesFromStorage } from './userLaneCandidatesFromStorage.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { buildAudienceParticipationLeadSectionHtml, buildMarketingDashboardHtml } from './marketingChartsHtml.js';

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

  it('誰の発言か分からないコメント（ID なし）が混ざっても、横の欄とレポートの人数は同じ（1件=1人にしない）', () => {
    const rows = [...comments, ...[1, 2, 3].map((n) => ({ liveId: 'lv1', commentNo: String(900 + n), userId: '', text: `不明${n}`, capturedAt: nowMs - n * 1000 }))];
    const snapshot = { liveId: 'lv1', viewerCountFromDom: 10, recentActiveUsers: 1, broadcasterUserId: '99999' };
    const vm = buildWatchMetaCardAudienceViewModel(snapshot, { nowMs, prevForReactions, commentEntries: rows });
    const mkt = aggregateMarketingReport(rows, 'lv1', { broadcasterUserId: '99999' });
    expect(vm.uniqueUsers.text).toBe('3');
    expect(mkt.uniqueUsers).toBe(3);
    expect(mkt.unattributedComments).toBe(3);
    expect(mkt.totalComments).toBe(7);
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

// 視聴者のコメント 6 件・配信者 1 件・来場のお知らせ 2 件・本文が空の行 1 件の配信(PR #1548 と同じ記録)。
//   人とコメントの数は、マーケ分析の「総コメント数」と同じ決まり(viewerCommentPace.js の isViewerCommentRow)で数える。
//   来場のお知らせと本文が空の行は、ポップアップでもマーケ分析の「手元記録」でも数えない。
describe('来場のお知らせ・本文が空の行があっても、ポップアップとマーケ分析の数がそろう', () => {
  const t0 = Date.parse('2026-05-29T12:00:00.000Z');
  const rows = [
    { liveId: 'lv1', userId: '1001', text: 'こんばんは', capturedAt: t0 + 60_000 },
    { liveId: 'lv1', userId: '1002', text: 'わこつ', capturedAt: t0 + 120_000 },
    { liveId: 'lv1', userId: 'a:hash1', text: '初見です', capturedAt: t0 + 180_000 },
    { liveId: 'lv1', userId: 'a:hash2', text: 'きたよ', capturedAt: t0 + 200_000 },
    { liveId: 'lv1', userId: '1001', text: '888888', capturedAt: t0 + 240_000, selfPosted: true },
    { liveId: 'lv1', userId: null, text: 'IDなしのコメント', capturedAt: t0 + 250_000 },
    { liveId: 'lv1', userId: '999', text: 'ありがとう！', capturedAt: t0 + 260_000 }, // 配信者
    { liveId: 'lv1', userId: null, text: '「ゲーム」が好きな1人が来場しました', capturedAt: t0 },
    { liveId: 'lv1', userId: null, text: '「歌ってみた」が好きな2人が来場しました', capturedAt: t0 + 600_000 },
    { liveId: 'lv1', userId: '1003', text: '', capturedAt: t0 + 300_000 } // 本文が空(ギフトだけ等)
  ];
  const snapshot = { liveId: 'lv1', viewerCountFromDom: 10, recentActiveUsers: 1, broadcasterUserId: '999' };
  const mkt = aggregateMarketingReport(rows, 'lv1', { broadcasterUserId: '999' });
  const gap = analyzeAudienceEngagementGap({ liveId: 'lv1', comments: rows }, { broadcasterUserId: '999', liveId: 'lv1' });

  it('ポップアップ「ユニーク利用者」は本文が空の行の人を数えない(レポートの「コメントした人」・マーケと同じ 4)', () => {
    const vm = buildWatchMetaCardAudienceViewModel(snapshot, { nowMs, prevForReactions, commentEntries: rows });
    expect(mkt.identifiedUsers).toBe(4);
    expect(gap.uniqueCommenters).toBe(4);
    expect(vm.uniqueUsers.text).toBe('4');
    // 「ID未取得コメント N 件」も来場のお知らせを数えない(マーケの ID 空のコメントと同じ 1)
    expect(mkt.unattributedComments).toBe(1);
    expect(vm.commentsNoId.text).toBe('1');
  });

  it('マーケ分析の「コメント数」カードの「手元記録 N件」は来場のお知らせを数えない(同じページの「総コメント数」と同じ 6)', () => {
    expect(mkt.totalComments).toBe(6);
    expect(gap.recordedCommentCount).toBe(6);
    // 来場者数が分かるときだけ「来場→コメント変換率」の章(カード)が出る
    const html = buildMarketingDashboardHtml(mkt, {
      commentsForAnalytics: rows,
      broadcasterUserId: '999',
      officialEventDomBundle: { programStats: { watchCount: 50 } }
    });
    expect(html).toContain('手元記録 6件');
    expect(html).not.toContain('手元記録 8件');
  });
});

// 外部サービスのライブ: ギフトや加入の行は文が付いていても発言ではない。横の欄の人ごとの「件」も、レポートと同じくコメントだけを数える。
//   旧: 横の欄だけギフトの行も1件に数え、ギフトを投げた人の件数がレポートより多かった(2026-12-27)。
describe('外部サービスのライブで、横の欄の人ごとの件数がレポートとそろう', () => {
  /** @type {Array<[string, string, string, Record<string, unknown>]>} platform・ID の頭・ギフトの行の種類・足す欄 */
  const SERVICES = [
    ['youtube', 'UCtestperson000000000000', 'superchat', {}],
    ['twitch', 'tw:100', 'superchat', {}],
    ['kick', 'kk:200', 'superchat', {}],
    ['tiktok', 'tt:300', 'text', { giftName: 'バラ' }],
    ['whowatch', 'ww:400', 'superchat', {}],
    ['showroom', 'sr:500', 'text', { giftName: '花火' }],
    ['mixch', 'mx:600', 'text', { giftName: 'ハート' }],
    ['twitcasting', 'tc:c:fan', 'text', { giftName: 'お茶' }]
  ];
  it.each(SERVICES)('%s', (platform, idHead, kind, extra) => {
    const row = (/** @type {number} */ i, /** @type {number} */ p, /** @type {Record<string, unknown>} */ more) => ({
      id: `r${i}`, channelId: `${idHead}${p}`, name: `応援${p}`, platform, kind: 'text', recordedAt: nowMs + i * 1000, ...more
    });
    // 応援1は3件、応援2は1件とギフト2回、応援3はギフトだけ
    const stored = [
      row(0, 1, { text: 'こんばんは' }), row(1, 1, { text: 'わこつ' }), row(2, 1, { text: '888' }), row(3, 2, { text: '初見です' }),
      ...[2, 2, 3].map((p, g) => row(4 + g, p, { kind, text: 'ギフトを贈りました', amount: 100, currency: 'JPY', ...extra }))
    ];
    const rows = stored.map((r, i) => exportCommentFromStoredRow(r, i, 'lv1'));
    const report = Object.fromEntries(aggregateMarketingReport(/** @type {any} */ (rows), 'lv1').topUsers.map((u) => [u.nickname, u.count]));
    expect(report).toEqual({ 応援1: 3, 応援2: 1 });
    const rooms = aggregateCommentsByUser(/** @type {any} */ (rows), { requireText: true });
    expect(Object.fromEntries(rooms.map((r) => [r.nickname, r.count]))).toEqual(report);
    // 顔の段はギフトだけの人も残し、件数は0
    const faces = userLaneCandidatesFromStorage(rows, 'lv1', { requireText: true });
    expect(Object.fromEntries(faces.map((f) => [f.nickname, f.commentCount]))).toEqual({ ...report, 応援3: 0 });
  });
});
