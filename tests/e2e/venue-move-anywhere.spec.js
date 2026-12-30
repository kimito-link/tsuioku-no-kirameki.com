/**
 * 会場をつかんで動かせると分かる・窓の外へ出したいときは別ウィンドウへ案内する・別ウィンドウは形を覚える
 * (2026-12-19 りんく「つかめるのに気づかない」「複数ウィンドウで、おなじウィンドウしかうごかせない」)。
 * 正本: src/extension/venueMoveDrag.js・src/lib/venueWindowGeometry.js
 */
import { test, testWithRealWindow, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { besidePageX, openInlineVenue, openSidePanel } from './venueProbe.js';

const LV = 'lv888888889';

test('会場の持ち手が見え、ふちの外へ押すとついてきて別ウィンドウを案内し、離すと窓の中へ戻る', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);

  const grip = page.locator('.nlsb-move-grip');
  await expect(grip).toBeVisible();
  await expect(grip).toHaveText('⋮⋮ 動かす');
  await page.screenshot({ path: test.info().outputPath('venue-grip.png') });

  await expect(page.locator('.nlsb-comeview-btn', { hasText: '別ウィンドウ' })).toHaveCount(1);
  const hint = page.locator('.nlsb-move-out-hint');
  await expect(hint).toBeHidden();

  // 窓の右上の外へ持っていこうとする
  const b = await grip.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 200, b.y - 100, { steps: 5 });
  await page.mouse.move(1279, 1, { steps: 10 });
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('↗ 別ウィンドウにして、ほかの画面へ動かす');
  await page.screenshot({ path: test.info().outputPath('venue-out-hint.png') });
  // つかんでいる間は窓のふちを越えてついてくる
  const seating = page.locator('.nlsb-seating');
  expect((await seating.boundingBox()).x).toBeGreaterThan(300);
  await page.mouse.up();
  const kept = await seating.boundingBox();
  expect(kept.x + kept.width).toBeLessThanOrEqual(1280);
  expect(kept.y).toBeGreaterThanOrEqual(0);
  // 窓の中で離したときは案内が残り、押すとその場で別ウィンドウの会場が開く
  const popup = context.waitForEvent('page', { timeout: 15_000 });
  await hint.click();
  expect((await popup).url()).toContain('/venue.html');
});

testWithRealWindow('会場を窓の外(ほかのモニター)まで引っぱると、離す前から別ウィンドウでついてきて、離した場所に残る', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  // 画面の左に小さめのブラウザ窓を置き、右の空いた所を「ほかのモニター」に見立てる。
  //   窓は仮想画面の中央(x=640)に掛からない幅にする。そこには仮想画面の本物のマウスが止まっていて、窓に掛かると
  //   ボタンを押していない動きが混ざり、Chrome がつかみ(pointer capture)を外すことがある(2026-12-22 に記録で確認)
  await sw.evaluate(async () => {
    const [w] = await chrome.windows.getAll({ windowTypes: ['normal'] });
    await chrome.windows.update(w.id, { left: 0, top: 0, width: 600, height: 900 });
    // 別ウィンドウは覚えた大きさ(試験の画面 1280 に収まる大きさ)で開く
    await chrome.storage.local.set({ nls_venue_window_geometry_v1: { width: 400, height: 400, left: 0, top: 0 } });
  });
  await expect.poll(() => page.evaluate(() => window.outerWidth), { timeout: 10_000 }).toBeLessThan(640);
  await openInlineVenue(page);
  const grip = page.locator('.nlsb-move-grip');
  // 開いた直後は中身が入って持ち手が動く(遅い PC では止まったと見えたあとにも動く)。人と同じで、つかみ損ねたら離して持ち手を探し直す。
  //   損ねた訳(押した点に何があったか・窓の幅)は落ちたときの文に出す
  await expect(async () => {
    const b = await grip.boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(b.x + 100, b.y + 50, { steps: 5 });
    const seen = await page.evaluate(([px, py]) => {
      const g = document.querySelector('.nlsb-move-grip').getBoundingClientRect();
      return {
        moved: document.querySelector('.nlsb-seating').style.translate,
        under: String(document.elementFromPoint(px, py)?.className),
        grip: [g.x, g.y, g.width, g.height].map(Math.round),
        view: [innerWidth, innerHeight]
      };
    }, [x, y]);
    if (!seen.moved) await page.mouse.up();
    expect(seen.moved, `会場をつかめて、いっしょに動く 押した点 ${Math.round(x)},${Math.round(y)} ${JSON.stringify(seen)}`).not.toBe('');
  }).toPass({ timeout: 15_000 });
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.mouse.move(800, 250, { steps: 10 }); // 窓の右の外。まだ離さない
  expect((await popupP).url()).toContain('/venue.html');
  const winOf = () => sw.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] }))[0]);
  // ポインタの下に持ち手が来る位置(左上から 120,90 ずらした所)についてくる。画面の座標は窓の枠の分だけページの座標とずれる
  await page.evaluate(() => {
    document.addEventListener('pointermove', (e) => { window.__at = { x: e.screenX, y: e.screenY }; }, true);
  });
  for (const [x, y] of [[900, 300], [1000, 420]]) {
    await page.mouse.move(x, y, { steps: 5 });
    const at = await page.evaluate(() => window.__at);
    await expect.poll(async () => { const w = await winOf(); return [w.left, w.top]; }, { timeout: 10_000 }).toEqual([at.x - 120, at.y - 90]);
  }
  await page.mouse.up();
  await expect(page.locator('.nlsb-root')).not.toHaveClass(/nlsb-is-open/);
  expect(await sw.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] })).length)).toBe(1);
  await expect(page.locator('.nlsb-seating')).toBeHidden();
});

