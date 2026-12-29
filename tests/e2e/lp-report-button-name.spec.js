/**
 * 説明ページ report.html の「配信マーケ分析」の案内が、いまのポップアップの保存ボタンの名前
 * 「レポート」で書かれているか（前の「📊 マーケ」のままだと、無いボタンを探すことになる）。
 * 拡張なし・file:// で開く。
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reportHref = pathToFileURL(path.join(repoRoot, 'tsuioku-no-kirameki', 'report.html')).href;

for (const width of [390, 1280]) {
  test(`report.html: 保存ボタンを「レポート」と案内する（幅 ${width}）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(reportHref, { waitUntil: 'domcontentloaded' });
    const lead = page.locator('#marketing-features .section-head p').first();
    await expect(lead).toBeVisible();
    await expect(lead).toContainText('ポップアップの「レポート」ボタン');
    await expect(lead).not.toContainText('「📊 マーケ」ボタン');
    const mediaKit = page.locator('#lp-feat-1714');
    await expect(mediaKit).toContainText('ポップアップの「レポート」ボタンを押すと');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
}
