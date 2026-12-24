/**
 * 配信が無いときの「前回の配信」のタイトル(2026-12-23)。
 *
 * 60 秒ごとの記録(nls_broadcast_summary_v1)のうち、最後の行は視聴スナップショットが取れず
 * 横の欄の要約から作った代わりの値で書かれることがあり、その行にはタイトルが無い。
 * 前は最後の 1 行だけを見ていたので、同じ配信の前の行にタイトルがあっても
 * 「lv…（タイトル未取得）」と出ていた。実拡張の popup で、同じ配信の一番新しいタイトルが出ることを見る。
 */

import { test, expect, dismissExtensionUsageTermsGate } from './fixtures.js';

const LV = 'lv888888801';
const TITLE = 'e2e 前回の配信のタイトル';

test('前回の配信: 最後の行にタイトルが無くても、同じ配信の前の行のタイトルを出す', async ({ context }) => {
  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const extensionId = new URL(sw.url()).hostname;
  const popupUrl = `chrome-extension://${extensionId}/popup.html`;

  // popup と同じ origin の IndexedDB に、同じ配信の 3 行を入れる(最後の行だけタイトルが無い)。
  const seed = await context.newPage();
  await seed.goto(popupUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await seed.evaluate(
    async ({ lv, title }) => {
      const DB_NAME = 'nls_broadcast_summary_v1';
      const STORE = 'samples';
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) {
            const s = d.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
            s.createIndex('byLiveCaptured', ['liveId', 'capturedAt'], { unique: false });
            s.createIndex('byCapturedAt', 'capturedAt', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const now = Date.now();
      const base = {
        liveId: lv,
        watchUrl: `https://live.nicovideo.jp/watch/${lv}`,
        recording: true,
        commentStorageCount: 120,
        uniqueKnownCommenters: 20,
        giftUserCount: 0,
        peakConcurrentEstimate: null,
        officialCommentCount: 300,
        officialViewerCount: null,
        officialCaptureRatio: null
      };
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const st = tx.objectStore(STORE);
        st.add({ ...base, capturedAt: now - 3 * 60_000, broadcastTitle: title, broadcasterName: 'e2e 配信者', viewerCountFromDom: 400 });
        st.add({ ...base, capturedAt: now - 2 * 60_000, broadcastTitle: title, broadcasterName: 'e2e 配信者', viewerCountFromDom: 410 });
        // 横の欄の要約から作った代わりの値で書いた行(タイトル・配信者が無い)
        st.add({ ...base, capturedAt: now - 60_000, viewerCountFromDom: 415 });
        tx.oncomplete = () => resolve(undefined);
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { lv: LV, title: TITLE }
  );
  await seed.close();

  // 視聴中の配信が無いので、popup は「前回の配信」を出す。
  await sw.evaluate(async (url) => {
    await chrome.windows.create({ url, type: 'popup', width: 420, height: 780, focused: false });
  }, popupUrl);
  let popup;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    popup = context.pages().find((p) => p.url() === popupUrl);
    if (popup) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  expect(popup, 'popup page should be created').toBeTruthy();

  await dismissExtensionUsageTermsGate(popup);
  await expect(popup.locator('html.nl-empty-state')).toBeAttached({ timeout: 15_000 });
  const titleEl = popup.locator('#lastBroadcastIndicatorTitle');
  await expect(titleEl).toHaveText(TITLE, { timeout: 15_000 });
  await expect(titleEl).not.toContainText('タイトル未取得');

  await popup.screenshot({ path: 'test-results/popup-last-broadcast-title.png', fullPage: false });
});
