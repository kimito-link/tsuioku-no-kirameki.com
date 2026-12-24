// panel-topics-cleared-on-switch.spec.js — 記録が0件の配信へ移ったとき、横の欄に前の配信の話題と場の空気が残らないか。
import { test, expect, dismissExtensionUsageTermsGate, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as FIRST } from './constants.js';

const SECOND = FIRST.replace('lv888888888', 'lv888888889');

test('記録が0件の配信へ移ると、前の配信の話題と場の空気が消える', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await sw.evaluate((url) => {
    const now = Date.now();
    return chrome.storage.local.set({
      nls_recording_enabled: true,
      nls_last_watch_url: url,
      nls_comments_lv888888888: Array.from({ length: 60 }, (_, i) => ({
        id: `c${i}`, liveId: 'lv888888888', commentNo: String(i + 1001), userId: String(86255751 + (i % 9)),
        nickname: `応援${i % 9}`, text: i % 2 ? 'カレー最高！すごい' : 'カレーは何が好き？', capturedAt: now - (60 - i) * 1000
      }))
    });
  }, FIRST);
  await context.route(SECOND, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>コメントの無い配信</title><video></video>' }));

  const watch = await context.newPage();
  await watch.goto(FIRST, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await dismissExtensionUsageTermsGate(panel);
  await focusMockWatchThenReloadPopup(watch, panel);
  const mood = panel.locator('#liveStatCards [data-atmosphere-host]');
  await expect(mood).toContainText('カレー', { timeout: 30_000 });

  await watch.goto(SECOND, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await watch.bringToFront();
  await expect(mood).not.toContainText('カレー', { timeout: 40_000 });
  await expect(mood).toBeHidden();
});
