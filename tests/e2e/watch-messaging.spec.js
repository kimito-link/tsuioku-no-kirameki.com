import { test, expect } from './fixtures.js';
import {
  E2E_MOCK_WATCH_URL as MOCK_WATCH,
  E2E_MOCK_ORIGIN_PATTERN
} from './constants.js';

/**
 * SW から watch タブのメインフレームへ送る。
 *
 * ★2026-12-05: ほぼ毎回の CI で「Receiving end does not exist.」→再試行で緑（known-flakes 入り）だった。
 *   原因は試験側: ページの load 直後に 1 回だけ送っていたが、content script が onMessage を
 *   張り終えるのは load より後になることがある（CI の遅い機械で起きやすい）。
 *   本物のポップアップも tabsSendMessageWithRetry（popup-entry.js）で「受け手がまだいない」間は
 *   送り直している。ここでも同じく、受け手がいない間だけ短い間隔で送り直し、
 *   受け手がいたのに ok:false / 違う中身 なら即座に赤にする（確認は甘くしない）。
 *   20 秒たっても受け手が現れなければ、それは本当に content が立ち上がっていない＝赤。
 * @param {import('@playwright/test').Worker} sw
 * @param {string} type
 */
async function sendToWatchMainFrame(sw, type) {
  return sw.evaluate(
    async ({ tabUrlPattern, msgType }) => {
      const deadline = Date.now() + 20_000;
      let attempts = 0;
      let last = '';
      while (Date.now() < deadline) {
        attempts += 1;
        const tabs = await chrome.tabs.query({ url: tabUrlPattern });
        const id = tabs[0]?.id;
        if (id) {
          try {
            return await chrome.tabs.sendMessage(id, { type: msgType }, { frameId: 0 });
          } catch (e) {
            last = e && typeof e === 'object' && 'message' in e ? String(e.message) : 'send_failed';
            if (!/Receiving end does not exist/i.test(last)) return { ok: false, reason: last, attempts };
          }
        } else {
          last = 'no_tab';
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      return { ok: false, reason: last || 'timeout', attempts };
    },
    { tabUrlPattern: E2E_MOCK_ORIGIN_PATTERN, msgType: type }
  );
}

/**
 * ポップアップ側 tabsSendMessageWithRetry と同じく frameId: 0（メインフレーム）へ送る。
 * iframe が先に応答して失敗する回帰を防ぐための経路を E2E で固定する。
 */
test.describe('watch タブへの messaging（メインフレーム）', () => {
  test.describe(() => {
    const title = 'NLS_EXPORT_WATCH_SNAPSHOT が ok と liveId を返す';
    test(title, async ({ context }) => {
      let sw = context.serviceWorkers()[0];
      if (!sw) {
        sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
      }

      const page = await context.newPage();
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

      const result = await sendToWatchMainFrame(sw, 'NLS_EXPORT_WATCH_SNAPSHOT');

      expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
      const snap = /** @type {{ snapshot?: { liveId?: string|null } }} */ (result).snapshot;
      expect(snap?.liveId).toBe('lv888888888');
    });
  });

  test.describe(() => {
    const title = 'NLS_EXPORT_PANEL_METRICS が ok と recordedCount を返す';
    test(title, async ({ context }) => {
      let sw = context.serviceWorkers()[0];
      if (!sw) {
        sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
      }

      const page = await context.newPage();
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

      const result = await sendToWatchMainFrame(sw, 'NLS_EXPORT_PANEL_METRICS');

      expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
      const metrics = /** @type {{ metrics?: { liveId?: string, recordedCount?: number } }} */ (
        result
      ).metrics;
      expect(metrics?.liveId).toBe('lv888888888');
      expect(typeof metrics?.recordedCount).toBe('number');
    });
  });
});
