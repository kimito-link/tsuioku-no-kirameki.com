// nico-program-ended.spec.js — ニコ生の番組が終わったら、終了の印が1回だけ付くか(#1379)。
//
// 真因: 終了の文字を main 要素などで探していたが、本物のページに main は無く、終了の案内は class に program-end-guide を
//   含む要素に出る(2026-12-24 に会社PC で確認)。印が付かず、状態の画面は終わった番組をずっと「記録中」と出していた。
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const ENDED_KEY = 'nls_live_ended_lv888888888';

test('番組が終わると終了の印が付き、終了時刻はそのまま動かない', async ({ context }) => {
  test.setTimeout(90_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await sw.evaluate((url) => chrome.storage.local.set({ nls_recording_enabled: true, nls_last_watch_url: url }), MOCK_WATCH);
  const endedAt = () => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key]?.endedAt ?? 0, ENDED_KEY);

  const page = await context.newPage();
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForTimeout(9_000); // 見回り(4秒ごと)2回ぶん
  expect(await endedAt(), '放送中は印が付かない').toBe(0);

  await page.evaluate(() => {
    const guide = document.createElement('div');
    guide.className = '___program-end-guide___abc12';
    guide.textContent = 'この番組は終了しました';
    document.body.append(guide);
  });
  await expect.poll(endedAt, { timeout: 20_000 }).toBeGreaterThan(0);
  const first = await endedAt();
  await page.waitForTimeout(9_000);
  expect(await endedAt(), '見回りのたびに書き直さない').toBe(first);
});
