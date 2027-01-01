// 各サービスのページを模擬し、外へはつながずに確かめる。
import { testOffline as test, expect } from './fixtures.js';

/** @type {[string, string][]} */
const PAGES = [
  ["niconico-live","https://live.nicovideo.jp/watch/lv345678901"],
  ["niconico-video","https://www.nicovideo.jp/watch/sm26391854"],
  ["youtube-live","https://www.youtube.com/live/jfKfPfyJRdk"],
  ["youtube-video","https://www.youtube.com/watch?v=kKl0E22tU78"],
  ["twitch-live","https://www.twitch.tv/testchan"],
  ["twitch-vod","https://www.twitch.tv/videos/2946030685"],
  ["kick-live","https://kick.com/testchan"],
  ["whowatch-live","https://whowatch.tv/viewer/78172731"],
  ["showroom-live","https://www.showroom-live.com/r/testroom"],
  ["mixch-live","https://mixch.tv/u/19024635/live"],
  ["twitcasting-live","https://twitcasting.tv/testchan"],
  ["tiktok-live","https://www.tiktok.com/@musubisu.jp/live"],
  ["abema-live","https://abema.tv/now-on-air/abema-news"],
  ["instagram-post","https://www.instagram.com/p/DAbcdefghij/"],
];

test("全サービス: 横の欄の下のボタンが、どのスクロール位置でも内容に重ならない", async ({ context }) => {
  test.setTimeout(240_000);
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const base = 'chrome-extension://' + new URL(sw.url()).hostname;
  await context.route(/^https?:\/\//, (r) => r.request().resourceType() === 'document'
    ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>見本</title><main>見本の配信ページ</main>' })
    : r.abort());
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_first_hint_seen_v1: true, 'ytm:nls_venue_first_hint_seen_v1': true }));
  for (const [name, url] of PAGES) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await page.bringToFront();
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 420, height: 800 });
    await panel.goto(base + '/' + (name.startsWith('niconico') ? 'sidepanel.html' : 'yt-sidepanel.html'));
    await page.bringToFront();
    const findFrame = () => panel.frames().find((f) => f.url().includes('/popup.html'));
    await expect.poll(async () => !!findFrame() || await panel.locator('#nlPopTopBtn').count() > 0, { timeout: 20_000 }).toBe(true);
    const frame = findFrame() || panel.mainFrame();
    await frame.locator('#nlPopTopBtn').waitFor({ state: 'attached', timeout: 20_000 });
    await panel.waitForTimeout(1000);
    await frame.locator('.nl-main').evaluate((el) => {
      const filler = document.createElement('div');
      filler.style.cssText = 'height:3000px;flex:none';
      el.prepend(filler);
    });
    for (const width of [420, 340]) {
      await panel.setViewportSize({ width, height: 800 });
      for (const pos of [0, 900, 100000]) {
        await frame.locator('.nl-main').evaluate((el, y) => { el.scrollTop = y; }, pos);
        await panel.waitForTimeout(100);
        if (pos === 900) {
          await expect.poll(async () => frame.evaluate(() => {
            const main = document.querySelector('.nl-main');
            const top = /** @type {HTMLElement} */ (document.getElementById('nlPopTopBtn'));
            if (main && main.scrollTop <= 200) main.scrollTop = 900;
            return !top.hidden;
          }), { message: name + ' TOPへが出る', timeout: 10000 }).toBe(true);
        }
        const m = await frame.evaluate(() => {
          const main = /** @type {HTMLElement} */ (document.querySelector('.nl-main'));
          const r = main.getBoundingClientRect();
          const buttons = ['#micQuickOpenBtn', '#composeQuickOpenBtn', '#nlPopTopBtn'].flatMap((sel) => {
            const el = document.querySelector(sel);
            if (!el) return [];
            const b = el.getBoundingClientRect();
            return b.width && b.height && getComputedStyle(el).display !== 'none' ? [{ sel, top: b.top, bottom: b.bottom }] : [];
          });
          return { mainTop: r.top, mainBottom: r.bottom, height: innerHeight, buttons };
        });
        const at = name + ' ' + width + ' scroll=' + pos + ' ' + JSON.stringify(m);
        expect.soft(m.mainBottom - m.mainTop, at).toBeGreaterThan(400);
        if (pos === 900) expect.soft(m.buttons.some((b) => b.sel === '#nlPopTopBtn'), at).toBe(true);
        for (const b of m.buttons) {
          expect.soft(b.top, at).toBeGreaterThanOrEqual(m.mainBottom - 1);
          expect.soft(b.bottom, at).toBeLessThanOrEqual(m.height + 1);
        }
        if (width === 420 && pos === 900) console.log(at);
      }
    }
    await panel.close();
    await page.close();
  }
});
