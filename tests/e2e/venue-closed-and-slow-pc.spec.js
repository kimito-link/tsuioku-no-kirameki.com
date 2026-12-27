/**
 * 会社PC の YouTube で測って分かった2つ(2026-12-27)。
 *   1. 閉じた会場の中で「読み込み中」の印が動き続け、ページのコマ数が 1/3 に落ちていた
 *   2. 保存の返事が遅い PC で、設定を待つあいだに会場モードを押したことが取り消され、開かなかった
 */
import { testOffline as test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';

const URL_WATCH = `https://www.youtube.com/watch?v=${VID}`;

/** 会場の中で動いている物の数。読み込み中の印は、出ているときの形にして数える */
const runningInVenue = (page) => page.evaluate(() => {
  const center = document.querySelector('.nlsb-loading-center');
  center.hidden = false;
  const n = document.querySelector('#nlsb-venue-root .nlsb-stage').getAnimations({ subtree: true })
    .filter((a) => a instanceof CSSAnimation && a.playState === 'running').length;
  return n;
});

test('閉じた会場の中では何も動かない。開くと動く', async ({ context }) => {
  await routeDemoVideo(context);
  const page = await context.newPage();
  await page.goto(URL_WATCH);
  await page.locator('#nlsb-venue-root .nlsb-loading-center').waitFor({ state: 'attached', timeout: 30_000 });
  expect(await runningInVenue(page), '閉じている間').toBe(0);
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-root.nlsb-is-open')).toBeAttached();
  expect(await runningInVenue(page), '開いている間').toBeGreaterThan(0);
  await page.locator('.nlsb-close-btn').click();
  await expect(page.locator('.nlsb-root.nlsb-is-open')).toHaveCount(0);
  expect(await runningInVenue(page), 'もう一度閉じたあと').toBe(0);
});

test('会場のボタンの設定がいつまでも読めなくても、押せば会場が開く', async ({ context }) => {
  await routeDemoVideo(context);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  // 拡張の世界ができた瞬間に、この設定の読み出しだけ返事をしないようにする
  let held = 0;
  cdp.on('Runtime.executionContextCreated', ({ context: world }) => {
    if (!world.origin.startsWith('chrome-extension://')) return;
    held += 1;
    void cdp.send('Runtime.evaluate', {
      contextId: world.id,
      expression: `{ const area = chrome.storage.local; const get = area.get.bind(area);
        area.get = (keys, ...rest) => (typeof keys === 'string' && keys.endsWith('nls_venue_button_visible_v1') ? new Promise(() => {}) : get(keys, ...rest)); }`,
    }).catch(() => {});
  });
  await cdp.send('Runtime.enable');
  await page.goto(URL_WATCH);
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  await expect(page.locator('.nlsb-root.nlsb-is-open')).toBeAttached({ timeout: 15_000 });
  expect(held).toBeGreaterThan(0);
});
