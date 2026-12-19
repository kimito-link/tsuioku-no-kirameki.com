/**
 * 会場をつかんで動かせると分かる・窓の外へ出したいときは別ウィンドウへ案内する・別ウィンドウは形を覚える
 * (2026-12-19 りんく「つかめるのに気づかない」「複数ウィンドウで、おなじウィンドウしかうごかせない」)。
 * 正本: src/extension/venueMoveDrag.js・src/lib/venueWindowGeometry.js
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const LV = 'lv888888889';

test('会場の持ち手が見え、ふちの外へ押すと別ウィンドウを案内する', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);

  const grip = page.locator('.nlsb-move-grip');
  await expect(grip).toBeVisible();
  await expect(grip).toHaveText('⋮⋮ 動かす');
  await page.screenshot({ path: test.info().outputPath('venue-grip.png') });

  await expect(page.locator('.nlsb-comeview-btn', { hasText: '↗ 別ウィンドウ' })).toHaveCount(1);
  const hint = page.locator('.nlsb-move-out-hint');
  await expect(hint).toBeHidden();

  // 窓の右上の外へ持っていこうとする
  const b = await grip.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 200, b.y - 100, { steps: 5 });
  await page.mouse.move(1270 + 400, -300, { steps: 10 });
  await expect(hint).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('venue-out-hint.png') });
  // 会場は窓の中に収まったまま
  const seating = await page.locator('.nlsb-seating').boundingBox();
  expect(seating.y).toBeGreaterThanOrEqual(0);
  await page.mouse.up();
  // 押すとその場で別ウィンドウの会場が開く
  const popup = context.waitForEvent('page', { timeout: 15_000 });
  await hint.click();
  expect((await popup).url()).toContain('/venue.html');
});

for (const pageName of ['venue.html', 'yt-venue.html']) {
  // venue.html=ニコ生 / yt-venue.html=YouTube・Twitch・Kick ほか全サービス共通の別ウィンドウ
  test(`別ウィンドウの会場は置いた形を覚える(${pageName})`, async ({ context }) => {
    test.setTimeout(60_000);
    let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    await sw.evaluate(() => chrome.storage.local.remove('nls_venue_window_geometry_v1'));
    const id = new URL(sw.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/${pageName}?lv=${LV}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.nlsb-move-grip')).toBeVisible({ timeout: 30_000 });
    await expect.poll(
      () => sw.evaluate(() => chrome.storage.local.get('nls_venue_window_geometry_v1').then((b) => b.nls_venue_window_geometry_v1 || null)),
      { timeout: 15_000 }
    ).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
  });
}
