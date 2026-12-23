// screen-readability.spec.js — 2026-12-10(りんく「このみずらさはこれからなおるの？」「全体でみて」「名前が2重にでてる」):
//   画面に実際に出ている文字を全部拾い、文字色と(親から受け継いだ)地の色で読めるかを測る。
//   CSS の同じ規則だけを見る check:css-contrast では、透明な吹き出しの下の暗い欄のような「受け継いだ地」が見えなかった。
//   判定の正本は src/lib/cssContrastRatchet.js の renderedTextContrast(WCAG AA)。読むのは helpers/renderedContrast.js。
import { test, test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRenderedText, lowContrastText, duplicateTileNames } from './helpers/renderedContrast.js';
import { nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_CSS } from '../../src/lib/niconico/nicoVideoVenueHtml.js';
import { EMOTION_KINDS, emotionMetaOf, emotionColorOf } from '../../src/lib/commentEmotionHeatmap.js';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const replies = [
  { id: 'UCowner', name: '@owner', handle: '@owner', kind: 'creator', verified: true, text: '見てくれてありがとう', avatarUrl: '' },
  { id: 'UCviewer', name: 'sonchuzan', handle: '@sonchuzan', kind: 'viewer', text: '私も似た感想です', avatarUrl: '' },
];

test('動画の会場(横の欄)の文字は、どの気持ちの色の席でも読める(返信・名前・時刻も)', async ({ page }) => {
  const seats = EMOTION_KINDS.map((kind, i) => {
    const meta = emotionMetaOf(kind);
    const color = emotionColorOf(kind);
    return {
      key: `k${i}`,
      userId: `UC${i}`,
      name: `@person${i}`,
      text: `${meta.label}のコメント`,
      emotion: { kind, icon: meta.icon, label: meta.label, color: color.color, light: color.light },
      sentiment: meta.legacySentiment,
      timeLabel: '13日前',
      likeLabel: '👍7',
      replyCount: 5,
      replies,
    };
  });
  const html = nicoVideoVenueInnerHtml({ seats, seatCount: seats.length, hiddenCount: 3, moodColors: [], mood: { summaryLabel: '落ち着いている' } }, 'youtube');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fffdf8;font-family:sans-serif}${NICO_VIDEO_VENUE_CSS}</style>${html}`);
  const bad = lowContrastText(await readRenderedText(page, '.nlsb-nvv'));
  if (process.env.READABILITY_SHOTS) await page.locator('.nlsb-nvv').screenshot({ path: path.join(process.env.READABILITY_SHOTS, 'nvv-all-moods.png') });
  expect(bad, JSON.stringify(bad, null, 1)).toEqual([]);
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const FIX = path.resolve(__dirname, '../../src/lib/youtube/fixtures/real-dom');
const VID = 'kKl0E22tU78';
const threads =
  fs.readFileSync(path.join(FIX, 'kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8') +
  fs.readFileSync(path.join(FIX, 'kKl0E22tU78-thread-kvibaba.slim.html'), 'utf8');

const player = {
  videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '6781234', lengthSeconds: '754' },
  microformat: { playerMicroformatRenderer: { likeCount: '12345', publishDate: '2026-11-13T05:00:00-08:00' } },
};
const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト - YouTube</title></head><body>
<h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>
<div id="comments">${threads}</div>
</body></html>`;

const extTest = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    // content script は headless では載らない(playwright.config と同じ)。CI は xvfb の仮想画面
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://') && w.url().includes('/background'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}


extTest('拡張の画面(ポップアップ・横の欄・状態・視聴ページの会場)の文字が読め、タイルの名前が2重に出ない', async ({ context }) => {
  await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
    if (route.request().resourceType() !== 'document') { await route.fulfill({ status: 204, body: '' }); return; }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml });
  });
  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await expect.poll(async () => (await sw.evaluate(async () => (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1?.videoId || '')), { timeout: 30_000 }).toBe(VID);
  const base = sw.url().replace(/\/[^/]*$/, '');
  /** @type {Record<string, unknown[]>} */
  const bad = {};
  /** @type {Record<string, string[]>} */
  const doubled = {};
  for (const name of ['yt-sidepanel.html', 'popup.html', 'yt-comeview.html', 'status.html']) {
    const ext = await context.newPage();
    await ext.goto(`${base}/${name}`);
    await page.bringToFront();
    await ext.waitForTimeout(6000);
    const low = lowContrastText(await readRenderedText(ext));
    if (low.length) bad[name] = low;
    const dup = await duplicateTileNames(ext);
    if (dup.length) doubled[name] = dup;
    await ext.close();
  }
  const open = page.locator('button', { hasText: '会場モード' }).first();
  await expect(open).toBeVisible({ timeout: 30_000 });
  await open.click();
  await expect.poll(() => page.locator('.nlsb-vgrid-unit').count(), { timeout: 30_000 }).toBeGreaterThan(0);
  const low = lowContrastText(await readRenderedText(page, '.nlsb-root'));
  if (low.length) bad['watch-page'] = low;
  const dup = await duplicateTileNames(page);
  if (dup.length) doubled['watch-page'] = dup;
  expect(doubled, JSON.stringify(doubled, null, 1)).toEqual({});
  expect(bad, JSON.stringify(bad, null, 1)).toEqual({});
});
