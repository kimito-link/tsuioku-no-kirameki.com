/**
 * 応援ライブビュー(WEB)で、届いた投げ一覧が画面に出ることを確かめる(Issue #1311)。
 * 以前は中身を描いても、欄が畳まれたままだった。
 */
import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const LV = 'lv900000000001';

/** @param {boolean} withGift */
function snapshot(withGift) {
  const at = Date.now();
  return {
    generatedAt: at,
    lives: [{ liveId: LV, lv: LV, title: '合成デモ', commentCount: 12 }],
    giftHistoryMirror: withGift
      ? {
          liveId: LV, capturedAt: at, unitSuffix: 'pt', pointsSumAll: 800, pointsSumDisplayed: 800, ledgerTotalCount: 1, payloadSource: 'koken-api',
          rooms: [{ userKey: 'gift:1', nickname: '試験の人', count: 800, avatarUrl: '' }],
          ledgerRows: [{ timeLabel: '12:00', itemName: '花束', points: 800, userId: '1', senderLabel: '試験の人', source: 'koken-api' }]
        }
      : null
  };
}

/** @param {import('@playwright/test').Page} page @param {boolean} withGift */
async function openDemo(page, withGift) {
  await page.setViewportSize({ width: 390, height: 844 });
  await servePhoneDemo(page);
  await page.context().route('**/app/demo/snapshot.json', (route) => route.fulfill({ json: snapshot(withGift) }));
  await page.goto(`${origin}/live-view?v=demo`);
}

test('投げ一覧が届くと、贈った人と個別の投げが画面に出て、消えずに残る', async ({ page }) => {
  await openDemo(page, true);
  const lane = page.locator('.nl-north-star-lane[data-lane="giftHistory"]');
  await expect(lane).toBeVisible({ timeout: 15_000 });
  await expect(lane.locator('#northStarLaneBody-giftHistory')).toContainText('800');
  await expect(lane.locator('#northStarLaneThrows-giftHistory')).toBeVisible();
  await expect(lane.locator('#northStarLaneThrows-giftHistory')).toContainText('花束');
  // 画面の描き直し(popup 側)で畳み直されないこと。
  const hides = await page.evaluate(() => new Promise((resolve) => {
    let count = 0;
    const el = document.querySelector('.nl-north-star-lane[data-lane="giftHistory"]');
    const observer = new MutationObserver(() => { if (el.hidden) count += 1; });
    observer.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    setTimeout(() => { observer.disconnect(); resolve(count); }, 6000);
  }));
  expect(hides).toBe(0);
});

test('投げ一覧が無い配信では欄を出さない', async ({ page }) => {
  await openDemo(page, false);
  await expect(page.locator('#liveStatCards')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.nl-north-star-lane[data-lane="giftHistory"]')).toBeHidden();
});
