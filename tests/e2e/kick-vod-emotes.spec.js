// kick-vod-emotes.spec.js — Kick の録画の会場で、絵文字が [emote:数字:名前] の文字のまま出ないこと(2026-12-26 本物の録画で見つけた)。
//   ページ・録画の一覧・コメントの口は route で返す。本物の Kick には繋がない。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const SHOTS = process.env.KICK_VOD_SHOTS || '';
const VIDEO = '01a23dec-9ab0-7c76-8848-3eebb6d3ec5f';
const START = Date.parse('2026-12-03T22:00:46Z');
const EMOTE_URL = 'https://files.kick.com/emotes/37226/fullsize';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const TEXTS = ['[emote:37226:KEKW] わこつ', 'たのしい[emote:37226:KEKW]', '[emote:37226:KEKW][emote:37226:KEKW]', 'こんばんは'];
const messages = TEXTS.map((content, i) => ({
  id: `m-${i}`, chat_id: 668, user_id: 100 + i, content, type: 'message',
  sender: { id: 100 + i, slug: `fan-${i}`, username: `Fan${i}`, identity: { color: '#fff', badges: [] } },
  created_at: new Date(START + (i + 1) * 1000).toISOString(),
}));

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  }
});

test('Kick の録画の会場: 絵文字は画像になり、印の文字は残らない', async ({ context }) => {
  test.setTimeout(120_000);
  const json = (/** @type {unknown} */ body) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  await context.route('https://kick.com/**', (route) => (
    new URL(route.request().url()).pathname === '/api/v2/channels/testkick'
      ? route.fulfill(json({ id: 668, user_id: 66, slug: 'testkick', chatroom: { id: 668 }, user: { username: 'testkick' }, livestream: null }))
      : route.request().resourceType() === 'document'
        ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>録画</title><video></video><div id="chatroom-messages"></div>' })
        : route.fulfill({ status: 404, body: '' })
  ));
  await context.route('https://web.kick.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/videos')) {
      return route.fulfill(json({ data: [{ id: VIDEO, start_time: '2026-12-03T22:00:46Z', duration: 10, channel: { id: 668, slug: 'testkick' } }] }));
    }
    const first = Date.parse(url.searchParams.get('start_time') || '') === START;
    return route.fulfill(json({ data: { messages: first ? messages : [] } }));
  });
  await context.route('https://files.kick.com/**', (route) => (
    route.request().url() === EMOTE_URL ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : route.fulfill({ status: 404, body: '' })
  ));

  const page = await context.newPage();
  await page.goto(`https://kick.com/testkick/videos/${VIDEO}`);
  await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
  await expect(page.locator('.nlsb-vgrid-unit')).toHaveCount(TEXTS.length, { timeout: 30_000 });
  await expect(page.locator('.nlsb-vgrid-text .nl-emote')).toHaveCount(4, { timeout: 15_000 });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kick-vod-venue.png') });
  expect(await page.evaluate(() => document.body.textContent)).not.toContain('[emote:');

  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('yt_kk_emotes')).yt_kk_emotes), { timeout: 10_000 }).toEqual({ KEKW: EMOTE_URL });

  // 横の欄の一覧でも同じ
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await expect.poll(() => panel.evaluate(() => document.body.textContent || ''), { timeout: 30_000 }).toContain('こんばんは');
  expect(await panel.evaluate(() => document.body.textContent)).not.toContain('[emote:');
  if (SHOTS) await panel.screenshot({ path: path.join(SHOTS, 'kick-vod-panel.png') });
});
