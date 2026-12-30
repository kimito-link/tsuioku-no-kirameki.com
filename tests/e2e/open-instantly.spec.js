// open-instantly.spec.js — 裏方(service worker)がふさがっていても、開いた直後に会場のボタンと横の欄が出るか(全サービス)。
//   2026-12-26 りんく「ひらいた瞬間会場モードやPOPがすぐでなかった」。どちらも裏方の返事を待ってから出していた。
//   裏方が空いているときだけ測ると見えないので、わざと数秒ふさいでから開く。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');
const BUSY_MS = 3500;
/** 本物の遅さ(直す前は裏方がふさがる3.5秒+約0.7秒)と、混んだ CI のゆらぎの間 */
const LIMIT_MS = 2500;

const PAGES = {
  ニコ生: 'https://live.nicovideo.jp/watch/lv345678901',
  ニコニコ動画: 'https://www.nicovideo.jp/watch/sm26391854',
  YouTube: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
  Twitch: 'https://www.twitch.tv/testchan',
  'Twitch の録画': 'https://www.twitch.tv/videos/2946030685',
  Kick: 'https://kick.com/testchan',
  ふわっち: 'https://whowatch.tv/viewer/78172731',
  SHOWROOM: 'https://www.showroom-live.com/r/testroom',
  ミクチャ: 'https://mixch.tv/u/19024635/live',
  ツイキャス: 'https://twitcasting.tv/testchan',
  TikTok: 'https://www.tiktok.com/@musubisu.jp/live',
  ABEMA: 'https://abema.tv/now-on-air/abema-news',
  Instagram: 'https://www.instagram.com/p/DAbcdefghij/',
};

const test = base.extend({
  context: async ({}, use) => { // eslint-disable-line no-empty-pattern
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--enable-unsafe-extension-debugging'],
    });
    await context.route(/^https?:\/\//, (r) => (r.request().resourceType() === 'document'
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>配信</title><main>配信のページ</main>' })
      : r.fulfill({ status: 404, body: '' })));
    await context.addInitScript(() => {
      new MutationObserver((_, o) => {
        if (!document.querySelector('.nlsb-toggle')) return;
        /** @type {any} */ (window).__toggleAt = performance.now();
        o.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    await use(context);
    await context.close();
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function worker(context) {
  return context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
}

/** 裏方をふさぐ。返り値を待つと、空いたのが分かる @param {import('@playwright/test').Worker} sw */
function blockWorker(sw) {
  return sw.evaluate((ms) => { const end = Date.now() + ms; while (Date.now() < end); }, BUSY_MS);
}

test('裏方がふさがっていても、全サービスで会場のボタンがすぐ出る', async ({ context }) => {
  test.setTimeout(240_000);
  const sw = await worker(context);
  for (const [name, url] of Object.entries(PAGES)) {
    const page = await context.newPage();
    const busy = blockWorker(sw);
    await page.goto(url, { waitUntil: 'commit' });
    await expect(page.locator('.nlsb-toggle'), name).toBeVisible({ timeout: 20_000 });
    expect.soft(await page.evaluate(() => /** @type {any} */ (window).__toggleAt), `${name}: ボタンが出るまで(ms)`).toBeLessThan(LIMIT_MS);
    await busy;
    // 会場が届いたら、同じボタンを引き取る(2つ並ばない)
    await expect(page.locator('#nlsb-venue-root .nlsb-toggle'), `${name}: 会場が届く`).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.nlsb-toggle'), name).toHaveCount(1);
    await page.close();
  }
  const rows = await sw.evaluate(async () => (await chrome.storage.local.get('yt_diag_venue_entry')).yt_diag_venue_entry);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.at(-1)).toMatchObject({ shownMs: expect.any(Number), readyMs: expect.any(Number) });
});

test('会場が届く前に押すと「ひらいています」と出て、届いたらそのまま開く', async ({ context }) => {
  const sw = await worker(context);
  const page = await context.newPage();
  const busy = blockWorker(sw);
  await page.goto(PAGES.Twitch, { waitUntil: 'commit' });
  const button = page.locator('.nlsb-toggle');
  await button.click();
  await expect(button).toHaveText('会場をひらいています');
  await busy;
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });
  await page.locator('.nlsb-close-btn').click();
  await expect(button).toHaveText('🏟 会場モード');
});

test('マウスを押している間に会場が届いても、離したら開く', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = await worker(context);
  for (const name of /** @type {const} */ (['ニコ生', 'YouTube', 'Twitch'])) {
    const page = await context.newPage();
    const busy = blockWorker(sw);
    await page.goto(PAGES[name], { waitUntil: 'commit' });
    await page.locator('.nlsb-toggle').hover();
    await page.mouse.down();
    await expect(page.locator('#nlsb-early-entry'), `${name}: 会場より先に押している`).toHaveCount(1);
    await busy;
    await expect(page.locator('#nlsb-venue-root .nlsb-toggle'), `${name}: 会場が届く`).toBeVisible({ timeout: 20_000 });
    await page.mouse.up();
    await expect(page.locator('html'), name).toHaveClass(/nlsb-venue-open/, { timeout: 10_000 });
    await page.waitForTimeout(300);
    await expect(page.locator('html'), `${name}: 開いたまま`).toHaveClass(/nlsb-venue-open/);
    await page.close();
  }
});

