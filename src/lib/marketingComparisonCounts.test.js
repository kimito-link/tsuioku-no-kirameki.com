import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildOperatorReportModel, findMissedRegulars } from './marketingOperatorReport.js';
import { mergeGiftSubAppHistoryPayload } from './kokenGiftHistoryApi.js';

const start = Date.parse('2026-12-31T23:59:00+09:00');
const day = 86_400_000;
const comment = (liveId, userId, capturedAt) => ({
  liveId, userId, capturedAt, id: String(capturedAt), text: 'こんばんは', ytKind: 'text'
});
const gift = (lid) => ({
  ...comment(lid, '200', start - day), ytKind: 'superchat', ytCurrency: 'JPY', ytAmount: 500
});

function comparison(comments, past, contentKind, platform = 'youtube') {
  const report = aggregateMarketingReport(comments, 'lv2', { contentKind });
  const html = buildMarketingDashboardHtml(report, {
    platform, contentKind, commentsForAnalytics: comments,
    pastBroadcasts: [{ liveId: 'lv1', comments: past }]
  });
  return html.split('id="mkt-recent-cmp"')[1]?.split('</section>')[0];
}

it('ギフトの瞬間でも公式IDのない同じ履歴を二重に足さず、公式合計と一致する', () => {
  const item = { itemName: '花', senderName: 'A', points: 100, time: '1:00:00' };
  const history = mergeGiftSubAppHistoryPayload({ history: [item] }, {
    history: [{ ...item, userId: '12345', kokenHistoryId: '101', publishedAt: start / 1000 }]
  });
  const html = buildMarketingDashboardHtml(aggregateMarketingReport([], 'lv2'), {
    giftSubAppHistory: { ...history, officialTotalPoint: 100 }
  });
  expect(html.match(/公式の合計 100pt[^<]*/)?.[0]).toContain('100pt と一致');
});

describe('直近の配信の比較', () => {
  it.each(['live', 'live_replay', 'video'])('%s の前回分も応援をコメント数と人数から外す', (kind) => {
    const html = comparison([comment('lv2', '100', start)], [comment('lv1', '100', start - 2 * day), gift('lv1')], kind);
    expect(html).toContain('lv1: 1コメント');
    expect(html).toContain('lv1: 1人');
  });

  it('ギフトだけを贈った過去の2配信は、2配信に書いた常連に数えない', () => {
    const pastBroadcasts = ['lv1', 'lv3'].map((liveId) => ({ liveId, comments: [gift(liveId)] }));
    expect(findMissedRegulars({ pastBroadcasts, currentLiveId: 'lv2' }).total).toBe(0);
  });

  it('前回ギフトだけだった人の初コメントをリピーターに数えない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv2', platformId: 'youtube', contentKind: 'live',
      comments: [comment('lv2', '200', start)],
      pastBroadcasts: [{ liveId: 'lv1', comments: [gift('lv1')] }]
    });
    expect(model.returningCount).toBe(0);
  });

  it.each([
    'niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'tiktok',
    'instagram', 'abema', 'showroom', 'mixch', 'whowatch'
  ])('%s の年またぎは新しい7日間より前のコメントも比較の件数と人数に入れる', (platform) => {
    const comments = [comment('lv2', '100', start), comment('lv2', '200', start + 8 * day)];
    for (const kind of ['video', 'live', 'live_replay']) {
      // Instagram の投稿は配信ではないので、直近の配信の比較を出さない
      if (platform === 'instagram' && kind === 'video') continue;
      const html = comparison(comments, [comment('lv1', '100', start - day)], kind, platform);
      expect(html).toContain('lv2: 2コメント');
      expect(html).toContain('lv2: 2人');
    }
  });
});
