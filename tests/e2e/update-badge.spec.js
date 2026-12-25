// 更新の案内(2026-12-26 りんく「画面の右上のアイコンに赤いバッジ」)。
// ニコ生とそれ以外の両方の画面で、新しい版が届いたら右上に出て、「あとで」で消え、最新版では出ないことを見る。
import { test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const TITLE = '君斗りんくの追憶のきらめきのバージョンアップしてください';
const EXT_PAGES = ['popup.html', 'yt-sidepanel.html', 'comeview.html', 'yt-comeview.html', 'venue.html?lv=lv888888888', 'yt-venue.html?lv=lv909222920668'];

/** 裏方が新しい版を覚えたのと同じ状態にする(「あとで」の控えは消す) */
const setReady = (sw, version) => sw.evaluate(async (v) => {
  await chrome.storage.local.remove('nls_update_ready_dismissed_v1');
  await chrome.storage.local.set({ nls_update_ready_v1: { version: v || chrome.runtime.getManifest().version, note: '新しい版の一言' } });
}, version);

/** 箱の右上にあり、ほかの部品に隠れず、押すと案内が開いて Esc と「あとで」が効く */
async function checkBadge(page, sw, where) {
  const badge = page.locator('.nl-update-badge');
  const panel = page.locator('.nl-update-panel');
  await setReady(sw, '');
  await expect(badge, `${where}: 最新版では出ない`).toBeHidden();
  await setReady(sw, '99.0.0');
  await expect(badge, `${where}: 新しい版が届いたら出る`).toBeInViewport({ ratio: 1 });
  await badge.click({ trial: true }); // 開いた直後の「読み込み中」の幕が引くのを待つ
  const spot = await badge.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const box = el.closest('.nlsb-seating, body').getBoundingClientRect();
    return { right: box.right - r.right, top: r.top - box.top };
  });
  expect(spot.top, `${where}: 上にある`).toBeLessThan(120);
  expect(spot.right, `${where}: 右にある`).toBeLessThan(120);
  await badge.click();
  await expect(panel).toContainText(TITLE);
  await expect(panel, `${where}: 案内が窓に収まる`).toBeInViewport({ ratio: 1 });
  if (process.env.UPDATE_BADGE_SHOTS) await page.screenshot({ path: `${process.env.UPDATE_BADGE_SHOTS}/${where.replace(/[^\w.-]+/g, '_')}.png` });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(badge).toBeVisible();
  await badge.click();
  await panel.getByRole('button', { name: 'あとで' }).click();
  await expect(badge, `${where}: 「あとで」で消える`).toBeHidden();
  await expect(panel).toBeHidden();
}

const worker = async (context) => context.serviceWorkers()[0] || context.waitForEvent('serviceworker');

for (const path of EXT_PAGES) {
  test(`${path}: 更新の案内が右上に出る`, async ({ context }) => {
    const sw = await worker(context);
    const page = await context.newPage();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(new URL(path, sw.url()).href);
      await expect(page.locator('.nl-update-badge')).toBeAttached({ timeout: 20_000 });
      await checkBadge(page, sw, `${path} ${width}`);
    }
  });
}

for (const { name, url, prepare } of [
  { name: 'nico', url: E2E_MOCK_WATCH_URL, prepare: async () => {} },
  { name: 'youtube', url: `https://www.youtube.com/watch?v=${VID}`, prepare: routeDemoVideo }
]) {
  test(`${name}: 配信ページの中の会場でも右上に出る`, async ({ context }) => {
    await prepare(context);
    const sw = await worker(context);
    const page = await context.newPage();
    for (const width of [480, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await openInlineVenue(page);
      await checkBadge(page, sw, `venue-${name} ${width}`);
      await expect(page.locator('.nlsb-stage'), 'Esc で会場ごと閉じない').toBeVisible();
    }
    // 会場は自分では読み込み直せず、裏方に頼む。頼みが届けば拡張が読み込み直され、今の裏方が終わる
    await setReady(sw, '99.0.0');
    await page.locator('.nl-update-badge').click();
    const reloaded = sw.waitForEvent('close');
    await page.locator('.nl-update-panel').getByRole('button', { name: '更新する' }).click();
    await reloaded;
  });
}

test('OBS に映す画面には出さない', async ({ context }) => {
  const sw = await worker(context);
  await setReady(sw, '99.0.0');
  const page = await context.newPage();
  for (const path of ['comeview.html?lv=lv888888888&obs=1', 'venue.html?lv=lv888888888&obs=1']) {
    await page.goto(new URL(path, sw.url()).href);
    await page.waitForTimeout(1500);
    await expect(page.locator('.nl-update-badge')).toHaveCount(0);
  }
});
