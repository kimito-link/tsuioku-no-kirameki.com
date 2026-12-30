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

test("全サービス: 会場で開く人物の詳細は不透明で、発言を多く読める", async ({ context }) => {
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
    for (const [width, height] of [[1280, 800], [640, 800], [420, 600]]) {
      await page.setViewportSize({ width, height });
      const m = await page.evaluate(() => {
        const panel = /** @type {HTMLElement} */ (document.querySelector('.nlsb-speech-panel'));
        const hidden = panel.hidden;
        const filler = document.createElement('div');
        filler.style.height = '450px';
        panel.hidden = false;
        panel.append(filler);
        const cs = getComputedStyle(panel);
        const r = panel.getBoundingClientRect();
        const result = { bg: cs.backgroundColor, top: r.top, bottom: r.bottom, height: r.height, overflow: cs.overflowY };
        filler.remove();
        panel.hidden = hidden;
        return result;
      });
      const at = name + ' ' + width + 'x' + height + ' ' + JSON.stringify(m);
      expect.soft(m.bg, at).toBe('rgb(18, 22, 30)');
      expect.soft(m.top, at).toBeGreaterThanOrEqual(0);
      expect.soft(m.bottom, at).toBeLessThanOrEqual(height);
      expect.soft(m.height, at).toBeGreaterThanOrEqual(Math.min(450, height * 0.92 - 200) - 2);
      expect.soft(m.overflow, at).toBe('auto');
      console.log(at);
    }
    await page.close();
  }
});
