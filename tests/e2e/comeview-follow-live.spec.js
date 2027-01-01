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

test('コメビュ: 一時停止中は、タブに戻っても新着を出さず、再開したら全部出す', async ({ context }) => {
  const key = 'tw.testchan.41234567890';
  const { page, send } = await openComeview(context, 'https://www.twitch.tv/testchan');
  const rows = page.locator('#cvList .nl-tl-row');
  const backToTab = () => page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 61_000; // 前の読み直しから 60 秒を過ぎた
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await send(key, Array.from({ length: 20 }, (_, i) => row(`before${i}`)));
  await expect(rows).toHaveCount(20, { timeout: 15_000 });
  await page.locator('#cvBtnPause').click();
  await send(key, Array.from({ length: 5 }, (_, i) => row(`paused${i}`)));
  await backToTab();
  await page.waitForTimeout(4000);
  await expect(rows).toHaveCount(20);
  await page.locator('#cvBtnPause').click();
  await expect(rows).toHaveCount(25, { timeout: 15_000 });
});

test('コメビュ: 読み直しの途中で一時停止しても、新着を出さず、再開したら全部出す', async ({ context }) => {
  const key = 'tw.testchan.41234567890';
  const { page, send } = await openComeview(context, 'https://www.twitch.tv/testchan');
  const rows = page.locator('#cvList .nl-tl-row');
  await send(key, Array.from({ length: 20 }, (_, i) => row(`before${i}`)));
  await expect(rows).toHaveCount(20, { timeout: 15_000 });
  const pause = page.locator('#cvBtnPause');
  await pause.click();
  await send(key, Array.from({ length: 5 }, (_, i) => row(`paused${i}`)));
  await page.waitForTimeout(3000); // 保存が終わるまで
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 61_000;
    const button = /** @type {HTMLElement} */ (document.getElementById('cvBtnPause'));
    button.click(); // 再開=読み直しが始まる
    button.click(); // 終わる前に止め直す
  });
  await page.waitForTimeout(4000);
  await expect(rows).toHaveCount(20);
  await pause.click();
  await expect(rows).toHaveCount(25, { timeout: 20_000 });
});
