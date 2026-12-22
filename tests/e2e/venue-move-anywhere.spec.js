/**
 * 会場をつかんで動かせると分かる・窓の外へ出したいときは別ウィンドウへ案内する・別ウィンドウは形を覚える
 * (2026-12-19 りんく「つかめるのに気づかない」「複数ウィンドウで、おなじウィンドウしかうごかせない」)。
 * 正本: src/extension/venueMoveDrag.js・src/lib/venueWindowGeometry.js
 */
import { test, testWithRealWindow, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const LV = 'lv888888889';

test('会場の持ち手が見え、ふちの外へ押すと別ウィンドウを案内する', async ({ context }) => {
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

  await expect(page.locator('.nlsb-comeview-btn', { hasText: '↗ 別ウィンドウ' })).toHaveCount(1);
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
  // 会場は窓の中に収まったまま
  const seating = await page.locator('.nlsb-seating').boundingBox();
  expect(seating.y).toBeGreaterThanOrEqual(0);
  await page.mouse.up();
  // 窓の中で離したときは案内が残り、押すとその場で別ウィンドウの会場が開く
  const popup = context.waitForEvent('page', { timeout: 15_000 });
  await hint.click();
  expect((await popup).url()).toContain('/venue.html');
});

testWithRealWindow('会場を窓の外(ほかのモニター)まで引っぱって離すと、その場所に別ウィンドウで出る', async ({ context }) => {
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
  const hint = page.locator('.nlsb-move-out-hint');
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
  await page.mouse.move(900, 250, { steps: 10 }); // 窓の右の外
  await expect(hint).toHaveText('↗ ここで離すと、この場所に別ウィンドウで出ます');
  await page.screenshot({ path: test.info().outputPath('venue-drop-hint.png') });
  const drop = await page.evaluate(() => {
    let p = { x: 0, y: 0 };
    document.addEventListener('pointerup', (e) => { p = { x: e.screenX, y: e.screenY }; window.__drop = p; }, { capture: true, once: true });
    return p;
  });
  void drop;
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.mouse.up();
  const popup = await popupP;
  expect(popup.url()).toContain('/venue.html');
  const at = await page.evaluate(() => window.__drop);
  expect(at.x).toBeGreaterThan(800);
  const win = await sw.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] }))[0]);
  // 離した点の下に持ち手が来る位置(左上から 120,90 ずらした所)
  expect(win.left).toBe(at.x - 120);
  expect(win.top).toBe(at.y - 90);
  await expect(page.locator('.nlsb-seating')).toBeHidden();
});

test('覚えた位置が画面の外(外したモニター)でも、別ウィンドウは開く', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_window_geometry_v1: { width: 900, height: 600, left: 6000, top: 100 } }));
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-comeview-btn', { hasText: '↗ 別ウィンドウ' }).evaluate((b) => b.click());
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
  await page.locator('.nlsb-comeview-btn', { hasText: '↗ 別ウィンドウ' }).evaluate((b) => b.click());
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
  await page.locator('.nlsb-comeview-btn', { hasText: '↗ 別ウィンドウ' }).evaluate((b) => b.click());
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
