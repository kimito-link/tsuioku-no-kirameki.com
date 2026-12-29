// marketing-content-shape-wording.spec.js — マーケ分析「コメント本文・属性の傾向」に開発用の名前を出さない(2026-12-29)。
//   「自分投稿（selfPosted）」「平均文字数（trim）」と出ていた。本物の buildMarketingDashboardHtml の出力を
//   スマホ(390)と PC(1280)の幅で開き、「詳しい分析（従来のグラフと表）」を押して開いてから、カードの見出しが「自分のコメント」「平均文字数」で読めるかを見る。
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

const T0 = Date.parse('2026-12-29T12:00:00.000Z');
const ROWS = Array.from({ length: 40 }, (_, i) => ({
  id: `c${i}`, liveId: 'lv1', commentNo: String(100 + i), text: `こんにちは ${i}`,
  userId: `u${i % 8}`, nickname: `n${i % 8}`, capturedAt: T0 + i * 30_000, selfPosted: i % 10 === 0,
}));

/** @param {import('@playwright/test').Page} page @param {string} html @param {number} width */
async function open(page, html, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.route('**/*', (route) => route.abort()); // 合成データだけ。画像・外部通信は不要。
  await page.setContent(html);
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  // この章は「詳しい分析（従来のグラフと表）」の中。使う人が開いたときと同じに開く。
  await page.locator('#mkt-appendix > summary').click();
}

for (const platform of ['', 'youtube']) {
  for (const width of [390, 1280]) {
    test(`マーケ分析 ${platform || 'niconico'}/${width}: 本文・属性の傾向は「自分のコメント」「平均文字数」と書き、selfPosted・trim を出さない`, async ({ page }) => {
      const report = aggregateMarketingReport(ROWS, 'lv1', { contentKind: 'live' });
      await open(page, buildMarketingDashboardHtml(report, {
        ...(platform ? { platform } : {}), commentsForAnalytics: ROWS, contentKind: 'live',
      }), width);
      const sec = page.locator('#mkt-content');
      await sec.scrollIntoViewIfNeeded();
      const self = sec.locator('.mkt-kpi', { has: page.locator('.mkt-kpi__label', { hasText: /^自分のコメント$/ }) });
      await expect(self).toHaveCount(1);
      await expect(self.locator('.mkt-kpi__val')).toHaveText('10%（4件）');
      await expect(self.locator('.mkt-kpi__label')).toBeVisible();
      await expect(sec.locator('.mkt-kpi__label', { hasText: /^平均文字数$/ })).toBeVisible();
      const text = await sec.innerText();
      expect(text).not.toContain('selfPosted');
      expect(text).not.toContain('自分投稿');
      expect(text).not.toContain('trim');
    });
  }
}
