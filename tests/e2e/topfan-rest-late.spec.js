/**
 * YouTube のトップファン 11位から下。順位が同じまま、顔と登録者数があとから届いても画面に出ること。
 * 前は順位・名前・XP の並びだけを見て描き直しを省き、開き直すまで顔も札も古いままだった(2026-12-28)。
 */
import { testOffline as test, expect } from './fixtures.js';
import { PERSON_PAGES, blankOutsidePages, chatItemsOf } from './personPages.js';
import { influenceKeysForPerson } from '../../src/lib/influentialViewer.js';

const YT = /** @type {(typeof PERSON_PAGES)[number]} */ (PERSON_PAGES.find((s) => s.service === 'youtube'));
const FACE = 'https://yt3.ggpht.com/late-face=s88';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('youtube: トップファン11位から下に、あとから届いた顔と登録者数が出る', async ({ context }) => {
  await blankOutsidePages(context);
  await context.route('https://yt3.ggpht.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const base = sw.url().replace(/\/[^/]*$/, '');
  const page = await context.newPage();
  await page.goto(`${base}/status.html`);
  await page.evaluate(([videoId, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items, claimActive: true } }), /** @type {const} */ ([YT.key, chatItemsOf(YT)]));

  const board = (/** @type {string} */ iconUrl) => ({
    [`yt_leaderboard_${YT.key}`]: {
      videoId: YT.key, capturedAt: Date.now(), period: '',
      rows: Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, name: `@fan${i + 1}`, xp: 2000 - i * 100, iconUrl: i === 10 ? iconUrl : '' })),
    },
  });
  await sw.evaluate((b) => chrome.storage.local.set(b), board(''));
  await page.goto(`${base}/yt-sidepanel.html`);

  const rest = page.locator('#yt-topfan-rest');
  await expect(rest).toBeVisible({ timeout: 30_000 });
  await rest.locator('summary').click();
  const eleventh = rest.locator('li').first();
  await expect(eleventh).toHaveText('11@fan111,000 XP');
  await expect(eleventh.locator('img')).toHaveAttribute('src', /^data:/);

  await sw.evaluate((b) => chrome.storage.local.set(b), board(FACE));
  await expect(eleventh.locator('img')).toHaveAttribute('src', FACE, { timeout: 30_000 });

  const keys = influenceKeysForPerson({ handle: '@fan11' });
  expect(keys.length).toBeGreaterThan(0);
  await sw.evaluate((ks) => chrome.storage.local.set({ nls_influence_v1: Object.fromEntries(ks.map((k) => [k, { count: 25_000, at: Date.now() }])) }), keys);
  await expect(eleventh).toContainText('2.5万', { timeout: 30_000 });
  await expect(rest, '開いたまま').toHaveAttribute('open', '');
  if (process.env.TOPFAN_SHOT) await rest.screenshot({ path: process.env.TOPFAN_SHOT });
});
