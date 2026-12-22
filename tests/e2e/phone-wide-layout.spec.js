/**
 * 広い画面(iPad・Android のタブレット・折りたたみ)で WEB版が崩れないかの計器。アプリも同じページを開く。
 *   正本 = app/live-view-wide.js・app/phone.html の (width >= 740px)。会場と数字を並べるのは SIDE_BY_SIDE_MEDIA。
 */
import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const WIDE = [
  ['iPad mini 縦', 744, 1133],
  ['iPad mini 横', 1133, 744],
  ['iPad 11 縦', 834, 1194],
  ['iPad 11 横', 1194, 834],
  ['iPad 13 縦', 1032, 1376],
  ['iPad 13 横', 1376, 1032],
  ['Android タブレット 縦', 800, 1280],
  ['Android タブレット 横', 1280, 800]
];
const NARROW = [
  ['iPhone', 393, 852],
  ['iPad 画面分割', 507, 1194],
  ['折りたたみ 開いた縦', 673, 841]
];

const box = (page, sel) => page.locator(sel).boundingBox();
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [name, width, height] of [...WIDE, ...NARROW]) {
  const wide = width >= 740;
  test(`${name} ${width}x${height}: ${wide ? '2列' : '1列'}で横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await servePhoneDemo(page);

    await page.goto(`${origin}/app/phone.html`);
    const link = await box(page, '#linkCard');
    const noPc = await box(page, '#noPcCard');
    if (wide) expect(link.x).toBeGreaterThanOrEqual(noPc.x + noPc.width);
    else expect(link.y).toBeGreaterThanOrEqual(noPc.y + noPc.height);
    expect(await noSideScroll(page)).toBe(true);
    expect((await box(page, '#pcCard')).y).toBeGreaterThanOrEqual(noPc.y + noPc.height);

    await page.goto(`${origin}/live-view?v=demo`);
    await expect(page.locator('#lvWebVenueBtn')).toBeVisible();
    await expect(page.locator('#lvWebWideStyle')).toHaveCount(1);
    const cards = await box(page, '#liveStatCards');
    const compose = await box(page, '#nlPopupPrimary > .nl-comment-compose--primary');
    const stats = await box(page, '#nlPopupPrimary > .nl-stats');
    if (wide) {
      expect(compose.x).toBeGreaterThanOrEqual(cards.x + cards.width);
      expect(stats.x).toBe(compose.x);
      expect(Math.abs(compose.y - cards.y)).toBeLessThan(2);
    } else {
      expect(compose.y).toBeGreaterThanOrEqual(cards.y + cards.height);
    }
    expect(stats.y).toBeGreaterThanOrEqual(compose.y + compose.height);
    expect(await noSideScroll(page)).toBe(true);

    // 会場: 顔と名前が、見出しと操作の帯の間に収まる(席があふれる人数は app-venue-direct.spec.js)。
    await page.locator('#lvWebVenueBtn').click();
    await expect(page.locator('#lvWebVenue .v-seat').first()).toBeVisible();
    const seats = await page.evaluate(() => {
      const wrap = document.querySelector('#lvWebVenue .v-seats');
      const seat = wrap.querySelector('.v-seat');
      const rects = [...wrap.querySelectorAll('.v-seat')].map((el) => el.getBoundingClientRect());
      return {
        face: seat.querySelector('img').offsetWidth,
        barTop: document.querySelector('#lvWebVenue .v-bar').getBoundingClientRect().top,
        headBottom: document.querySelector('#lvWebVenue .v-head').getBoundingClientRect().bottom,
        top: Math.min(...rects.map((r) => r.top)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
        right: Math.max(...rects.map((r) => r.right))
      };
    });
    const venue = await box(page, '#lvWebVenue');
    if (wide) {
      expect(seats.face).toBe(72);
    } else {
      expect(seats.face).toBe(52);
    }
    expect(seats.top).toBeGreaterThanOrEqual(seats.headBottom);
    expect(seats.bottom).toBeLessThanOrEqual(seats.barTop);
    expect(seats.right).toBeLessThanOrEqual(venue.x + venue.width);

    // 会場と数字: 幅600px以上なら並び、会場に出ている応援者トップと席は数字の側に出さない。狭ければ会場だけ。
    const numbers = await box(page, 'body');
    const topSupporters = page.locator('#topSupportRankStrip');
    if (width >= 600) {
      if (width >= 900 && width > height) {
        expect(numbers.x).toBe(venue.width);
        expect(numbers.width).toBeGreaterThanOrEqual(340);
        expect(venue.height).toBe(height);
      } else {
        expect(Math.abs(numbers.y - venue.height)).toBeLessThan(1);
        expect(venue.width).toBe(width);
      }
      const card = await box(page, '#liveStatCards');
      expect(card.x).toBeGreaterThanOrEqual(numbers.x);
      expect(card.x + card.width).toBeLessThanOrEqual(width);
      await expect(topSupporters).toBeHidden();
      await expect(page.locator('#lvWebVenue .nlsb-atm')).toBeHidden();
    } else {
      expect(venue.width).toBe(width);
      expect(venue.height).toBe(height);
    }

    await page.locator('#lvWebVenue .v-close').click();
    await expect(page.locator('html')).not.toHaveClass(/nl-lv-side-by-side|nl-venue-split/);
    expect((await box(page, 'body')).width).toBe(width);
  });
}

test('横にしたスマホ 844x390: 並べず、会場だけを出す', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await servePhoneDemo(page);
  await page.goto(`${origin}/live-view?v=demo`);
  await page.locator('#lvWebVenueBtn').click();
  expect(await box(page, '#lvWebVenue')).toEqual({ x: 0, y: 0, width: 844, height: 390 });
});

test('並べている間に書き始めて窓が低くなっても、書く欄が会場に隠れない', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await servePhoneDemo(page);
  await page.goto(`${origin}/live-view?v=demo`);
  await page.locator('#lvWebVenueBtn').click();
  const input = page.locator('#commentInput');
  await input.focus();
  await page.setViewportSize({ width: 1280, height: 420 });
  await expect(page.locator('html')).toHaveClass(/nl-lv-side-by-side/);
  await input.blur();
  await expect(page.locator('html')).not.toHaveClass(/nl-lv-side-by-side/);
});
