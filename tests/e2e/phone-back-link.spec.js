import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';
test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const SAVED = '/live-view?v=saved-token-for-back-test';

for (const width of [320, 390, 1280]) {
  test(`幅${width}px:応援画面の「← 戻る」で開始画面に戻り、前の配信へ飛ばされない (#1847)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await servePhoneDemo(page);
    await page.goto(origin + '/live-view?v=demo');
    const back = page.locator('#lvWebBack');
    await expect(page.locator('#lvWebVoiceBtn')).toBeVisible();
    await expect(back).toBeVisible();
    const box = await back.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    // 棚のボタンがどれも画面の中にあり、重ならない
    const rects = await page.locator('#lvWebDock > *:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const r of rects) expect(r.right).toBeLessThanOrEqual(width);
    for (const [i, a] of rects.entries()) for (const b of rects.slice(i + 1)) {
      expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    }
    await back.tap();
    await expect(page).toHaveURL(origin + '/phone?change=1');
    await expect(page.locator('#linkInput')).toBeVisible();
  });
}

test('スマホ: 取れないリンクを開いたときも「← 戻る」を押せて、開始画面に留まる (#1847)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['nls_phone_start_link_v1', SAVED]);
  await servePhoneDemo(page);
  await page.goto(origin + SAVED);
  await expect(page.locator('#lvWebErrorBox')).toBeVisible();
  await page.locator('#lvWebBack').tap();
  await expect(page).toHaveURL(origin + '/phone?change=1');
  await page.waitForTimeout(3000); // 自動で開き直す時間より長く待つ
  await expect(page).toHaveURL(origin + '/phone?change=1');
});
