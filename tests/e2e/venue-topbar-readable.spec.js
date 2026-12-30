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

test("全サービス: 会場の上の固定の文字が長い話題でも切れない", async ({ context }) => {
  test.setTimeout(240_000);
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await context.route(/^https?:\/\//, (r) => r.request().resourceType() === 'document'
    ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>見本</title><main>見本の配信ページ</main>' })
    : r.abort());
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_first_hint_seen_v1: true, 'ytm:nls_venue_first_hint_seen_v1': true }));
  for (const [name, url] of PAGES) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await page.bringToFront();
    const toggle = page.locator('#nlsb-venue-root .nlsb-toggle');
    await expect(toggle, name).toBeVisible({ timeout: 20_000 });
    await toggle.click();
    await expect(page.locator('.nlsb-seating'), name).toBeVisible();
    await expect(page.locator('.nlsb-bar .nlsb-atm').first(), name).toBeAttached();
    await page.waitForTimeout(500);
    for (const width of [1280, 1000, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const seating = /** @type {HTMLElement} */ (document.querySelector('.nlsb-seating'));
        const bar = /** @type {HTMLElement} */ (seating.querySelector('.nlsb-bar .nlsb-atm'));
        if (!bar) throw new Error('場の空気が見つからない');
        const old = Array.from(bar.childNodes);
        const html = '<span class="nlsb-atm-slim__tag">場の空気</span><span class="nlsb-atm-slim__voice">' + '質問「その曲なんですか？」2人・'.repeat(8) + '</span><span class="nlsb-atm__temp">どちらでもない</span><div class="nlsb-atm__thermo"></div>';
        const holder = document.createElement('div');
        holder.innerHTML = html;
        const added = Array.from(holder.childNodes);
        bar.replaceChildren(...added);
        /** @param {string} sel */
        const size = (sel) => {
          const el = /** @type {HTMLElement} */ (bar.querySelector(sel));
          const cs = getComputedStyle(el);
          return { display: cs.display, client: el.clientWidth, scroll: el.scrollWidth };
        };
        const result = { mode: seating.dataset.controls, tag: size('.nlsb-atm-slim__tag'), temp: size('.nlsb-atm__temp'), thermo: size('.nlsb-atm__thermo') };
        bar.replaceChildren(...old);
        return result;
      });
      const at = name + ' ' + width + ' ' + JSON.stringify(m);
      if (width === 1280) expect(m.mode, at).toBe('wide');
      expect.soft(m.temp.display, at).not.toBe('none');
      expect.soft(m.temp.scroll - m.temp.client, at).toBeLessThanOrEqual(1);
      if (m.mode === 'wide') {
        expect.soft(m.tag.client, at).toBeGreaterThan(0);
        expect.soft(m.tag.scroll - m.tag.client, at).toBeLessThanOrEqual(1);
      }
      console.log(at);
    }
    await page.close();
  }
});
