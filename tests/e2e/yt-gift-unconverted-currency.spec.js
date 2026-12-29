import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { ytReplayItemToRecord } from '../../src/lib/youtube/ytReplayChatJson.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';

// YouTube のマーケ分析を本物のブラウザに出し、「応援者とギフト」の合計と並びを見る。
// ₫50,000(約300円・円に直せない通貨)が数のまま 50,000円 として足され、¥10,000 の人より上に並んでいた。
const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} id @param {string} name @param {string} amountText @param {number} atMs */
function paidItem(id, name, amountText, atMs) {
  return {
    liveChatPaidMessageRenderer: {
      id,
      authorName: { simpleText: name },
      authorExternalChannelId: `UC${id.padEnd(22, 'x')}`,
      purchaseAmountText: { simpleText: amountText },
      message: { runs: [{ text: '応援しています' }] },
      timestampUsec: String(atMs * 1000),
    },
  };
}

// ytNicoShim.js がニコ生形の行に直すときと同じ項目
const rows = [
  [paidItem('Y1', '@yen_fan', '￥10,000', T), '8000000001'],
  [paidItem('V1', '@vnd_fan', '₫50,000', T + 60_000), '8000000002'],
].map(([item, userId]) => {
  const rec = /** @type {any} */ (ytReplayItemToRecord(item));
  return {
    id: rec.id, liveId: 'lv900000000001', text: rec.text, userId, nickname: rec.name, name: rec.name,
    capturedAt: rec.postedAtMs, ytPostedAt: rec.postedAtMs, ytKind: rec.kind, ytAmount: rec.amount, ytCurrency: rec.currency,
  };
});
const bags = buildYtGiftBags(rows, 'lv900000000001', { startedAt: T - 60_000, now: T + 600_000 });

test('マーケ分析: ₫50,000 を円の合計に足さず、¥10,000 の人が #1', async ({ page }) => {
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'lv900000000001'), {
    platform: 'youtube', contentKind: 'live', commentsForAnalytics: rows,
    giftSubAppHistory: bags.subApp, giftEvents: bags.giftEvents,
  }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

  const section = page.locator('#mkt-supporters-gifts');
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator('.mkt-note').first()).toContainText('ギフト合計 10,000円');
  await expect(section).not.toContainText('60,000円');
  const first = section.locator('details.mkt-sg').first().locator('summary');
  await expect(first).toContainText('#1');
  await expect(first).toContainText('@yen_fan');
  // 元の金額は品名に残る(書き方はレポート共通の「50,000 VND」)
  await expect(section).toContainText('スーパーチャット 50,000 VND');
});
