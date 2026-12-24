import { test, expect, dismissExtensionUsageTermsGate, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

// 横の欄の「この番組へのギフト履歴」で、届いたギフトの種類ごとの内訳を開ける。
const KEY = 'nls_gift_subapp_history_lv888888888';
const throwRow = (id, itemName, points) => ({
  itemName, points, senderName: '送り主', userId: '1001', time: '0:01:00', sortKey: id, thumbnailUrl: '', senderAvatarUrl: '', kokenHistoryId: String(id), publishedAt: 1700000000 + id
});

test('ギフト履歴: 内訳を開くと種類ごとの個数と pt が出て、新しいギフトが届いても開いたまま', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const save = (/** @type {any[]} */ history) => sw.evaluate(async ({ key, history, url }) => {
    await chrome.storage.local.set({
      nls_last_watch_url: url,
      nls_recording_enabled: true,
      [key]: { liveId: 'lv888888888', capturedAt: Date.now(), source: 'koken-api', history, totalCounts: [] }
    });
  }, { key: KEY, history, url: MOCK_WATCH });
  const first = [throwRow(3, '花束', 100), throwRow(2, 'ツリー', 600), throwRow(1, '花束', 100)];
  await save(first);

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 400, height: 800 });
  await popup.goto(`chrome-extension://${new URL(sw.url()).hostname}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await dismissExtensionUsageTermsGate(popup);
  await focusMockWatchThenReloadPopup(watch, popup);

  const kinds = popup.locator('details.nl-gift-kinds');
  await expect(kinds.locator('summary')).toHaveText('ギフトの内訳（2種類・3個）', { timeout: 20_000 });
  await kinds.locator('summary').click();
  await expect(kinds.locator('li')).toHaveText([/ツリー1個600pt/, /花束2個200pt/]);
  const box = await kinds.evaluate((el) => ({ w: el.scrollWidth, c: el.clientWidth }));
  expect(box.w).toBeLessThanOrEqual(box.c);
  await kinds.screenshot({ path: test.info().outputPath('gift-kinds.png') });

  await save([throwRow(4, 'ケーキ', 900), ...first]);
  await expect(kinds.locator('summary')).toHaveText('ギフトの内訳（3種類・4個）', { timeout: 20_000 });
  await expect(kinds.locator('li').first()).toBeVisible();
});
