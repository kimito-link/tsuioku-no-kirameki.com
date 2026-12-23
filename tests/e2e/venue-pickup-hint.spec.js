/**
 * 狭い窓で、PICK UP の「ドラッグで移動」の案内が会場の人の顔に重ならないこと(2026-12-22 りんく)。
 * 自動の置き場所は会場の箱を避ける(venue-pickup-clear-of-seats.spec.js)。ここでは PICK UP をつかんで応援者トップの段に置き、
 * 案内をいつもの位置(吹き出しの上)に出すと重なる形にして確かめる。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { findVenueOverlaps } from '../../src/lib/venueFit.js';

const LV = 'lv888888888';
const POS_KEY = 'nls_venue_pickup_pos_v1';
const SIZES = [[480, 800], [580, 1100], [702, 783], [885, 783]];

function seed(now) {
  const comments = Array.from({ length: 60 }, (_, i) => ({
    id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV,
    userId: String(100000 + (i % 30)), nickname: `ユーザー${i % 30}`, capturedAt: now - (60 - i) * 1000
  }));
  return {
    [`nls_comments_${LV}`]: comments,
    [`nls_koken_api_contrib_${LV}`]: { liveId: LV, rows: [1, 2, 3].map((r) => ({ rank: r, name: `おうえんしゃ${r}`, contribution: 1000 * r })) }
  };
}

/** 読み上げの声を待つ間は枠が空なので、中身を入れて出す(venue-pickup-drag.spec.js と同じ) */
const fillPickup = (page) => page.evaluate(() => {
  const el = document.querySelector('.nlsb-pickup');
  el.removeAttribute('data-empty');
  el.querySelector('.nlsb-pickup__body').textContent = '案内の試験のコメント';
});

/** 映像を窓の幅いっぱい・上端 top に置き、PICK UP をそこへ合わせる */
const placeVideo = (page, top) => page.evaluate((y) => {
  const v = document.querySelector('#e2e-mock-video');
  Object.assign(v.style, { position: 'fixed', left: '0', top: `${y}px`, width: '100vw', height: '270px' });
  window.dispatchEvent(new Event('resize'));
}, top);

/** PICK UP をつかんで、上端が top に来るまで縦に動かす */
async function dragPickupTo(page, top) {
  const pickup = await page.locator('.nlsb-pickup').boundingBox();
  const badge = await page.locator('.nlsb-pickup__badge').boundingBox();
  const x = badge.x + badge.width / 2;
  const y = badge.y + badge.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + top - pickup.y, { steps: 10 });
  await page.mouse.up();
}

/** 触れて案内を出し、案内・吹き出し・見えている人の四角を読む */
async function hoverAndRead(page) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  await page.locator('.nlsb-pickup__badge').hover();
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; };
    const seen = (selector, areaSelector) => {
      const a = document.querySelector(areaSelector).getBoundingClientRect();
      return Array.from(document.querySelectorAll(`${areaSelector} ${selector}`)).map((el) => {
        const r = el.getBoundingClientRect();
        const x = Math.max(a.left, r.left);
        const y = Math.max(a.top, r.top);
        return { x, y, width: Math.min(a.right, r.right) - x, height: Math.min(a.bottom, r.bottom) - y };
      });
    };
    const hint = document.querySelector('.nlsb-pickup__hint');
    return {
      hint: rect(hint),
      shown: getComputedStyle(hint).opacity === '1',
      pickup: rect(document.querySelector('.nlsb-pickup')),
      top: seen('.nlsb-topbar-cell', '.nlsb-topbar-list'),
      official: seen('.nlsb-topbar-official', '.nlsb-topbar'),
      seats: seen('.nl-story-userlane-cell', '.nlsb-seats')
    };
  });
}

/** 四角 rect に重なる人の名前 */
const covered = (rect, b) => ['top', 'official', 'seats'].flatMap((k) => b[k].flatMap((r, i) => (
  findVenueOverlaps([{ name: 'hint', rect }, { name: `${k}${i + 1}`, rect: r }]).map((o) => o.b)
)));

test('狭い窓でも、PICK UP の「ドラッグで移動」の案内は顔に重ならない', async ({ context }) => {
  test.setTimeout(180_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate((items) => chrome.storage.local.set(items), seed(Date.now()));
  const page = await context.newPage();
  for (const [width, height] of SIZES) {
    const at = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await sw.evaluate((k) => chrome.storage.local.remove(k), POS_KEY); // 前の大きさで動かした位置を持ち越さない
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    await expect(page.locator('.nlsb-topbar-official')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
    await page.waitForTimeout(800); // 入場の動きが落ち着くまで
    await fillPickup(page);

    await placeVideo(page, 60);
    const usual = await hoverAndRead(page);
    console.log(`[pickup-hint] ${at} いつもの位置`, JSON.stringify({ hint: usual.hint, pickup: usual.pickup, shown: usual.shown }));
    expect(usual.shown, `${at} 空いているのに案内が出ない`).toBe(true);
    expect(covered(usual.hint, usual), `${at} いつもの位置`).toEqual([]);

    const row = await page.locator('.nlsb-topbar').boundingBox();
    await dragPickupTo(page, Math.round(row.y + row.height - 10));
    const low = await hoverAndRead(page);
    const above = { ...low.hint, y: low.pickup.y - 28 };
    console.log(`[pickup-hint] ${at} 応援者トップの段に動かした位置`, JSON.stringify({ hint: low.hint, pickup: low.pickup, shown: low.shown, above: covered(above, low) }));
    expect(covered(above, low), `${at} 上に出すと顔に重なる形になっていない`).not.toEqual([]);
    if (low.shown) expect(covered(low.hint, low), `${at} 応援者トップの段に動かした位置`).toEqual([]);
  }
});
