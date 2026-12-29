import { test, expect } from '@playwright/test';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// ギフトの履歴の棒グラフ(送り主別・アイテム別)。スマホの幅では表が 520px のままで「合計」が画面の右の外に出て、
// 横に送らないと金額が見えなかった。同じ表の YouTube のアイテム名は「スーパーチャット ￥5,000」と書いていた。
const T = Date.parse('2026-12-16T11:00:00Z');
const LV = 'yt.abcdefghijk';
const LONG = 'とても長い名前の応援者さん@配信を毎日見ています_2026';

function youtube() {
  const rows = [[1_234_567, 'JPY', LONG], [5000, 'JPY', 'g2'], [12.5, 'USD', 'g3']].map(([amount, currency, name], i) =>
    ytRecordToNicoEntry({ id: `s${i}`, channelId: `UC${String(i).padStart(22, 'b')}`, name, text: 'おめでとう', kind: 'superchat', amount, currency, recordedAt: T + i * 60_000 }, i, LV, `UC${String(i).padStart(22, 'b')}`, i));
  const bags = buildYtGiftBags(rows, LV, { startedAt: T, now: T + 3_600_000 });
  return buildMarketingDashboardHtml(aggregateMarketingReport(rows, LV), { platform: 'youtube', commentsForAnalytics: rows, giftSubAppHistory: bags.subApp, programStartAtMs: T });
}

function niconico() {
  const history = [['ギフトの名前がとても長いアイテム・特大', 1_234_567, LONG], ['わこつ茶', 50, 'b']].map(([itemName, points, senderName], i) => ({ itemName, points, senderName, time: `0:0${i}:00`, sortKey: i * 60, thumbnailUrl: '' }));
  const rows = [{ id: 'c1', liveId: 'lv1', text: 'こんばんは', userId: '101', nickname: 'a', capturedAt: T }];
  return buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'lv1'), { commentsForAnalytics: rows, giftSubAppHistory: { history }, programStartAtMs: T });
}

for (const [name, build] of /** @type {const} */ ([['YouTube', youtube], ['ニコ生', niconico]])) {
  for (const width of [360, 390, 1280]) {
    test(`マーケ分析 ${name}: ギフトの履歴の棒グラフは「合計」まで画面に収まる (幅 ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
      await page.setContent(build());
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
      const charts = page.locator('#mkt-gift-ledger .mkt-gift-chart');
      await expect(charts).toHaveCount(2);
      for (const chart of await charts.all()) {
        await chart.scrollIntoViewIfNeeded();
        const box = await chart.evaluate((el) => {
          const total = /** @type {Element} */ (el.querySelector('tbody td.mkt-num'));
          const range = document.createRange();
          range.selectNodeContents(total);
          const text = range.getBoundingClientRect();
          return { over: el.scrollWidth - el.clientWidth, textRight: text.right, edge: el.getBoundingClientRect().right, bar: /** @type {Element} */ (el.querySelector('.mkt-bar')).getBoundingClientRect().width };
        });
        expect(box.over).toBeLessThanOrEqual(1);
        expect(box.textRight).toBeLessThanOrEqual(box.edge + 1);
        expect(box.edge).toBeLessThanOrEqual(width);
        expect(box.bar).toBeGreaterThan(24);
        await expect(chart.locator('tbody td.mkt-num').first()).toContainText('1,234,567');
      }
      if (name === 'YouTube') {
        const items = page.locator('#mkt-gift-ledger .mkt-gift-chart__item-name');
        await expect(items).toHaveText(['スーパーチャット 1,234,567円', 'スーパーチャット 5,000円', 'スーパーチャット 12.5 USD']);
        await expect(page.locator('body')).not.toContainText(/[¥￥]/);
      }
    });
  }
}
