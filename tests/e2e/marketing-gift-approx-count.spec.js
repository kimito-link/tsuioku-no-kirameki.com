import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// マーケ分析「ギフト深掘り」の「時刻つきギフト」の札を本物のブラウザに出し、下の一言を見る。
// 全員に時刻つきのギフトがあっても「近似時刻 2件も参照」と出ていた(時刻の分析に使っていない人ごとの記録まで数えていた)。
const BASE = Date.parse('2026-12-27T11:00:00.000Z');
const LID = 'lv349001234';

/** @param {number} i @param {string} uid @param {string} name */
function comment(i, uid, name) {
  return { liveId: LID, commentNo: String(i + 1), userId: uid, nickname: name, text: `こんばんは ${i}`, capturedAt: BASE + i * 30_000 };
}
const comments = [
  comment(0, '11111111', 'あおい'), comment(1, '22222222', 'みどり'), comment(2, '33333333', 'しろ'),
  comment(3, '11111111', 'あおい'), comment(4, '22222222', 'みどり'), comment(5, '33333333', 'しろ')
];
const giftEvents = [
  { userId: '11111111', nickname: 'あおい', itemId: 'g1', itemName: '花束', point: 500, capturedAt: BASE + 90_000 },
  { userId: '22222222', nickname: 'みどり', itemId: 'g2', itemName: 'クラッカー', point: 300, capturedAt: BASE + 150_000 },
  { userId: '11111111', nickname: 'あおい', itemId: 'g1', itemName: '花束', point: 500, capturedAt: BASE + 200_000 }
];
const usersWithTime = [
  { userId: '11111111', nickname: 'あおい', throwCount: 2, totalPoints: 1000, capturedAt: BASE + 90_000 },
  { userId: '22222222', nickname: 'みどり', throwCount: 1, totalPoints: 300, capturedAt: BASE + 150_000 }
];
const usersMixed = [
  ...usersWithTime,
  { userId: '33333333', nickname: 'しろ', throwCount: 1, totalPoints: 100, capturedAt: BASE + 170_000 }
];

/** @param {unknown[]} giftUsers */
function html(giftUsers) {
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LID), {
    commentsForAnalytics: comments,
    giftEvents,
    giftUsers
  });
}

for (const width of [390, 1280]) {
  test(`ギフト深掘り: 時刻つきギフトの近似時刻は本当に近似で使った分だけ (幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
    for (const [users, want] of /** @type {const} */ ([[usersWithTime, '配信中にこのPCへ届いた分'], [usersMixed, '近似時刻 1件も参照']])) {
      await page.setContent(html(/** @type {unknown[]} */ (users)));
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
      const card = page.locator('.mkt-gift-card', { has: page.locator('.mkt-gift-card__label', { hasText: '時刻つきギフト' }) });
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeVisible();
      await expect(card.locator('.mkt-gift-card__value')).toHaveText('3件');
      await expect(card.locator('.mkt-gift-card__hint')).toHaveText(want);
    }
  });
}
