/**
 * Twitch の配信を途中から開くと、過去のコメントをさかのぼって読み足す。そのあいだも、いま来たコメントが
 * コメビュの一番下に見え続ける(2026-12-23・前は過去分が一番下に足され、新しいコメントを押し出していた)。
 */
import { test, expect } from './fixtures.js';

const KEY = 'tw.testchan.41234567890';

test('コメビュ: 過去分を読み足しているあいだも、いま来たコメントが一番下に見える', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const page = await context.newPage();
  await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`);
  const start = Date.now();
  const row = (/** @type {string} */ id, /** @type {number} */ at, extra = {}) => ({
    id, channelId: `tw:@${id}`, name: id, text: id, kind: 'text', amount: 0, currency: '', postedAtMs: at, iconUrl: '', ...extra,
  });
  const send = (/** @type {any[]} */ items) =>
    page.evaluate(([videoId, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items: its } }), /** @type {const} */ ([KEY, items]));
  const texts = () => page.locator('#cvList .nl-tl-row__text').allTextContents();

  await page.evaluate((key) => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.twitch.tv/testchan', key, at: Date.now() } }), KEY);
  await send(Array.from({ length: 5 }, (_, i) => row(`live${i}`, start - 5000 + i)));
  await page.reload();
  await expect.poll(async () => (await texts()).length, { timeout: 30_000 }).toBe(5);

  for (let page_ = 0; page_ < 3; page_ += 1) {
    await send(Array.from({ length: 100 }, (_, i) => row(`past${page_}-${i}`, start - 7_200_000 + page_ * 100_000 + i * 1000, { skipVoice: true })));
    await expect(page.locator('#cvCount')).toHaveText(`${5 + page_ + (page_ + 1) * 100} 件`, { timeout: 20_000 });
    await send([row(`live${5 + page_}`, Date.now())]);
    await expect.poll(async () => (await texts()).at(-1), { timeout: 20_000 }).toBe(`live${5 + page_}`);
  }

  const list = await texts();
  expect(list.length).toBe(120);
  expect(list.slice(-8), 'いま来たコメントが下にまとまる').toEqual(Array.from({ length: 8 }, (_, i) => `live${i}`));
  expect(list.slice(0, 112).every((t) => t.startsWith('past')), '過去分は上').toBe(true);
  expect(list[111], '過去分は新しい方が残る').toContain('past2-99');
});