testWithRealWindow('横の欄を開いたままでも、会場はその裏に隠れて止まらず、別ウィンドウになって横の欄の上へ動かせる', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_window_geometry_v1: { width: 400, height: 400, left: 0, top: 0 } }));
  await openSidePanel(context, page, sw);
  await openInlineVenue(page);
  const grip = page.locator('.nlsb-move-grip');
  const popupP = context.waitForEvent('page', { timeout: 20_000 });
  await expect(async () => {
    const b = await grip.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 30, b.y + 20, { steps: 5 });
    const moved = await page.locator('.nlsb-seating').evaluate((el) => el.style.translate);
    if (!moved) await page.mouse.up();
    expect(moved).not.toBe('');
  }).toPass({ timeout: 15_000 });
  await page.mouse.move(await besidePageX(page), 150, { steps: 10 });
  expect((await popupP).url()).toContain('/venue.html');
  await page.mouse.up();
  await expect(page.locator('.nlsb-root')).not.toHaveClass(/nlsb-is-open/);
});

testWithRealWindow('細い窓・最大化のままの他サービス(ABEMA)でも、「動かす」だけで窓の外へ移せる', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/^https:\/\/([^/]+\.)?abema\.tv\//, (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><meta charset="utf-8"><title>ABEMA</title><body><video style="width:100%;height:300px"></video></body>'
  }));
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto('https://abema.tv/now-on-air/abema-news');
  await sw.evaluate(async () => {
    const [w] = await chrome.windows.getAll({ windowTypes: ['normal'] });
    await chrome.windows.update(w.id, { left: 0, top: 0, width: 560, height: 900 });
    await chrome.storage.local.set({ nls_venue_window_geometry_v1: { width: 400, height: 400, left: 0, top: 0 } });
  });
  await openInlineVenue(page);
  await page.locator('.nlsb-venue-maximize').evaluate((b) => b.click());
  await expect(page.locator('.nlsb-root')).toHaveClass(/nlsb-is-maximized/);
  const grip = page.locator('.nlsb-move-grip');
  await expect(grip).toBeVisible();
  const popupP = context.waitForEvent('page', { timeout: 20_000 });
  await expect(async () => {
    const b = await grip.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 100, b.y + 60, { steps: 5 });
    const moved = await page.locator('.nlsb-seating').evaluate((el) => el.style.translate);
    if (!moved) await page.mouse.up();
    expect(moved).not.toBe('');
  }).toPass({ timeout: 15_000 });
  await expect(page.locator('.nlsb-root')).not.toHaveClass(/nlsb-is-maximized/);
  await page.mouse.move(850, 400, { steps: 10 });
  const popup = await popupP;
  expect(popup.url()).toMatch(/\/yt-venue\.html\?.*pf=abema/);
  await page.mouse.up();
  await expect(page.locator('.nlsb-root')).not.toHaveClass(/nlsb-is-open/);
  await expect(popup.locator('.nlsb-seating')).toBeVisible({ timeout: 30_000 });
});

