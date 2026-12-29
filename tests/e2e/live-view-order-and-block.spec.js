/**
 * 応援ライブビュー(WEB)で、(1)重なった取得が逆の順で届いても古い表示へ戻らないこと、
 * (2)載っている人が1人だけの欄でも、その人を隠したら顔と名前がその場で消えることを確かめる。
 */
import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const LV = 'lv900000000001';
const ONLY = '見えなくなる人';
const NEWER = 'あとから来た人';

/** @param {string} lv @param {string} [name] */
function snapshot(lv, name = ONLY) {
  const at = Date.now();
  const person = { userId: '123', name, avatarUrl: '' };
  return {
    generatedAt: at,
    lives: [{ liveId: lv, lv, title: `配信${lv}`, commentCount: 12 }],
    commentTimelineMirror: { liveId: lv, capturedAt: at, rows: [{ ...person, no: '1', text: 'こんにちは', at }] },
    topSupporters: { liveId: lv, capturedAt: at, rows: [{ ...person, count: 5 }] },
    northStarMirror: { liveId: lv, capturedAt: at, lanes: { contributionRanking: [{ ...person, rank: 1, points: 500, contribution: 500 }], adRanking: [] } }
  };
}

/** @param {import('@playwright/test').Page} page @param {(route: import('@playwright/test').Route, n: number) => Promise<void>} answer */
async function openView(page, answer) {
  await page.setViewportSize({ width: 390, height: 844 });
  await servePhoneDemo(page);
  let n = 0;
  await page.context().route('**/api/status?v=*', (route) => answer(route, (n += 1)));
  await page.goto(`${origin}/live-view?v=abcdefabcdefabcdef`);
  return () => n;
}

test('先に始めた取得が遅れて届いても、新しい顔ぶれから古い顔ぶれへ戻らない', async ({ page }) => {
  /** @type {() => void} */
  let releaseOld = () => {};
  const held = new Promise((r) => { releaseOld = () => r(undefined); });
  const count = await openView(page, async (route, n) => {
    if (n > 3) return; // 次の取得で直ってしまうと、戻ったことを見逃す
    if (n === 2) await held;
    await route.fulfill({ json: { data: snapshot(LV, n === 3 ? NEWER : ONLY) } }).catch(() => {});
  });
  const strip = page.locator('#topSupportRankStrip');
  await expect(strip).toContainText(ONLY, { timeout: 15_000 });
  await expect.poll(count, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(strip).toContainText(NEWER, { timeout: 15_000 });
  const late = page.waitForResponse('**/api/status?v=*');
  releaseOld();
  await late;
  await page.waitForTimeout(1000);
  await expect(strip).toContainText(NEWER);
});

test('その欄の1人だけを隠すと、顔と名前がその場で消える(圏外でも)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'ios', Plugins: {} } });
  });
  let offline = false;
  await openView(page, async (route) => (offline ? route.abort() : route.fulfill({ json: { data: snapshot(LV) } })));
  const strip = page.locator('#topSupportRankStrip');
  const contribution = page.locator('#northStarLaneBody-contributionRanking');
  const ticker = page.locator('#commentTickerSegA');
  await expect(strip).toContainText(ONLY, { timeout: 15_000 });
  await expect(contribution).toContainText(ONLY);
  await expect(ticker).toContainText('こんにちは');
  offline = true;
  await page.evaluate(() => document.getElementById('lvWebBlockBtn')?.click());
  await page.locator('#lvWebBlockSheet button', { hasText: '隠す' }).first().evaluate((b) => /** @type {HTMLButtonElement} */ (b).click());
  for (const el of [strip, contribution, ticker]) await expect(el).not.toContainText(/見えなくなる人|こんにちは/);
});
