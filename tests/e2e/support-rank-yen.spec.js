import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { parsePurchaseAmount } from '../../src/lib/youtube/ytChatParse.js';

// YouTube のマーケ分析を本物のブラウザに出し、違う通貨のスーパーチャットの並びを見る。
// ¥10,000 が1件、₩20,000(約2,000円)が10件。数のまま比べると ¥10,000 は
// 「応援が届いた瞬間」で「すべて見る」に畳まれ、「声をかけてくれた人」の8人からも外れていた。
const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} amountText @param {number} i */
function paidRow(amountText, i) {
  const { amount, currency } = parsePurchaseAmount(amountText);
  return {
    id: `sc${i}`, liveId: 'yt-sc-rank', commentNo: String(i + 1), text: 'スパチャ応援です！',
    userId: `UC${String(i).padStart(22, '0')}`, nickname: `@supporter_${i}`,
    capturedAt: T + i * 60_000, ytPlatform: 'youtube', ytKind: 'superchat', ytAmount: amount, ytCurrency: currency,
  };
}

const rows = [paidRow('￥10,000', 0), ...Array.from({ length: 10 }, (_, k) => paidRow('₩20,000', k + 1))];

test('マーケ分析: ¥10,000 のスーパーチャットは ₩20,000 より上に並び、畳まれない', async ({ page }) => {
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'yt-sc-rank'), {
    platform: 'youtube', contentKind: 'live', commentsForAnalytics: rows,
  }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  // 章を包む外側の details だけ開く。「すべて見る」(.mkt-arrival-more)は閉じたまま
  await page.locator('details:not(.mkt-arrival-more)').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

  const arrival = page.locator('#mkt-support-arrival');
  const openYen = arrival.locator('.mkt-arrival-list').first().locator('.mkt-arrival-row', { hasText: '¥10,000' });
  await openYen.scrollIntoViewIfNeeded();
  await expect(openYen).toBeVisible();
  await expect(arrival.locator('.mkt-arrival-more .mkt-arrival-row', { hasText: '¥10,000' })).toHaveCount(0);
  await expect(arrival.locator('.mkt-arrival-more .mkt-arrival-row', { hasText: 'KRW 20,000' })).toHaveCount(1);

  const thanks = page.locator('#mkt-op-thanks');
  await expect(thanks.locator('.mkt-op-name')).toHaveCount(8);
  const yenPerson = thanks.locator('.mkt-op-name', { hasText: '@supporter_0' });
  await yenPerson.scrollIntoViewIfNeeded();
  await expect(yenPerson).toBeVisible();
});