test('「動かす」のダブルクリックで元の位置に戻り、最大化中は3人の絵が窓のボタンに重ならない', async ({ context }) => {
  test.setTimeout(120_000);
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 783 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const seating = page.locator('.nlsb-seating');
  const grip = page.locator('.nlsb-move-grip');
  // 開いた直後は中身が入って箱が伸び、持ち手が 84px 上へ動く。測った位置を押しても外れることがあるので、つかめるまでやり直す
  await expect(async () => {
    const b = await grip.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y - 150, { steps: 5 });
    await page.mouse.up();
    expect(await seating.evaluate((el) => el.style.translate)).not.toBe('');
  }).toPass({ timeout: 10_000 });
  await grip.dblclick();
  expect(await seating.evaluate((el) => el.style.translate)).toBe('');

  const faces = page.locator('.nlcl-stage');
  await expect(faces).toBeVisible();
  await page.locator('.nlsb-venue-maximize').click();
  await expect(faces).toBeHidden();
  await page.locator('.nlsb-venue-maximize').click();
  await expect(faces).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`ニコ生で会場を画面の上まで運ぶと、3人の顔は会場のボタンの上から退き、下へ戻すと画面の右上に戻る(幅${width})`, async ({ context }) => {
    test.setTimeout(120_000);
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    const [seating, grip, faces] = ['.nlsb-seating', '.nlsb-move-grip', '.nlcl-stage'].map((sel) => page.locator(sel));
    await expect(faces).toBeVisible();
    const home = await faces.boundingBox();
    // 開いた直後は箱が伸びて持ち手が動くので、狙った高さに来るまで運び直す
    const carryTo = (/** @type {number} */ top) => expect(async () => {
      const [box, b] = [await seating.boundingBox(), await grip.boundingBox()];
      await page.mouse.move(b.x + 10, b.y + 10);
      await page.mouse.down();
      await page.mouse.move(b.x + 10, b.y + 10 + top - box.y, { steps: 5 });
      await page.mouse.up();
      expect(Math.abs((await seating.boundingBox()).y - top)).toBeLessThan(3);
    }).toPass({ timeout: 15_000 });
    /** 顔と箱の重なりの高さ(離れていれば 0) */
    const overlap = async () => {
      const [f, b] = [await faces.boundingBox(), await seating.boundingBox()];
      return Math.max(0, Math.round(Math.min(f.y + f.height, b.y + b.height) - Math.max(f.y, b.y)));
    };
    await carryTo(10);
    await page.screenshot({ path: test.info().outputPath('faces-aside.png') });
    await expect.poll(overlap).toBe(0);
    await page.screenshot({ path: test.info().outputPath('faces-aside.png') });
    await carryTo(200);
    await expect.poll(async () => (await faces.boundingBox()).y).toBe(home.y);
    // 上まで運んだあと「動かす」のダブルクリックで元の位置に戻しても、顔は右上へ戻る
    await carryTo(10);
    await expect.poll(overlap).toBe(0);
    await grip.dblclick();
    await expect.poll(async () => (await faces.boundingBox()).y).toBe(home.y);
      // 箱の下に PICK UP が出ているときは、その後ろに隠れない。後から出ても、伸びても
    await page.evaluate(() => {
      const v = document.createElement('video');
      v.style.cssText = 'position: fixed; left: 0; top: 60px; width: max(70vw, 640px); height: 360px; background: #333;';
      document.body.append(v);
    });
    const pickup = page.locator('.nlsb-pickup');
    const say = (/** @type {string} */ text) => pickup.evaluate((el, t) => {
      el.removeAttribute('data-empty');
      el.querySelector('.nlsb-pickup__body').textContent = t;
      window.dispatchEvent(new Event('resize'));
    }, text);
    const clear = () => expect.poll(async () => {
      const [f, p, b] = [await faces.boundingBox(), await pickup.boundingBox(), await seating.boundingBox()];
      const apart = (/** @type {any} */ o) => f.x >= o.x + o.width || f.x + f.width <= o.x || f.y >= o.y + o.height || f.y + f.height <= o.y;
      return p.y >= b.y + b.height && apart(p) && apart(b) && f.y + f.height <= 900;
    }, { timeout: 15_000 }).toBe(true);
    await carryTo(10);
    await say('セブンでコーヒー買いなよ');
    await clear();
    await say('セブンでコーヒー買いなよ。'.repeat(12));
    await clear();
    await page.screenshot({ path: test.info().outputPath('faces-below-pickup.png') });
    await carryTo(200);
    await expect.poll(async () => (await faces.boundingBox()).y).toBe(home.y);
  });
}

