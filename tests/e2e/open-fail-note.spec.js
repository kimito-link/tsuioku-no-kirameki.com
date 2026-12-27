// 別ウィンドウや別タブが開けなかったとき、押した所に理由と次にすることが出る(2026-12-27)。
//   前は何も出ず、会場は開けなくても閉じ、レポートは「別タブで分析中」と出ていた。正本: src/extension/openFailNote.js
import { test, expect, dismissExtensionUsageTermsGate } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const NOTE = '開けませんでした。もう一度押してください。';

test('会場・PICK UP・コメント一覧: 開けなければ知らせ、会場も枠もページに残る', async ({ context }, testInfo) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => { if (window.speechSynthesis) window.speechSynthesis.speak = () => {}; });
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await sw.evaluate(() => {
    globalThis.realCreate = chrome.windows.create;
    chrome.windows.create = async () => { throw new Error('no window'); };
  });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const note = page.locator('.nl-open-fail');
  const saved = () => sw.evaluate(() => chrome.storage.local.get(['nls_venue_pickup_scale_v1', 'nls_venue_pickup_wide_v1']));
  const before = await saved();
  for (const button of [
    page.locator('.nlsb-root button', { hasText: /^別ウィンドウ$/ }),
    page.locator('.nlsb-pickup__size button', { hasText: '↗' }),
    page.locator('.nlsb-root button', { hasText: /^コメント一覧$/ })
  ]) {
    await button.first().evaluate((b) => b.click());
    await expect(note).toHaveText(NOTE);
    await expect(note).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath(`note-${await button.first().textContent()}.png`) });
    await expect(page.locator('.nlsb-root.nlsb-is-open')).toBeVisible();
    await expect(page.locator('.nlsb-pickup[data-out]')).toHaveCount(0);
    await note.evaluate((el) => el.remove());
  }
  expect(await saved()).toEqual(before);

  // 開けるようになれば、もう一度押すだけで開き、会場は閉じる
  await sw.evaluate(() => { chrome.windows.create = globalThis.realCreate; });
  const [popup] = await Promise.all([context.waitForEvent('page'), page.locator('.nlsb-root button', { hasText: /^別ウィンドウ$/ }).evaluate((b) => b.click())]);
  await expect.poll(() => popup.url()).toContain('venue.html');
  await expect(page.locator('.nlsb-root.nlsb-is-open')).toHaveCount(0);
  await expect(note).toHaveCount(0);
});

test('横の欄のレポート: タブを開けなければ、押したボタンのそばに出る', async ({ context }, testInfo) => {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await sw.evaluate((u) => chrome.storage.local.set({ nls_last_watch_url: u }), E2E_MOCK_WATCH_URL);
  const watch = await context.newPage();
  await watch.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 420, height: 900 });
  await popup.goto(`${new URL('.', sw.url()).href}popup.html`, { waitUntil: 'domcontentloaded' });
  await dismissExtensionUsageTermsGate(popup);
  await watch.bringToFront();
  await popup.evaluate(() => { chrome.tabs.create = async () => { throw new Error('no tab'); }; });
  const button = popup.locator('#exportMarketingQuickBtn');
  await expect(button).toBeEnabled({ timeout: 45_000 });
  await button.evaluate((b) => b.click()); // 横の欄を前に出すと、開いている配信のタブが無いことになる
  await expect(popup.locator('.nl-open-fail')).toHaveText(NOTE);
  const [b, n] = [await button.boundingBox(), await popup.locator('.nl-open-fail').boundingBox()];
  expect(b && n && Math.abs(n.y - (b.y + b.height))).toBeLessThan(120);
  await popup.screenshot({ path: testInfo.outputPath('report.png') });
  await expect(popup.locator('#devMonitorExportTrendStatus')).toContainText('開けませんでした');
});
