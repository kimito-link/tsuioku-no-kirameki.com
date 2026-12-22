/**
 * PICK UP の自動位置が、会場の箱(順位・席・発言欄)に重ならない(2026-12-22 会社PC のニコ生で席が 68px 隠れた)。
 * 映像の上端がページの下のほうにある形を作り、箱の大きさが変わったあとも離れているかを測る。
 */
import fs from 'node:fs';
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const LV = 'lv888888888';
const SHOTS = process.env.VENUE_PICKUP_SHOTS || '';

/** 吹き出し(尻尾込み)と会場の箱の、縦に重なっている量。 */
const overlap = (page) => page.evaluate(() => {
  const p = document.querySelector('.nlsb-pickup').getBoundingClientRect();
  const b = document.querySelector('.nlsb-seating').getBoundingClientRect();
  return { px: Math.round(Math.min(p.bottom + 20, b.bottom) - Math.max(p.top, b.top)), pickTop: Math.round(p.top), pickH: Math.round(p.height), boxTop: Math.round(b.top), boxBottom: Math.round(b.bottom) };
});

test('映像が会場の箱に隠れる位置でも、PICK UP は箱の上に出る', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate((items) => chrome.storage.local.set(items), {
    [`nls_comments_${LV}`]: Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 30)), nickname: `ユーザー${i % 30}`, capturedAt: Date.now() - (60 - i) * 1000 }))
  });
  const page = await context.newPage();
  await page.setViewportSize({ width: 885, height: 783 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const v = document.createElement('video');
    v.id = 'pickup-clear-video';
    v.style.cssText = 'position: fixed; left: 60px; top: 440px; width: 700px; height: 394px; background: #333;';
    document.body.append(v);
  });
  await openInlineVenue(page);
  await expect.poll(async () => (await overlap(page)).boxTop, { timeout: 30_000 }).toBeLessThan(420); // 席が並んで箱が伸びた
  await page.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.querySelector('.nlsb-pickup__body').textContent = 'セブンでコーヒー買いなよ';
    window.dispatchEvent(new Event('resize'));
  });
  await expect.poll(async () => (await overlap(page)).px, { timeout: 10_000 }).toBeLessThanOrEqual(0);
  const before = await overlap(page);
  console.log('[pickup-clear] before', JSON.stringify(before));
  expect(before.pickTop).toBeGreaterThanOrEqual(0);
  // 映像の上端(440px)は箱の中=直す前なら重なる形になっている
  expect(before.boxTop).toBeLessThan(440);
  expect(before.boxBottom).toBeGreaterThan(440);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/pickup-clear.png` });
  }

  // 席が増えて箱が上へ伸びても、置き直される
  await page.evaluate((px) => {
    document.querySelector('.nlsb-seating').style.setProperty('min-height', `${px}px`, 'important');
  }, before.boxBottom - before.boxTop + 40);
  await expect.poll(async () => (await overlap(page)).boxBottom - (await overlap(page)).boxTop).toBeGreaterThan(before.boxBottom - before.boxTop + 30);
  await expect.poll(async () => (await overlap(page)).px, { timeout: 5_000 }).toBeLessThanOrEqual(0);
  console.log('[pickup-clear] after', JSON.stringify(await overlap(page)));

  // 会場を持ち手で上へ動かすと、上に入らないので会場の下へ出る
  await page.evaluate(() => document.querySelector('.nlsb-seating').style.removeProperty('min-height'));
  const grip = await page.locator('.nlsb-move-grip').boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y - 150, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await overlap(page)).boxTop).toBeLessThan(150);
  await expect.poll(async () => (await overlap(page)).px, { timeout: 5_000 }).toBeLessThanOrEqual(0);
  const moved = await overlap(page);
  console.log('[pickup-clear] moved', JSON.stringify(moved));
  expect(moved.pickTop).toBeGreaterThanOrEqual(moved.boxBottom);
});
