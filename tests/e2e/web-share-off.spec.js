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

test('OFF を保存できなくてもサーバーのデータを消し、知らせが画面に残る', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  let deletes = 0;
  await context.route(APP, (route) => {
    if (route.request().method() === 'DELETE') deletes += 1;
    return route.fulfill({ json: { ok: true, ...DEVICE, viewerActive: true, realtime: true } });
  });
  await sw.evaluate((cred) => chrome.storage.local.set({ nls_web_publish_opt_in: true, nls_status_device_cred_v1: cred }), { ...DEVICE, appOrigin: new URL(APP).origin });
  const page = await context.newPage();
  await page.goto(new URL('status.html', sw.url()).href);
  await page.evaluate(() => {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = (v) => ('nls_web_publish_opt_in' in v ? Promise.reject(new Error('IO error')) : set(v));
    const remove = chrome.storage.local.remove.bind(chrome.storage.local);
    chrome.storage.local.remove = (k) => (k === 'nls_web_publish_opt_in' ? Promise.reject(new Error('IO error')) : remove(k));
  });
  await page.getByRole('checkbox', { name: /スマホで見る：/ }).click();
  const notice = page.getByText('OFF を保存できませんでした');
  await expect(notice).toBeVisible();
  expect(deletes).toBe(1);
  await page.waitForTimeout(6000); // 画面は数秒ごとに作り直す
  await expect(notice).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(notice).toBeInViewport();
  }
});
