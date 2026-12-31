/** コメビュで過去の行を読んでいるとき、全体の読み直しで読んでいる場所が動かないか。 */
import { test, expect } from './fixtures.js';

const KEY = 'tw.testchan.41234567890';
const row = (/** @type {string} */ id, /** @type {string} */ text) => ({
  id, channelId: `tw:@${id}`, name: id, text, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now(), iconUrl: '',
});

for (const width of [1280, 390]) {
  test(`コメビュ: 過去の行を読んでいる間に読み直しても、同じ行が同じ高さにある(幅${width})`, async ({ context }) => {
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`);
    await page.evaluate(() => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.twitch.tv/testchan', at: Date.now() } }));
    await page.reload();
    await page.waitForTimeout(2000);
    const send = (/** @type {any[]} */ items) =>
      page.evaluate(([v, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: v, items: its } }), /** @type {const} */ ([KEY, items]));
    const rows = page.locator('#cvList .nl-tl-row');
    await send(Array.from({ length: 40 }, (_, i) => row(`old${i}`, `${i}番目 ${'長い発言です。'.repeat((i % 4) * 12)}`)));
    await expect(rows).toHaveCount(40, { timeout: 15_000 });

    const reading = () => page.locator('#cvList').evaluate((list) => {
      const top = list.getBoundingClientRect().top;
      const first = [...list.querySelectorAll('.nl-tl-row')].find((el) => el.getBoundingClientRect().bottom > top);
      return { text: first?.querySelector('.nl-tl-row__text')?.textContent?.slice(0, 6), y: Math.round((first?.getBoundingClientRect().top || 0) - top) };
    });
    await rows.nth(10).evaluate((el) => {
      const list = /** @type {HTMLElement} */ (document.getElementById('cvList'));
      list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top + 7;
    });
    await page.waitForTimeout(500);
    const before = await reading();
    expect(before.text).toContain('10番目');

    // 別のタブを見ている間に 5 件届き、60 秒を過ぎて戻る
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await send(Array.from({ length: 5 }, (_, i) => row(`new${i}`, `新着${i} ${'長い発言です。'.repeat(20)}`)));
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 61_000;
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(rows).toHaveCount(45, { timeout: 15_000 });
    await page.waitForTimeout(500);
    const after = await reading();
    expect(after.text).toBe(before.text);
    expect(Math.abs(after.y - before.y), '読んでいる行のずれ(px)').toBeLessThanOrEqual(1);
  });
}
