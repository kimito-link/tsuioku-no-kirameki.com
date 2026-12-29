// 共有を切ったら、見えない送信担当(サイドパネルやポップアップの中で開いたままの画面)も送るのを止める。
// 切るのは別の画面(状態画面のタブ)なので、送信担当が起動時に読んだ同意のままだと送り続ける。
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';

const APP = 'https://app.tsuioku-no-kirameki.com/**';
const DEVICE = { deviceId: 'd'.repeat(32), writeKey: 'w'.repeat(43), viewToken: 'v'.repeat(43) };

test('別の画面で共有を切ると、開いたままの送信担当が新着を送らなくなる', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  let sends = 0;
  await context.route(APP, (route) => {
    const url = route.request().url();
    if (url.includes('action=events')) sends += 1;
    return route.fulfill({ json: url.includes('/device') ? { ok: true, ...DEVICE } : { ok: true, viewerActive: true, realtime: true } });
  });
  await sw.evaluate((cred) => chrome.storage.local.set({ nls_web_publish_opt_in: true, nls_status_device_cred_v1: cred }), DEVICE);
  const watch = await context.newPage(); // 配信を記録中のタブがある間だけ送る
  await watch.goto(E2E_MOCK_WATCH_URL);
  const page = await context.newPage();
  await page.goto(new URL('status.html?publisher=1', sw.url()).href);
  // 視聴ページが書く直近のコメントの代わり
  let no = 0;
  const comment = () => sw.evaluate((n) => chrome.storage.local.set({
    nls_live_events_tail_v1: { liveId: 'lv888888888', at: n, rows: [{ no: String(n), at: n, name: 'a', text: `コメント${n}`, userId: '1', kind: 'comment' }] }
  }), (no += 1));
  await expect.poll(async () => { await comment(); return sends; }, { timeout: 60_000, intervals: [1000] }).toBeGreaterThan(0);

  await sw.evaluate(() => chrome.storage.local.set({ nls_web_publish_opt_in: false }));
  await page.waitForTimeout(1500); // 切った瞬間に飛んでいた1回を待つ
  const before = sends;
  for (let i = 0; i < 8; i += 1) {
    await comment();
    await page.waitForTimeout(1000);
  }
  expect(sends).toBe(before);
});
