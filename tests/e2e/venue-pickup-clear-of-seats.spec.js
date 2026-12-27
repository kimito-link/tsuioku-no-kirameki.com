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

for (const [width, height] of [[1280, 783], [700, 783]]) {
  test(`最大化中も、PICK UP は応援者トップと窓のボタンを隠さず、コメントは操作の案内に重ならない(${width}x${height})`, async ({ context }) => {
    test.setTimeout(120_000);
    // フォロワーの多い人の札は、名前を引いたあとに遅れて付く
    await context.route('https://nvapi.nicovideo.jp/v1/users/*', (route) => {
      const uid = Number(route.request().url().split('/').pop());
      return route.fulfill({ json: { meta: { status: 200 }, data: { user: { id: uid, nickname: `ユーザー${uid}`, icons: { small: '', large: '' }, followerCount: 25_000 } } } });
    });
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const rows = Array.from({ length: 400 }, (_, i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + i), nickname: `ユーザー${i}`, capturedAt: Date.now() - (400 - i) * 1000 }));
    const save = () => sw.evaluate((items) => chrome.storage.local.set(items), { nls_voice_reading_enabled_v1: false, [`nls_comments_${LV}`]: rows, [`nls_ctail_${LV}`]: rows.slice(-60) });
    await save();
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    await expect(page.locator('.nlsb-topbar-cell').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('.nlsb-venue-maximize').evaluate((b) => b.click());
    await expect(page.locator('.nlsb-seats-hint')).toBeVisible();

    // 席が下に隠れている人たちが書き続ける。読み上げは切ってあるので、PICK UP はコメントに合わせて替わり、長い文では折り返して高くなる
    // コマごとに測る。書いてから描くまでの途中に当たることがあるので、2コマ続けて重なったものだけを数える
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.pickupDrawn = { frames: 0, bad: [], heights: [] };
      let last = 0;
      const after = new MessageChannel();
      after.port1.onmessage = () => {
        const p = document.querySelector('.nlsb-pickup').getBoundingClientRect();
        const b = document.querySelector('.nlsb-seating').getBoundingClientRect();
        if (p.height > 0) {
          w.pickupDrawn.frames += 1;
          const px = Math.round(Math.min(p.bottom + 20, b.bottom) - Math.max(p.top, b.top));
          if (px > 0 && last > 0) w.pickupDrawn.bad.push({ px, pickH: Math.round(p.height) });
          last = px;
          if (!w.pickupDrawn.heights.includes(Math.round(p.height))) w.pickupDrawn.heights.push(Math.round(p.height));
        }
        requestAnimationFrame(() => after.port2.postMessage(0));
      };
      requestAnimationFrame(() => after.port2.postMessage(0));
    });
    let bubbles = 0;
    let onHint = 0;
    for (let i = 0; i < 24; i += 1) {
      const n = 400 + i;
      rows.push({ id: `c${n}`, commentNo: String(n + 1), text: `下のほうの席から書いています ${i}${i % 2 ? '。長い文になると折り返して、吹き出しの高さが変わります。それでも席や順位には重なりません' : ''}`, liveId: LV, userId: String(100000 + 180 + i * 7), nickname: `ユーザー${180 + i * 7}`, capturedAt: Date.now() });
      await save();
      await page.waitForTimeout(500);
      const r = await page.evaluate(() => {
        // 吹き出し・見えている数字のどちらとも重ならない
        const h = document.querySelector('.nlsb-seats-hint').getBoundingClientRect();
        const all = Array.from(document.querySelectorAll('.nlsb-bubble:not(.nlsb-is-leaving)'), (b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
        const strip = document.querySelector('.nlsb-stat-strip').getBoundingClientRect();
        return { all: all.length, hit: [...all, strip].filter((b) => b.left < h.right - 1 && b.right > h.left + 1 && b.top < h.bottom - 1 && b.bottom > h.top + 1).length };
      });
      bubbles += r.all;
      onHint += r.hit;
    }
    console.log('[maximized]', width, JSON.stringify({ bubbles, onHint, ...await overlap(page) }));
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/maximized-${width}.png` });
    }
    await expect(page.locator('.nlsb-pickup')).toBeVisible();
    // 最後に出た人の人数があとから届く。次の発言が無くても札が付く
    await expect(page.locator('.nlsb-pickup .nlsb-speech-count')).toBeVisible({ timeout: 60_000 });
    const drawn = await page.evaluate(() => /** @type {any} */ (window).pickupDrawn);
    console.log('[maximized] drawn', width, JSON.stringify(drawn));
    expect(drawn.frames).toBeGreaterThan(100);
    expect(drawn.heights.length).toBeGreaterThan(1);
    expect(drawn.bad).toEqual([]);
    await expect.poll(async () => (await overlap(page)).px, { timeout: 5_000 }).toBeLessThanOrEqual(0);
    expect((await overlap(page)).pickTop).toBeGreaterThanOrEqual(0);
    expect(bubbles).toBeGreaterThan(0);
    expect(onHint).toBe(0);

    // 元に戻しても、吹き出しと会場は重ならない
    await page.locator('.nlsb-venue-maximize').evaluate((b) => b.click());
    await expect.poll(async () => (await overlap(page)).px, { timeout: 5_000 }).toBeLessThanOrEqual(0);
  });
}

test('PICK UP を会場の「動かす」の上に置いても、会場をつかんで動かせる', async ({ context }) => {
  test.setTimeout(120_000);
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await page.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.querySelector('.nlsb-pickup__body').textContent = 'セブンでコーヒー買いなよ';
    window.dispatchEvent(new Event('resize'));
  });
  const box = (/** @type {string} */ sel) => page.locator(sel).first().boundingBox();
  const drag = async (/** @type {{x:number,y:number}} */ from, /** @type {{x:number,y:number}} */ to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  };
  /** 「動かす」の真ん中を押したときに届く相手。 */
  const atGrip = () => page.evaluate(() => {
    const r = document.querySelector('.nlsb-move-grip').getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.className;
  });
  const middle = (/** @type {any} */ r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

  // PICK UP の左の余白をつかみ、「動かす」の真上に落とす
  const p = await box('.nlsb-pickup');
  const grip = middle(await box('.nlsb-move-grip'));
  await drag({ x: p.x + 20, y: p.y + p.height / 2 }, { x: grip.x - 20, y: grip.y });
  await expect.poll(atGrip).toBe('nlsb-move-grip');

  // 会場をつかんで動かすと、会場が動く
  const before = await box('.nlsb-seating');
  await drag(grip, { x: grip.x + 60, y: grip.y + 40 });
  await expect.poll(async () => Math.round((await box('.nlsb-seating')).x - before.x)).not.toBe(0);

  // 会場のほうを PICK UP の下へ運んでも、離せば「動かす」が出ている
  const up = middle(await box('.nlsb-pickup'));
  await drag(middle(await box('.nlsb-move-grip')), up);
  await expect.poll(atGrip).toBe('nlsb-move-grip');
});
