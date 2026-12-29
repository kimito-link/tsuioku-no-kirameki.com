import { test, expect } from '@playwright/test';
import { parsePurchaseAmount } from '../../src/lib/purchaseAmount.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// YouTube のマーケ分析の「応援が届いた瞬間」を本物のブラウザに出し、スパチャの金額の書き方を見る。
// 前は「¥500」「USD 5」と出ていた(同じレポートの運営者向けの章・時刻の章は「500円」「5 USD」)。
const T0 = Date.parse('2026-12-16T11:00:00Z'); // 20:00 JST
const LV = 'yt.abcdefghijk';

function html() {
  /** @type {any[]} */
  const recs = [];
  for (let i = 0; i < 30; i += 1) {
    recs.push({ id: `c${i}`, channelId: `UC${String(i % 3).padStart(22, 'a')}`, name: `v${i % 3}`, text: 'こんばんは', kind: 'text', recordedAt: T0 + i * 20_000 });
  }
  /** @type {Array<[string, number]>} */
  const paid = [['￥500', 3], ['$5.00', 6], ['￥10,000', 9]];
  paid.forEach(([raw, min], j) => {
    const p = parsePurchaseAmount(raw);
    recs.push({ id: `s${j}`, channelId: `UC${`s${j}`.padStart(22, 'b')}`, name: `g${j}`, text: 'おめでとう', kind: 'superchat', amount: p.amount, currency: p.currency, recordedAt: T0 + min * 60_000 });
  });
  const comments = recs.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform: 'youtube', commentsForAnalytics: comments, programStartAtMs: T0 });
}

for (const width of [390, 1280]) {
  test(`YouTube 応援が届いた瞬間: 金額は「500円」「5 USD」で、ほかの章と同じ書き方 (幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
    await page.setContent(html());
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
    const sec = page.locator('#mkt-support-arrival');
    await sec.scrollIntoViewIfNeeded();
    await expect(sec).toBeVisible();
    await expect(sec.locator('h2')).toHaveText('応援が届いた瞬間');
    await expect(sec.locator('.mkt-arrival-row', { hasText: 'スーパーチャット · 500円 · g0' })).toBeVisible();
    await expect(sec.locator('.mkt-arrival-row', { hasText: 'スーパーチャット · 5 USD · g1' })).toBeVisible();
    await expect(sec.locator('.mkt-arrival-row', { hasText: 'スーパーチャット · 10,000円 · g2' })).toBeVisible();
    await expect(sec).not.toContainText('¥');
    await expect(sec).not.toContainText('USD 5');
    // 時刻の章も同じ書き方(前から)
    await expect(page.locator('#mkt-streamer-moments')).toContainText('5 USD');
  });
}
