/**
 * PICK UP の文字の大きさ(2026-12-19 りんく「好きなだけ大きく・最大は画面いっぱい・目が悪い人でも」)を実ブラウザで確かめる。
 * (1)「A＋」で文字が大きくなる (2)「最大」で窓いっぱいになり、はみ出さない (3)開き直しても同じ大きさ (4)「戻す」「A−」で元へ。
 */
import { test, expect } from './fixtures.js';

const KEY = 'nls_venue_pickup_scale_v1';

async function openVenue(context, page, size = { width: 1280, height: 800 }) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const extensionId = new URL(sw.url()).hostname;
  const p = page || (await context.newPage());
  await p.setViewportSize(size);
  await p.goto(`chrome-extension://${extensionId}/venue.html?lv=lv348888888`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await p.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  await p.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = 'size-test';
    el.querySelector('.nlsb-pickup__body').textContent = '目が悪くても読めるように大きくしたいコメントです。長めの文でも折り返して全部見えること';
    window.dispatchEvent(new Event('resize'));
  });
  await p.waitForTimeout(400);
  return p;
}

const measure = (page) => page.evaluate(() => {
  const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
  const body = el.querySelector('.nlsb-pickup__body');
  const r = el.getBoundingClientRect();
  return {
    font: parseFloat(getComputedStyle(body).fontSize),
    x: r.left, y: r.top, w: r.width, h: r.height,
    overflowX: el.scrollWidth - el.clientWidth,
    bodyCut: body.scrollWidth - body.clientWidth,
    vw: window.innerWidth, vh: window.innerHeight
  };
});

test('PICK UP: A＋で大きく、最大で窓いっぱい(はみ出さない)、開き直しても同じ、戻す/A−で元へ', async ({ context }) => {
  const page = await openVenue(context);
  const base = await measure(page);
  console.log('[pickup-size] base', JSON.stringify(base));
  expect(base.font).toBe(18);
  await expect(page.locator('.nlsb-pickup__size button')).toHaveCount(3);

  await page.getByRole('button', { name: 'A＋' }).click();
  await page.getByRole('button', { name: 'A＋' }).click();
  const bigger = await measure(page);
  console.log('[pickup-size] bigger', JSON.stringify(bigger));
  expect(bigger.font).toBeGreaterThan(27); // 18 × 1.25 × 1.25 ≈ 28
  expect(bigger.w).toBeGreaterThan(base.w);

  await page.getByRole('button', { name: '最大', exact: true }).click();
  const max = await measure(page);
  console.log('[pickup-size] max', JSON.stringify(max));
  expect(max.font).toBeGreaterThan(bigger.font * 1.5);
  expect(max.w).toBeGreaterThan(max.vw * 0.9);
  expect(max.h + 20).toBeGreaterThan(max.vh * 0.6);
  // 窓の中に丸ごと収まる(尻尾まで)・横にあふれない・本文は折り返して切れない
  expect(max.x).toBeGreaterThanOrEqual(0);
  expect(max.y).toBeGreaterThanOrEqual(0);
  expect(Math.round(max.x + max.w)).toBeLessThanOrEqual(max.vw);
  expect(Math.round(max.y + max.h + 20)).toBeLessThanOrEqual(max.vh);
  expect(max.overflowX).toBeLessThanOrEqual(1);
  expect(max.bodyCut).toBeLessThanOrEqual(1);
  await page.screenshot({ path: '.artifacts/pickup-size-max.png' });

  // 窓を小さくしても、はみ出さないところまで縮む
  await page.setViewportSize({ width: 800, height: 600 });
  await page.waitForTimeout(500);
  const small = await measure(page);
  console.log('[pickup-size] small window', JSON.stringify(small));
  expect(Math.round(small.y + small.h + 20)).toBeLessThanOrEqual(600);
  expect(Math.round(small.x + small.w)).toBeLessThanOrEqual(800);
  expect(small.overflowX).toBeLessThanOrEqual(1);

  // 開き直しても最大のまま(覚えている)
  const saved = await page.evaluate((k) => chrome.storage.local.get(k), KEY);
  expect(saved[KEY]).toBeGreaterThan(2);
  await openVenue(context, page);
  await expect.poll(async () => (await measure(page)).font).toBeGreaterThan(bigger.font * 1.5);

  // 戻す → いつもの 18px
  await page.getByRole('button', { name: '戻す' }).click();
  await expect.poll(async () => (await measure(page)).font).toBe(18);
  await expect(page.getByRole('button', { name: 'A−' })).toBeDisabled();

  // A＋ を1回 → A− を1回で元へ
  await page.getByRole('button', { name: 'A＋' }).click();
  expect((await measure(page)).font).toBeGreaterThan(22);
  await page.getByRole('button', { name: 'A−' }).click();
  expect((await measure(page)).font).toBe(18);
  // 大きさのボタンを押してもドラッグや発言パネルにならない(位置は自動のまま)
  expect(await page.evaluate(() => document.querySelector('.nlsb-pickup').hasAttribute('data-moved'))).toBe(false);
});
