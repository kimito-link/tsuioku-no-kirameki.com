/**
 * アイコンの無い人の顔が、横の欄と会場で同じ絵になることを【実ブラウザで】確かめる(正本 src/lib/smallFace.js)。
 * 2026-12-24: 横の欄は部品を重ねた絵、会場は軽い SVG で、同じ人が別のキャラに見えていた。
 */
import path from 'node:path';
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const SHOTS = process.env.SAME_FACE_SHOTS || '';
const LV = 'lv888888888';

/** 見えている顔を人ごとに 24px の画素で返す @param {import('@playwright/test').Page | import('@playwright/test').Frame} page @param {string} root */
const readFaces = (page, root) => page.evaluate((sel) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  /** @type {Record<string, { type: string, px: number[] }>} */
  const out = {};
  for (const cell of document.querySelectorAll(`${sel} .nl-story-userlane-cell`)) {
    const img = cell.querySelector('.nl-story-userlane-avatar');
    const uid = /a:[\w-]+/.exec(img?.title || cell.title || '')?.[0];
    if (!uid || !img.complete || !img.naturalWidth) continue;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 24, 24);
    ctx.drawImage(img, 0, 0, 24, 24);
    out[uid] = { type: img.src.slice(0, 15), px: [...ctx.getImageData(0, 0, 24, 24).data] };
  }
  return out;
}, root);

const gap = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

test('アイコンの無い人の顔は、横の欄と会場で同じ絵', async ({ context }) => {
  test.setTimeout(90_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const now = Date.now();
  const comments = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: `a:face-${i % 20}-abcdefgh`, nickname: '', capturedAt: now - (60 - i) * 1000 }));
  await sw.evaluate((items) => chrome.storage.local.set(items), { [`nls_comments_${LV}`]: comments, nls_last_watch_url: E2E_MOCK_WATCH_URL });
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 2400 });
  await panel.goto(`${sw.url().split('/').slice(0, 3).join('/')}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => panel.frames().some((f) => f.url().includes('popup.html')), { timeout: 30_000 }).toBe(true);
  const pop = panel.frames().find((f) => f.url().includes('popup.html'));
  await expect(pop.locator('#sceneStoryUserLaneStack .nl-story-userlane-cell').first()).toBeAttached({ timeout: 60_000 });
  await pop.locator('#sceneStoryUserLaneStack').scrollIntoViewIfNeeded();
  await expect.poll(async () => Object.values(await readFaces(pop, '#sceneStoryUserLaneStack')).filter((f) => f.type === 'data:image/png;').length, { timeout: 30_000 }).toBeGreaterThan(9);
  const inPanel = await readFaces(pop, '#sceneStoryUserLaneStack');
  if (SHOTS) await pop.locator('#sceneStoryUserLaneStack').screenshot({ path: path.join(SHOTS, 'panel.png') });

  const watch = await context.newPage();
  await watch.setViewportSize({ width: 1280, height: 800 });
  await watch.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(watch);
  await expect.poll(async () => Object.values(await readFaces(watch, '.nlsb-seats')).filter((f) => f.type === 'data:image/webp').length, { timeout: 30_000 }).toBeGreaterThan(9);
  await watch.locator('.nlsb-seats .nl-story-userlane-avatar').nth(12).scrollIntoViewIfNeeded();
  if (SHOTS) await watch.screenshot({ path: path.join(SHOTS, 'venue.png') });

  const inVenue = await readFaces(watch, '.nlsb-seats');
  const both = Object.keys(inVenue).filter((uid) => inPanel[uid]?.type === 'data:image/png;');
  expect(both.length).toBeGreaterThan(9);
  const different = both.filter((uid) => gap(inVenue[uid].px, inPanel[uid].px) > 12).map((uid) => `${uid} ${inVenue[uid].type} ${gap(inVenue[uid].px, inPanel[uid].px).toFixed(1)}`);
  expect(different).toEqual([]);
  // 別の人どうしは別の絵(比べ方が甘くて何でも同じに見えていないか)
  expect(gap(inVenue[both[0]].px, inPanel[both[1]].px)).toBeGreaterThan(12);
});
