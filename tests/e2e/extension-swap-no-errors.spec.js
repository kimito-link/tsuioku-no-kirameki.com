// extension-swap-no-errors.spec.js — 拡張の版が替わったあと、開いたままの配信ページ(全サービス)で会場を触っても、
//   拡張のエラー欄に「Extension context invalidated」が積まれないか(2026-12-24 TikTok ライブで報告)。
//   本物のサイトには出ない。ページは空の HTML に差し替え、content script は manifest のとおりに本物が入る。
import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');

const PAGES = {
  ニコ生: 'https://live.nicovideo.jp/watch/lv123456789',
  ニコニコ動画: 'https://www.nicovideo.jp/watch/sm9',
  YouTube: 'https://www.youtube.com/watch?v=abcdefghijk',
  Twitch: 'https://www.twitch.tv/someuser',
  'Twitch 録画': 'https://www.twitch.tv/videos/123456789',
  Kick: 'https://kick.com/someuser',
  ツイキャス: 'https://twitcasting.tv/someuser',
  ふわっち: 'https://whowatch.tv/viewer/12345678',
  SHOWROOM: 'https://www.showroom-live.com/r/someroom',
  ミクチャ: 'https://mixch.tv/u/12345678/live',
  TikTok: 'https://www.tiktok.com/@some.user/live',
  ABEMA: 'https://abema.tv/now-on-air/abema-news',
};
/** 記録・会場の部品が空のページでは載らないもの(ほかの試験が見る) */
const NO_VENUE_ON_BLANK = new Set(['YouTube']);

test('版が替わったあと古いページで会場を触っても、全サービスでエラーが出ない', async () => {
  test.setTimeout(180_000);
  const context = await chromium.launchPersistentContext('', {
    ...browserWindow(),
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    await context.route(/^https?:/, (route) => route.request().resourceType() === 'document'
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title><body><video></video></body>' })
      : route.fulfill({ contentType: 'application/json', body: '{}' }));
    /** @type {string[]} */
    const errors = [];
    /** @type {{ name: string, page: import('@playwright/test').Page }[]} */
    const opened = [];
    for (const [name, url] of Object.entries(PAGES)) {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Runtime.enable');
      cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(`${name}: ${d.text} ${d.exception?.description || ''}`));
      await page.goto(url);
      opened.push({ name, page });
    }
    const buttons = (/** @type {import('@playwright/test').Page} */ page) => page.locator('[class*="nlsb"] button').count();
    for (const { name, page } of opened) {
      if (!NO_VENUE_ON_BLANK.has(name)) await expect.poll(() => buttons(page), { message: `${name} に会場が載る`, timeout: 30_000 }).toBeGreaterThan(0);
      // 自分で読み込み直す見回りを待たせ、古いページのまま触る
      await page.evaluate(() => sessionStorage.setItem('nls_orphan_auto_reload_at', String(Date.now())));
    }
    expect(errors).toEqual([]);

    const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await sw.evaluate(() => chrome.runtime.reload()).catch(() => {});
    await opened[0].page.waitForTimeout(3000);

    for (const { page } of opened) {
      await page.evaluate(() => {
        for (const type of ['visibilitychange', 'click', 'scroll']) document.dispatchEvent(new Event(type, { bubbles: true }));
        for (const type of ['focus', 'popstate', 'resize']) window.dispatchEvent(new Event(type));
        for (const b of document.querySelectorAll('[class*="nlsb"] button')) /** @type {HTMLElement} */ (b).click();
      });
    }
    await opened[0].page.waitForTimeout(3000);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