test('会場を出さないページと、ボタンを隠す設定では出さない', async ({ context }) => {
  const sw = await worker(context);
  const page = await context.newPage();
  await page.goto('https://www.twitch.tv/testchan/about');
  await page.waitForTimeout(2000);
  await expect(page.locator('.nlsb-toggle')).toHaveCount(0);
  await sw.evaluate(() => chrome.storage.local.set({ 'ytm:nls_venue_button_visible_v1': false, nls_venue_button_visible_v1: false }));
  for (const url of [PAGES.Twitch, PAGES.YouTube, PAGES.ニコ生]) {
    await page.goto(url);
    await page.waitForTimeout(2000);
    // 混んだ PC では設定を 300ms だけ待って会場を作り、OFF と分かってから隠す(venueButtonSetting.js)。要素が在るかでなく、見えるかで確かめる
    await expect(page.locator('.nlsb-toggle:visible'), url).toHaveCount(0);
  }
});

test('裏方がふさがっていても、ツールバーを押すと横の欄がすぐ開く', async ({ context }) => {
  const sw = await worker(context);
  const page = await context.newPage();
  await page.goto(PAGES.Twitch);
  const cdp = await /** @type {any} */ (context.browser()).newBrowserCDPSession();
  const tabs = (await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos;
  const targetId = tabs.find((/** @type {any} */ t) => t.url === PAGES.Twitch).targetId;
  const panels = async () => (await cdp.send('Target.getTargets')).targetInfos.filter((/** @type {any} */ t) => /\/sidepanel\.html/.test(t.url)).length;
  const press = () => cdp.send('Extensions.triggerAction', { id: new URL(sw.url()).host, targetId });

  // ページの中に出す設定の人の押下は、横の欄に奪わせない
  await sw.evaluate(() => chrome.storage.local.set({ nls_toolbar_action_policy: 'prefer_focus_inline' }));
  await expect.poll(() => sw.evaluate(async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick)).toBe(false);
  await sw.evaluate(() => chrome.storage.local.remove('nls_toolbar_action_policy'));
  await expect.poll(() => sw.evaluate(async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick)).toBe(true);

  const busy = blockWorker(sw);
  await page.waitForTimeout(200);
  const t0 = Date.now();
  void press();
  await expect.poll(panels, { intervals: [50], timeout: 10_000 }).toBe(1);
  expect(Date.now() - t0, '押してから横の欄が開くまで(ms)').toBeLessThan(LIMIT_MS);
  await busy;
});
