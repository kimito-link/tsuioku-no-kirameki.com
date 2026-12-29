import { test, expect } from '@playwright/test';
import { sectionSupportArrivalHtml } from '../../src/lib/platform/marketingPlatformChapters.js';
import { ytReplayItemToRecord } from '../../src/lib/youtube/ytReplayChatJson.js';

// マーケ分析「応援が届いた瞬間」を本物のブラウザに出し、上の10件と「すべて見る」を見る。
// ₫50,000(約300円・円に直せない通貨)を数のまま 50,000 として比べ、¥10,000 が「すべて見る」に畳まれていた。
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

// ytNicoShim.js がニコ生形の行に直すときと同じ項目。最初に ¥10,000、あとに ₫50,000 が10件
const items = [paidItem('Y1', '@yen_fan', '￥10,000', T)];
for (let i = 1; i <= 10; i += 1) items.push(paidItem(`V${i}`, `@vnd_fan_${i}`, '₫50,000', T + i * 60_000));
const rows = items.map((item) => {
  const rec = /** @type {any} */ (ytReplayItemToRecord(item));
  return {
    id: rec.id, liveId: 'lv900000000001', text: rec.text, userId: `UC${rec.id}`, nickname: rec.name, name: rec.name,
    capturedAt: rec.postedAtMs, ytPostedAt: rec.postedAtMs, ytKind: rec.kind, ytAmount: rec.amount, ytCurrency: rec.currency,
  };
});

test('応援が届いた瞬間: ₫50,000 を ¥10,000 より上に数えず、¥10,000 を畳まない', async ({ page }) => {
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(`<!doctype html><html><body>${sectionSupportArrivalHtml({ platformId: 'youtube', comments: rows, startedAtMs: T })}</body></html>`);

  const section = page.locator('#mkt-support-arrival');
  await expect(section.locator('h2')).toHaveText('応援が届いた瞬間');
  const head = section.locator(':scope > ol.mkt-arrival-list > li');
  await expect(head).toHaveCount(10);
  await expect(head.filter({ hasText: '@yen_fan' })).toHaveCount(1);
  await expect(head.filter({ hasText: '@yen_fan' })).toContainText('10,000円');
  const more = section.locator('details.mkt-arrival-more');
  await expect(more.locator('summary')).toHaveText('すべて見る（11件）');
  await more.locator('summary').click();
  await expect(more.locator('li')).toHaveCount(1);
  await expect(more).not.toContainText('10,000円');
  // 円に直さず元の通貨のまま(書き方はほかの章と同じ「数 単位」)
  await expect(more).toContainText('50,000 VND');
});
