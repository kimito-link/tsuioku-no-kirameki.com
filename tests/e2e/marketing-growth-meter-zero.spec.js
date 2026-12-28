import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// マーケ分析の「成長メーター」を本物のブラウザに出し、過去平均とほぼ同じときの偏差の字を見る。
// 過去 2,500 件・今回 2,499 件で「過去配信の平均（2500）と比べて -0.0%」、2,501 件で「＋0.0%」と出ていた(表は「0.0%」)。
const T0 = Date.parse('2026-03-01T03:00:00.000Z');

/** @param {string} lid @param {number} n @param {number} t0 */
function comments(lid, n, t0) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${lid}-${i}`,
    liveId: lid,
    commentNo: String(i + 1),
    text: `こんにちは ${i}`,
    userId: String(100000 + (i % 50)),
    nickname: `viewer-${i % 50}`,
    capturedAt: t0 + i * 1000,
  }));
}

/** @param {number} current */
function html(current) {
  const cur = comments('lv351735139', current, T0);
  const past = [{ liveId: 'lv351735100', comments: comments('lv351735100', 2500, T0 - 7 * 86_400_000) }];
  return buildMarketingDashboardHtml(aggregateMarketingReport(cur, 'lv351735139', {}), {
    commentsForAnalytics: cur,
    sessionSummaryRows: [],
    pastBroadcasts: past,
  });
}

for (const width of [390, 1280]) {
  test(`成長メーター: 過去平均とほぼ同じなら -0.0%・＋0.0% でなく 0.0% (幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
    for (const [current, want] of /** @type {const} */ ([[2499, '0.0%'], [2501, '0.0%'], [2400, '-4.0%']])) {
      await page.setContent(html(current));
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
      const meter = page.locator('#mkt-growth-meter');
      await meter.scrollIntoViewIfNeeded();
      await expect(meter).toBeVisible();
      await expect(meter.locator('.mkt-note strong')).toHaveText(want);
      await expect(meter.locator('tr', { hasText: '偏差（%）' }).locator('td')).toHaveText(want);
      await expect(meter).not.toContainText('-0.0%');
      await expect(meter).not.toContainText('＋0.0%');
    }
  });
}
