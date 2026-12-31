import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ serviceWorkers: 'block' });

for (const [width, height] of [[320, 568], [390, 700], [1280, 800]]) {
  test(`「話して入力」は発言欄の中にあって下の棚に隠れない(幅${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await servePhoneDemo(page);
    await page.goto(origin + '/live-view?v=demo');
    const mic = page.locator('.nl-mic-btn');
    await expect(mic).toBeVisible();
    await mic.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const [b, input, dock] = await Promise.all([mic.boundingBox(), page.locator('#commentInput').boundingBox(), page.locator('#lvWebDock').boundingBox()]);
    expect(b.y).toBeGreaterThanOrEqual(input.y);
    expect(b.y + b.height).toBeLessThanOrEqual(input.y + input.height);
    expect(b.x + b.width).toBeLessThanOrEqual(input.x + input.width);
    expect(b.y + b.height).toBeLessThanOrEqual(dock.y);
  });
}
