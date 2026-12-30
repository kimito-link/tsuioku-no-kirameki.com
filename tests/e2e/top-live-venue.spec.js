// top-live-venue.spec.js — 各サービスのトップで流れている配信を、「会場モード」で開いてそのまま会場を始められるか。トップへ戻ると横の欄が案内に戻るか。
//   2026-12-27 りんく「会場が kick ででてない」(kick.com のトップ)。映像とリンクの置き方は、同じ日に本物のページで読んだ形。本物のサイトへは出ない。
import { test, expect } from './fixtures.js';

const VIDEO = '<video style="display:block;width:100%;height:420px;background:#345"></video>';
/** @type {Record<string, { top: string, live: string, html: string, spa?: boolean }>} */
const SITES = {
  Kick: { top: 'https://kick.com/', live: '/herolive', spa: true, html: `<a href="/herolive">${VIDEO}</a><section><a href="/other1">ほか</a><a href="/other2">ほか</a></section>` },
  Twitch: { top: 'https://www.twitch.tv/', live: '/herolive', spa: true, html: `<section><div><div>${VIDEO}</div></div><div><a href="/herolive">顔</a><a href="/directory/category/irl">雑談</a></div></section><section><a href="/other1">ほか</a></section>` },
  ミクチャ: { top: 'https://mixch.tv/', live: '/u/18935346/live', html: `<a href="/u/18935346/live">${VIDEO}</a>` },
  ふわっち: { top: 'https://whowatch.tv/', live: '/viewer/78872786', html: `<a class="video-link" href="/viewer/78872786"><live-player></live-player></a><script>document.querySelector('live-player').attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(VIDEO)}</script>` },
  ニコ生: { top: 'https://live.nicovideo.jp/', live: '/watch/lv351971752', html: '<iframe src="https://ext.live.nicovideo.jp/watch/lv351971752" style="width:100%;height:420px"></iframe>' },
};

/** @param {import('@playwright/test').BrowserContext} context @param {{ spaMs?: number, loadMs?: number }} [slow] ページの中の移動・配信ページの読み込みにかかる時間 */
async function prepare(context, { spaMs = 0, loadMs = 0 } = {}) {
  await context.route(/^https:\/\/(?!127)/, async (r) => {
    const u = new URL(r.request().url());
    if (r.request().resourceType() !== 'document') return r.abort();
    const site = Object.values(SITES).find((s) => new URL(s.top).hostname === u.hostname);
    const top = site?.html || '';
    const body = u.pathname === '/' && site ? top : '配信のページ';
    if (u.pathname !== '/') await new Promise((done) => { setTimeout(done, loadMs); });
    return r.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><meta charset="utf-8"><title>${u.hostname}</title><main>${body}</main><script>
        if (${Boolean(site?.spa)}) document.addEventListener('click', (e) => {
          const a = e.target.closest?.('a'); if (!a) return;
          e.preventDefault();
          setTimeout(() => { history.pushState({}, '', a.getAttribute('href')); document.querySelector('main').textContent = '配信のページ'; }, ${spaMs});
        });
        window.__top = () => { history.pushState({}, '', '/'); document.querySelector('main').innerHTML = ${JSON.stringify(top).replaceAll('</', '<\\/')}; };
      </script>`,
    });
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
  return sw;
}

for (const [name, site] of Object.entries(SITES)) {
  test(`${name} のトップで会場モードを押すと、流れている配信が開いて会場が始まる`, async ({ context }) => {
    test.setTimeout(90_000);
    await prepare(context);
    const page = await context.newPage();
    await page.goto(site.top);
    const button = page.locator('.nlsb-toggle:visible');
    await expect(button).toHaveCount(1, { timeout: 5000 });
    await button.click();
    await expect(page).toHaveURL(new URL(site.live, site.top).href);
    await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });

    if (!site.spa) return;
    // トップへ戻っても、同じボタンでもう一度開ける
    await page.locator('#nlsb-venue-root .nlsb-close-btn').click();
    await page.evaluate(() => /** @type {any} */ (window).__top());
    await page.waitForTimeout(3000);
    await expect(button).toHaveCount(1);
    await button.click();
    await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });
  });
}

// 0.1.2664 の Kick: 2回に1回、配信ページへ移っても会場が開かなかった
test('配信ページへの移動が遅くても、会場が開く', async ({ context }) => {
  await prepare(context, { spaMs: 1700, loadMs: 1500 });
  const page = await context.newPage();
  await page.goto(SITES.Kick.top);
  await page.locator('.nlsb-toggle').click();
  await expect(page).toHaveURL('https://kick.com/herolive');
  await page.waitForTimeout(2500); // 読み込み直しが済むまで
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });
});

test('流れている配信が無ければ理由を出し、ボタンを隠す設定ではトップにも出さない', async ({ context }) => {
  const sw = await prepare(context);
  const page = await context.newPage();
  await page.goto(SITES.Kick.top);
  await page.evaluate(() => { document.querySelector('main').textContent = ''; });
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-toggle')).toHaveText('配信が流れてから押してください');
  await sw.evaluate(() => chrome.storage.local.set({ 'ytm:nls_venue_button_visible_v1': false, nls_venue_button_visible_v1: false }));
  for (const s of [SITES.Kick, SITES.ニコ生]) {
    await page.goto(s.top);
    await page.waitForTimeout(2000);
    await expect(page.locator('.nlsb-toggle'), s.top).toHaveCount(0);
  }
});

// 位置は 2026-12-27 に本物のふわっちで測ったもの(1280×800 と 640×1100)
for (const [width, height, bar, close] of [[1280, 800, 86, 23], [640, 1100, 134, 47]]) {
  test(`ふわっちの Cookie 案内の「閉じる」を、会場のボタンが隠さない(${width}×${height})`, async ({ context }) => {
    await prepare(context);
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    // 案内は拡張のボタンより先に出ていることも、後から出ることもある
    await page.addInitScript(([h, top]) => {
      document.addEventListener('DOMContentLoaded', () => document.body.insertAdjacentHTML('beforeend',
        `<div class="cc-window" style="position:fixed;inset:auto 0 0;height:${h}px;z-index:9999;background:#ccc"><a class="cc-btn cc-dismiss" style="position:absolute;right:29px;top:${top}px;width:140px;height:40px" onclick="this.parentNode.style.display='none'">閉じる</a></div>`));
    }, [bar, close]);
    await page.goto(SITES.ふわっち.top);
    await expect(page.locator('.nlsb-toggle')).toBeVisible();
    await page.locator('.cc-dismiss').click({ timeout: 3000, position: { x: 100, y: 20 } });
    await expect(page.locator('.cc-window')).toBeHidden();
  });
}