test('覚えた位置が画面の外(外したモニター)でも、別ウィンドウは開く', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_window_geometry_v1: { width: 900, height: 600, left: 6000, top: 100 } }));
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-comeview-btn', { hasText: '別ウィンドウ' }).evaluate((b) => b.click());
  expect((await popupP).url()).toContain('/venue.html');
});

for (const pageName of ['venue.html', 'yt-venue.html']) {
  // venue.html=ニコ生 / yt-venue.html=YouTube・Twitch・Kick ほか全サービス共通の別ウィンドウ
  test(`別ウィンドウの会場は置いた形を覚える(${pageName})`, async ({ context }) => {
    test.setTimeout(60_000);
    let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    await sw.evaluate(() => chrome.storage.local.remove('nls_venue_window_geometry_v1'));
    const id = new URL(sw.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/${pageName}?lv=${LV}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.nlsb-seating')).toBeVisible({ timeout: 30_000 });
    // 別ウィンドウの持ち手は窓ごと動かす
    await expect(page.locator('.nlsb-move-grip')).toBeVisible();
    await expect.poll(
      () => sw.evaluate(() => chrome.storage.local.get('nls_venue_window_geometry_v1').then((b) => b.nls_venue_window_geometry_v1 || null)),
      { timeout: 15_000 }
    ).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
  });
}

// Playwright の既定は 1280×720 を全ページに掛けるため、実窓の大きさで測る(掛けると窓の下が黒く写る)
testWithRealWindow('別ウィンドウの会場は窓いっぱいに広がる(大きさを変えても)', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-comeview-btn', { hasText: '別ウィンドウ' }).evaluate((b) => b.click());
  const popup = await popupP;
  await expect(popup.locator('.nlsb-seating')).toBeVisible({ timeout: 30_000 });
  const fills = () => popup.evaluate(() => {
    const st = document.querySelector('.nlsb-stage').getBoundingClientRect();
    const seat = document.querySelector('.nlsb-seating').getBoundingClientRect();
    return { stage: Math.round(st.height), gapBelowSeats: Math.round(innerHeight - seat.bottom), ih: innerHeight };
  });
  let r = await fills();
  expect(r.stage).toBe(r.ih);
  expect(r.gapBelowSeats).toBeLessThan(30);
  await sw.evaluate(async () => {
    const [w] = await chrome.windows.getAll({ windowTypes: ['popup'] });
    await chrome.windows.update(w.id, { width: 1200, height: 1000 });
  });
  await expect.poll(async () => (await fills()).ih, { timeout: 10_000 }).toBeGreaterThan(900);
  r = await fills();
  expect(r.stage).toBe(r.ih);
  expect(r.gapBelowSeats).toBeLessThan(30);
  await popup.screenshot({ path: test.info().outputPath('venue-window-full.png') });
});

testWithRealWindow('別ウィンドウの持ち手でつかむと、窓ごと動く(ほかのモニターへも)', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-comeview-btn', { hasText: '別ウィンドウ' }).evaluate((b) => b.click());
  const popup = await popupP;
  const grip = popup.locator('.nlsb-move-grip');
  await expect(grip).toBeVisible({ timeout: 30_000 });
  const winOf = () => sw.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] }))[0]);
  const before = await winOf();
  const g = await grip.boundingBox();
  await popup.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await popup.mouse.down();
  await popup.mouse.move(g.x + g.width / 2 + 150, g.y + g.height / 2 + 60, { steps: 6 });
  await popup.mouse.up();
  await expect.poll(async () => (await winOf()).left - before.left, { timeout: 10_000 }).toBeGreaterThan(100);
  const after = await winOf();
  expect(after.top - before.top).toBeGreaterThan(30);
  // 会場は窓いっぱいのまま(箱は中で動かない)
  expect(await popup.locator('.nlsb-seating').evaluate((el) => el.style.translate || '')).toBe('');
});
