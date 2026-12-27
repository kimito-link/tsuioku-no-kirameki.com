import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';

// Twitch のマーケ分析を本物のブラウザに出し、「Bits・サブスク・レイドの時刻」にギフトサブが出るかを見る。
// 前は Twitch の時刻の列が加入の行しか見ず、5件のまとめ贈りも1行も出なかった(Kick・YouTube は出る)。
const T0 = Date.parse('2026-12-16T11:00:00Z');
const LV = 'tw.rinkch.981429131600';

function storedRows() {
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `tw:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform: 'twitch', recordedAt: T0 + i * 20_000 });
  }
  rows.push({ id: 's0', channelId: 'tw:900', name: 'g0', platform: 'twitch', recordedAt: T0 + 2 * 60_000, kind: 'membership_gift', giftCount: 5, subTier: 'Tier 1', text: 'ギフトサブを5件贈りました' });
  rows.push({ id: 's1', channelId: 'tw:901', name: 'g1', platform: 'twitch', recordedAt: T0 + 3 * 60_000, kind: 'membership', subEvent: 'sub', subMonths: 1, subTier: 'Tier 1', text: 'サブスク' });
  return rows;
}

for (const width of [390, 1280]) {
  test(`マーケ分析(Twitch・幅 ${width}): ギフトサブが「Bits・サブスク・レイドの時刻」に件数つきで出る`, async ({ page }) => {
    await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
    await page.setViewportSize({ width, height: 900 });
    const comments = await exportCommentsFromStoredRows(storedRows(), LV);
    await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), {
      platform: 'twitch', contentKind: 'live', commentsForAnalytics: comments, programStartAtMs: T0,
    }));
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

    const sec = page.locator('#mkt-streamer-moments');
    await sec.scrollIntoViewIfNeeded();
    await expect(sec.locator('h2')).toHaveText('Bits・サブスク・レイドの時刻');
    const gift = sec.locator('li', { hasText: /^\d{2}:\d{2} ギフトサブ 5件（記録）$/ });
    await expect(gift).toHaveCount(1);
    await expect(gift).toBeVisible();
    await expect(sec.locator('li', { hasText: /^\d{2}:\d{2} 新しいサブスク（記録）$/ })).toHaveCount(1);
  });
}
