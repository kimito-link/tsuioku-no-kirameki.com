import { test, expect } from './fixtures.js';
import { openInlineVenue, readVenueChromeProblems } from './venueProbe.js';

/** 2026-12-23 本物の ABEMA(560x800): 「コメント欄を自動で開く」が会場の発言欄の下半分に重なっていた。 */
test('ABEMA: 会場を開いている間は「コメント欄を自動で開く」を出さず、閉じると戻る', async ({ context }) => {
  await context.route(/^https:\/\/([^/]+\.)?abema\.tv\//, (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><meta charset="utf-8"><title>ABEMA</title><body><video style="width:100%;height:300px"></video></body>'
  }));
  const page = await context.newPage();
  await page.setViewportSize({ width: 560, height: 800 });
  await page.goto('https://abema.tv/now-on-air/abema-news');
  const chip = page.locator('#nl-ab-open');
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await openInlineVenue(page);
  await expect(chip).toHaveCount(0);
  expect(await readVenueChromeProblems(page)).toEqual([]);
  await page.locator('.nlsb-close-btn').click();
  await expect(chip).toBeVisible();
});
