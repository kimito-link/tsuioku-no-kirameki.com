/**
 * コメビュが「いま来たコメント」に付いていくか(2026-12-23・本物の Twitch で2つの抜けを確認)。
 *   1) 配信の最初の記録より先に開くと、仮のキーを見続けて空のままだった
 *   2) 流れが速いと、なめらかスクロールの途中で「下にいない」と見なされ、一覧が古い行で止まった
 */
import { test, expect } from './fixtures.js';

const row = (/** @type {string} */ id) => ({
  id, channelId: `tw:@${id}`, name: id, text: id, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now(), iconUrl: '',
});

/** @param {import('@playwright/test').BrowserContext} context @param {string} url */
async function openComeview(context, url) {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const page = await context.newPage();
  const address = `${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`;
  await page.goto(address);
  await page.evaluate((u) => chrome.storage.local.set({ yt_last_stream_url: { url: u, at: Date.now() } }), url);
  await page.reload();
  await page.waitForTimeout(2000); // 記録が無いまま落ち着かせる
  const send = (/** @type {string} */ videoId, /** @type {any[]} */ items) =>
    page.evaluate(([v, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: v, items: its } }), /** @type {const} */ ([videoId, items]));
  return { page, send };
}

for (const [service, url, key] of [
  ['Twitch', 'https://www.twitch.tv/testchan', 'tw.testchan.41234567890'],
  ['Kick', 'https://kick.com/testchan', 'kk.testchan.41234567'],
]) {
  test(`コメビュ: ${service} の最初の記録より先に開いても、コメントが出る`, async ({ context }) => {
    const { page, send } = await openComeview(context, url);
    await expect(page.locator('#cvList .nl-tl-row')).toHaveCount(0);
    await send(key, [row('first')]);
    await expect(page.locator('#cvList .nl-tl-row__text').last()).toHaveText('first', { timeout: 15_000 });
  });
}

test('コメビュ: 流れが速くても、一番新しいコメントが見えている', async ({ context }) => {
  const key = 'tw.testchan.41234567890';
  const { page, send } = await openComeview(context, 'https://www.twitch.tv/testchan');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (let i = 0; i < 40; i += 1) {
    await send(key, Array.from({ length: 6 }, (_, k) => row(`fast${i}-${k}`)));
    await page.waitForTimeout(150);
  }
  await expect(page.locator('#cvList .nl-tl-row__text').last()).toHaveText('fast39-5', { timeout: 20_000 });
  const gap = await page.locator('#cvList').evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
  expect(gap, '一番下からの離れ(px)').toBeLessThan(40);
});
