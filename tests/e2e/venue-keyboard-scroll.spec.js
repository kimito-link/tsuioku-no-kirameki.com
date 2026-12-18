/**
 * マウスなしで会場を動かす(2026-12-16 りんく・タッチパッドのノートPC)を実ブラウザで確かめる計器。
 *   - 2本指スクロール(wheel)で席が動く
 *   - 会場を押したあと矢印キー・End・Home で動き、ページ側(YouTube の矢印=早送り等)へキーが渡らない
 *   - 下へ進むと「先頭へ戻る」が出て、押すと先頭に戻る
 *   - 動かし方の案内が出て、一度動かすと消え、開き直しても出ない
 *   - 縦のスクロールバーが見えている(2026-12-16 りんく「スクロールもあったほうがいい」)
 * 正本: src/lib/venueDragScroll.js(venueKeyScrollDelta)・src/extension/venueKeyScroll.js
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const LV = 'lv888888888';

test('会場は2本指スクロール・矢印キー・先頭へ戻るで動かせる', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const now = Date.now();
  const comments = [];
  for (let i = 0; i < 400; i += 1) {
    comments.push({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + i), nickname: `ユーザー${i}`, capturedAt: now - (400 - i) * 1000 });
  }
  await sw.evaluate((items) => chrome.storage.local.set(items), { [`nls_comments_${LV}`]: comments });

  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const seats = page.locator('.nlsb-seats');
  const topBtn = page.locator('.nlsb-seats-top-btn');
  const scrollTop = () => seats.evaluate((el) => el.scrollTop);
  await expect.poll(() => seats.evaluate((el) => el.scrollHeight - el.clientHeight), { timeout: 30_000 }).toBeGreaterThan(400);
  // ページ側に届いたキーを数える(会場で使ったキーは届かないこと)
  await page.evaluate(() => {
    window.__pageKeys = [];
    document.addEventListener('keydown', (e) => window.__pageKeys.push(e.key));
  });

  // 縦のスクロールバーが場所を取っている(=見えている)。横は出さない
  expect(await seats.evaluate((el) => el.offsetWidth - el.clientWidth)).toBeGreaterThan(0);
  expect(await seats.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  const hint = page.locator('.nlsb-seats-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('↑↓キー');

  // 2本指スクロール
  const box = await seats.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(scrollTop).toBeGreaterThan(200);

  await expect(hint).toBeHidden();

  // A案: 既定は発言欄と「ほか」だけ。「▲ 上へ」は「ほか」を開いた操作の列に出る
  await expect(topBtn).toBeHidden();
  const foldBtn = page.locator('.nlsb-seating .nlsb-header-fold');
  await expect(foldBtn).toBeVisible();
  await foldBtn.click();
  await expect(topBtn).toBeVisible();

  // 先頭へ戻る（「▲ 上へ」は操作の列に残ったまま、席の先頭へ戻って焦点が移る）
  await topBtn.click();
  await expect.poll(scrollTop).toBe(0);
  await expect(topBtn).toBeVisible();
  await expect(seats).toBeFocused();

  // 矢印キー・End・Home
  await page.keyboard.press('ArrowDown');
  await expect.poll(scrollTop).toBeGreaterThan(40);
  const afterArrow = await scrollTop();
  await page.keyboard.press('ArrowUp');
  await expect.poll(scrollTop).toBeLessThan(afterArrow);
  await page.keyboard.press('End');
  await expect.poll(() => seats.evaluate((el) => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThan(2);
  await page.keyboard.press('Home');
  await expect.poll(scrollTop).toBe(0);
  expect(await page.evaluate(() => window.__pageKeys)).toEqual([]);

  // 会場が動かすキーでないもの(左右)はページ側に渡す
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => window.__pageKeys)).toEqual(['ArrowRight']);

  // 一度動かしたら、開き直しても案内は出ない
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect.poll(() => seats.evaluate((el) => el.scrollHeight - el.clientHeight), { timeout: 30_000 }).toBeGreaterThan(400);
  await page.waitForTimeout(500);
  await expect(hint).toBeHidden();
});
