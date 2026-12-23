import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { ytReplayItemToRecord } from '../../src/lib/youtube/ytReplayChatJson.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';

// YouTube 配信のマーケ分析を本物のブラウザに出し、「声をかけてくれた人」の贈った人の並びを見る。
// ₫50,000(約300円・円に直せない通貨)を数のまま 50,000 として比べ、₫ の人が8人いると ¥10,000 の人が枠から外れていた。
const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} id @param {string} name @param {string} amountText @param {number} i */
function storedRow(id, name, amountText, i) {
  const at = T + i * 60_000;
  const rec = ytReplayItemToRecord({
    liveChatPaidMessageRenderer: {
      id,
      authorName: { simpleText: name },
      authorExternalChannelId: `UC${id.padEnd(22, 'x')}`,
      purchaseAmountText: { simpleText: amountText },
      message: { runs: [{ text: '応援しています' }] },
      timestampUsec: String(at * 1000),
    },
  });
  return exportCommentFromStoredRow({ ...rec, recordedAt: at, platform: 'youtube' }, i, 'yt-unconverted', {});
}

const rows = [storedRow('Y1', '@yen_fan', '￥10,000', 0)];
for (let i = 1; i <= 8; i += 1) rows.push(storedRow(`V${i}`, `@vnd_fan_${i}`, '₫50,000', i));

test('声をかけてくれた人: ₫50,000 の人を ¥10,000 の人より上にせず、¥10,000 の人を枠から外さない', async ({ page }) => {
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'yt-unconverted'), {
    platform: 'youtube', contentKind: 'live', commentsForAnalytics: rows,
  }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

  const thanks = page.locator('#mkt-op-thanks');
  const tags = thanks.locator('.mkt-op-tag--gold');
  await tags.first().scrollIntoViewIfNeeded();
  await expect(tags).toHaveCount(8);
  await expect(tags.first()).toHaveText('スーパーチャット・メンバー 10,000円');
  await expect(thanks).toContainText('@yen_fan');
  // ₫ の人の金額の札は元の通貨のまま(円を名乗らない)
  await expect(tags.nth(1)).toHaveText('スーパーチャット・メンバー 50,000 VND');
});
