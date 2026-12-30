/**
 * 会場と PICK UP のどちらを前に出すか(2026-12-28 りんく)を実ブラウザで確かめる。
 * (1)「後ろへ」で会場が上に来て、会場の下になった所は会場が押せる (2)会場の「PICK UP を前へ」で戻る (3)開き直しても同じ
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue, readVenueChromeProblems } from './venueProbe.js';

const LV = 'lv888888888';
const KEY = 'nls_venue_pickup_behind_v1';

test.beforeEach(async ({ context }) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => { if (window.speechSynthesis) window.speechSynthesis.speak = () => {}; });
});

const worker = async (context) => context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });

async function open(context, page, size) {
  await page.setViewportSize(size);
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect(page.locator('.nlsb-pickup')).toBeVisible({ timeout: 30_000 });
}

/** PICK UP と会場の箱が重なっている所の真ん中で、いちばん上にある物。重なっていなければ 'none' */
const onTop = (page) => page.evaluate(() => {
  const p = document.querySelector('.nlsb-pickup').getBoundingClientRect();
  const s = document.querySelector('.nlsb-seating').getBoundingClientRect();
  const [l, t, r, b] = [Math.max(p.left, s.left), Math.max(p.top, s.top), Math.min(p.right, s.right), Math.min(p.bottom, s.bottom)];
  if (r - l < 4 || b - t < 4) return 'none';
  const el = document.elementFromPoint((l + r) / 2, (t + b) / 2);
  return el?.closest('.nlsb-pickup') ? 'pickup' : el?.closest('.nlsb-seating') ? 'venue' : String(el?.className);
});

for (const [width, height] of [[1280, 800], [560, 800], [390, 844], [360, 740]]) {
  test(`PICK UP を会場の後ろへ回し、会場のボタンで前へ戻せる。開き直しても覚えている(${width}×${height})`, async ({ context }) => {
    const sw = await worker(context);
    const now = Date.now();
    const rows = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, no: 500 + i, commentNo: 500 + i, text: `会場の前と後ろを確かめる発言 ${i}`, userId: String(10000001 + i % 30), nickname: `ファン${i % 30}`, liveId: LV, capturedAt: now - (40 - i) * 500 }));
    // 会場の箱の上に重なる位置へ動かしておく
    await sw.evaluate(({ lv, rows }) => chrome.storage.local.set({ nls_voice_reading_enabled_v1: false, nls_venue_pickup_pos_v1: { cx: 0.5, top: 0.6 }, [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv: LV, rows });
    const page = await context.newPage();
    await open(context, page, { width, height });
    const banner = page.locator('.nlsb-pickup');
    const front = page.locator('.nlsb-window-buttons').getByRole('button', { name: 'PICK UP を前へ' });
    await expect.poll(() => onTop(page)).toBe('pickup');
    await expect(front).toBeHidden();
    await page.screenshot({ path: `.artifacts/pickup-layer-front-${width}.png` });

    await page.locator('.nlsb-pickup__body').hover(); // 狭い窓のボタンは触れている間だけ出る
    await banner.getByRole('button', { name: '後ろへ' }).click();
    await expect.poll(() => onTop(page)).toBe('venue');
    await expect(front).toBeVisible();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    expect(await readVenueChromeProblems(page)).toEqual([]);
    // 「閉じる」が箱のふちで切れない
    expect(await page.evaluate(() => document.querySelector('.nlsb-seating').getBoundingClientRect().right - document.querySelector('.nlsb-close-btn').getBoundingClientRect().right)).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `.artifacts/pickup-layer-behind-${width}.png` });

    // 会場を動かすと、切り抜きも会場に付いていく(離れた分だけ PICK UP が見える)
    const clip = () => banner.evaluate((el) => el.style.clipPath);
    const before = await clip();
    expect(before).toContain('evenodd');
    const grip = await page.locator('.nlsb-move-grip').boundingBox();
    await page.mouse.move(grip.x + 20, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(grip.x + 20, grip.y - 120, { steps: 8 });
    expect(await clip()).toBe('');
    await page.mouse.up();
    await expect.poll(clip).toContain('evenodd');
    expect(await clip()).not.toBe(before);

    await open(context, page, { width, height });
    await expect(front).toBeVisible();
    await expect.poll(() => onTop(page)).toBe('venue');

    await front.click();
    await expect.poll(() => onTop(page)).toBe('pickup');
    await expect(front).toBeHidden();
    await expect.poll(() => sw.evaluate((k) => chrome.storage.local.get(k).then((bag) => bag[k]), KEY)).toBe(false);
  });
}

test('後ろに回しても、会場の箱の外では観客の絵に隠れず読める', async ({ context }) => {
  const sw = await worker(context);
  const row = { id: 'c500', no: 500, commentNo: 500, text: '箱の外にいる発言', userId: '10000001', nickname: 'ファン', liveId: LV, capturedAt: Date.now() };
  await sw.evaluate(({ lv, rows, key }) => chrome.storage.local.set({ nls_voice_reading_enabled_v1: false, nls_venue_pickup_pos_v1: { cx: 0.5, top: 0.05 }, [key]: true, [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv: LV, rows: [row], key: KEY });
  const page = await context.newPage();
  await open(context, page, { width: 1280, height: 800 });
  await expect(page.locator('.nlsb-window-buttons').getByRole('button', { name: 'PICK UP を前へ' })).toBeVisible();
  expect(await onTop(page)).toBe('none');
  // 観客の絵を画面いっぱいに広げ、押せるようにして、どちらが上かを見る
  await page.addStyleTag({ content: '.nlsb-crowd-canvas { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; display: block !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; }' });
  const top = () => page.evaluate(() => {
    const r = document.querySelector('.nlsb-pickup__body').getBoundingClientRect();
    const el = document.elementFromPoint(r.left + 10, r.top + r.height / 2);
    return el?.closest('.nlsb-pickup') ? 'pickup' : String(el?.className);
  });
  await expect.poll(top).toBe('pickup');

  // 会場を動かして離したあとも同じ
  const grip = await page.locator('.nlsb-move-grip').boundingBox();
  await page.mouse.move(grip.x + 20, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x + 20, grip.y - 30, { steps: 5 });
  await page.mouse.up();
  await expect.poll(top).toBe('pickup');
});
