/**
 * 会場のギフトの演出は、何回投げられても毎回画面を飛ぶ。
 * 2026-12-22 会社PC の実配信: 11回目から計器の数だけ増えて画面に出なくなった(片づけが2回走り、同じ箱を2度しまっていた)。
 * 正本: src/extension/venueBar.js の launchGiftThrow
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const KEY = 'nls_gift_events_lv888888888';
const THROWS = 13;

test('ギフトを13回投げても、毎回演出が画面を飛ぶ', async ({ context }) => {
  test.setTimeout(180_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  // 試験の既定は「動きを減らす」。その設定では演出を飛ばさない
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  // 会場を開いたときの読み込みが済むのを待つ(その前からあるギフトは飛ばさない)
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const flown = [];
    window.__flown = flown;
    document.addEventListener('animationstart', (e) => {
      if (e.target instanceof Element && e.target.classList.contains('nlsb-gift-proj')) flown.push(e.target.textContent);
    }, true);
  });
  for (let i = 1; i <= THROWS; i += 1) {
    await sw.evaluate(async ([key, n]) => {
      const cur = (await chrome.storage.local.get(key))[key] || [];
      await chrome.storage.local.set({
        [key]: [...cur, { userId: String(5000 + n), nickname: `送り主${n}`, itemId: '', itemName: `ギフト${n}`, point: 100, message: '', contributionRank: null, capturedAt: Date.now(), messageId: `throw-${n}` }]
      });
    }, [KEY, i]);
    await expect.poll(() => page.evaluate(() => window.__flown.length), { message: `${i}回目の演出が画面を飛ぶ`, timeout: 15_000 }).toBe(i);
    // 着地と保険タイマー(約0.4秒あと)の両方が済んでから次を投げる
    await expect(page.locator('.nlsb-gift-proj.is-flying')).toHaveCount(0);
    await page.waitForTimeout(600);
  }
});
