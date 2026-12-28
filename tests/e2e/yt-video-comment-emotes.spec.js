// yt-video-comment-emotes.spec.js — YouTube の動画のコメントと返信の絵の絵文字が、会場と横の欄で絵になる(名前の文字を出さない)。
//   コメントの形は 2026-12-28 に会社PC の本物のページで見たもの(絵の場所は伏せ字)。本物の YouTube には繋がない。
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const extensionPath = path.join(root, 'extension');
const VID = 'kKl0E22tU78';
const thread = fs.readFileSync(path.join(root, 'src/lib/youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8');
const CRY = 'https://yt3.googleusercontent.com/sample_cry_0123456789=s16-w24-h24-c-k-nd';
const HEART = 'https://lh3.googleusercontent.com/sample_heart_0123456789=s16-w24-h24-c-k-nd';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const pageHtml = `<!doctype html><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>テスト - YouTube</title><h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '321', lengthSeconds: '754' } })};</script>
<div id="comments"></div>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', ...browserWindow(), viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await use(context);
    await context.close();
  },
});

test('動画のコメントと返信の絵文字は、会場でも横の欄でも絵で出る', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/^https:\/\/(yt3|lh3)\.googleusercontent\.com\//, (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
  await context.route('https://www.youtube.com/**', (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: pageHtml }) : r.fulfill({ status: 204, body: '' })));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.evaluate(({ html, src, heart }) => {
    const box = document.getElementById('comments');
    const img = `<img alt="ごうきゅう" src="${src}">`;
    [['aozora', img], ['bunko', `泣いた<img alt="face-red-heart-shape" src="${heart}">`]].forEach(([name, body], i) => {
      const host = document.createElement('div');
      host.innerHTML = html.replaceAll('HikakinTV', name).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-puwlZl4Aa000${i}`);
      const el = host.firstElementChild;
      el.querySelector('#replies')?.remove();
      el.querySelector('#content-text').innerHTML = body;
      box.append(el);
    });
  }, { html: thread, src: CRY, heart: HEART });

  // 置き場は yt3 と lh3 の両方(lh3 は 0.1.2679 で文字のまま出ていた・2026-12-28 会社PC)
  const pictures = async (els) => (await els.evaluateAll((a) => a.map((e) => getComputedStyle(e).backgroundImage))).map((u) => /(yt3|lh3)\.googleusercontent\.com\/sample_\w+=w72/.exec(u)?.[1]).sort();
  await page.locator('button', { hasText: '会場モード' }).first().click();
  const seats = page.locator('.nlsb-vgrid-text');
  await expect(seats).toHaveCount(2, { timeout: 30_000 });
  await expect(seats.locator('.nl-emote')).toHaveCount(2);
  expect(await pictures(seats.locator('.nl-emote'))).toEqual(['lh3', 'yt3']);
  expect((await seats.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '泣いた']);
  // 席を押すと出る発言パネルにも、名前の文字を出さない
  await page.locator('.nlsb-vgrid-unit').first().locator('.nlsb-vgrid-text').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('venue.png') });

  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const lines = panel.frameLocator('iframe[data-nl-src]').locator('.nlsb-nvv__text');
  await expect(lines).toHaveCount(2, { timeout: 30_000 });
  await expect(lines.locator('.nl-emote')).toHaveCount(2);
  expect(await pictures(lines.locator('.nl-emote'))).toEqual(['lh3', 'yt3']);
  expect((await lines.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '泣いた']);
  await lines.first().click();
  await panel.waitForTimeout(1500);
  await panel.screenshot({ path: test.info().outputPath('panel.png') });
});
