/**
 * モニターが2枚あるとき、会場を左のモニター(マイナスの座標)へ引っぱって離すとそこで開き、次に開いたときも同じ所に出る。
 * 2枚目のモニターは Chromium の --screen-info で作る(窓は出さない)。
 */
import path from 'node:path';
import { test, expect, chromium } from '@playwright/test';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { extWorker } from './nicoWatchMock.js';
import { openInlineVenue } from './venueProbe.js';

const extension = path.resolve('extension');

test('左のモニターへ引っぱった会場は、そこで開き、次もそこに出る', async () => {
  test.setTimeout(120_000);
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: null,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--screen-info={1920x1080}{-1600,0 1600x900}']
  });
  try {
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => screen.isExtended), '試験のブラウザが2枚の画面を持っている').toBe(true);
    await sw.evaluate(async () => {
      const [w] = await chrome.windows.getAll({ windowTypes: ['normal'] });
      await chrome.windows.update(w.id, { left: 0, top: 0, width: 1200, height: 900 });
    });
    const venueWindow = () => sw.evaluate(async () => {
      const [w] = await chrome.windows.getAll({ windowTypes: ['popup'] });
      return w ? { left: w.left, top: w.top, width: w.width } : null;
    });
    await openInlineVenue(page);

    const grip = page.locator('.nlsb-move-grip');
    await expect(async () => {
      const b = await grip.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 100, b.y + 50, { steps: 5 });
      const moved = await page.locator('.nlsb-seating').evaluate((el) => el.style.translate);
      if (!moved) await page.mouse.up();
      expect(moved).not.toBe('');
    }).toPass({ timeout: 15_000 });
    const opened = context.waitForEvent('page', { timeout: 15_000 });
    await page.mouse.move(-1300, 80, { steps: 15 });
    const venue = await opened;
    await page.mouse.up();
    // 窓は離したあとも、たまった動きを順に追う。追い終わるとページの中の会場が閉じるので、それを待ってから位置を見る
    await expect(grip).toBeHidden({ timeout: 15_000 });
    await expect.poll(async () => (await venueWindow())?.left, { timeout: 10_000 }).toBeLessThan(-1000);
    const placed = await venueWindow();
    expect(placed.left + placed.width).toBeLessThanOrEqual(0);

    await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('nls_venue_window_geometry_v1')).nls_venue_window_geometry_v1?.left), { timeout: 15_000 }).toBe(placed.left);
    await venue.close();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    const again = context.waitForEvent('page', { timeout: 15_000 });
    await page.locator('.nlsb-comeview-btn', { hasText: '別ウィンドウ' }).evaluate((b) => b.click());
    await again;
    await expect.poll(venueWindow, { timeout: 10_000 }).toEqual(placed);
  } finally {
    await context.close();
  }
});
