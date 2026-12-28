/**
 * 横の欄の「影響力」の段(2026-12-25 りんく決定・全サービス)。コメントした人を、フォロワー・登録者の多い順に並べる。
 * 並べ方はマーケレポートと同じ src/lib/influenceRanking.js。人数の無い人・匿名は入れない。人数があとから届いても並び直る。
 * 本物のサイトには繋がない(person-links.spec.js と同じ記録の口)。
 */
import { testOffline as test, expect } from './fixtures.js';
import { NICO_PEOPLE, PERSON_PAGES, blankOutsidePages, chatItemsOf } from './personPages.js';
import { influenceKeysForPerson } from '../../src/lib/influentialViewer.js';

const LV = 'lv348877002';

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  return context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });
}

/**
 * 人数を書く(並んでいる順の逆で多くする=並べ替えが効くかを見る)。人数を書けた人の名前を、多い順で返す。
 * @param {import('@playwright/test').Worker} sw
 * @param {{ name: string, channelId: string, login?: string }[]} people
 */
async function writeCounts(sw, people) {
  const withKeys = people.map((p) => ({ name: p.name, keys: influenceKeysForPerson({ userId: p.channelId, channelId: p.channelId, login: p.login }) })).filter((p) => p.keys.length);
  /** @type {Record<string, { count: number, at: number }>} */
  const cache = {};
  const at = Date.now();
  withKeys.forEach((p, i) => { for (const k of p.keys) cache[k] = { count: 300 + 52_000 * i, at }; });
  await sw.evaluate((c) => chrome.storage.local.set({ nls_influence_v1: c }), cache);
  return withKeys.map((p) => p.name).reverse();
}

/** @param {import('@playwright/test').Page} page */
const laneNames = (page) => page.locator('#northStarLaneBody-influenceRanking .nl-top-support-rank__name').allTextContents();

/**
 * @param {import('@playwright/test').Page} page
 * @param {string[]} want
 * @param {string} service
 */
async function checkLane(page, want, service) {
  if (!want.length) {
    await page.waitForTimeout(3000);
    await expect(page.locator('#influenceRankingSection'), `[${service}] 人数の分かる人がいなければ段を出さない`).toBeHidden();
    return;
  }
  await expect(page.locator('#influenceRankingSection'), `[${service}] 影響力の段`).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await laneNames(page)).map((n) => n.trim()), { timeout: 15_000, message: `[${service}] 多い順` }).toEqual(want.map((n) => expect.stringContaining(n.replace(/^@/, ''))));
  const tags = await page.locator('#northStarLaneBody-influenceRanking .nl-top-support-rank__thumb-wrap').evaluateAll((els) => els.map((el) => el.textContent?.trim() || ''));
  expect(tags.every(Boolean), `[${service}] どの顔にも人数の札`).toBe(true);
}

for (const s of PERSON_PAGES) {
  test(`${s.service}: 横の欄の影響力の段が、フォロワー・登録者の多い順に並ぶ`, async ({ context }) => {
    await blankOutsidePages(context);
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const page = await context.newPage();
    await page.goto(`${base}/status.html`);
    const res = await page.evaluate(([videoId, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items, claimActive: true } }), /** @type {const} */ ([s.key, chatItemsOf(s)]));
    expect(res?.ok).toBe(true);
    const want = await writeCounts(sw, s.people);
    await page.goto(`${base}/yt-sidepanel.html`);
    await checkLane(page, want, s.service);
  });
}

test('niconico: 横の欄の影響力の段が、フォロワーの多い順に並び、あとから届いた人数で並び直る', async ({ context }) => {
  await blankOutsidePages(context);
  const sw = await extWorker(context);
  const base = sw.url().replace(/\/[^/]*$/, '');
  const now = Date.now();
  const rows = NICO_PEOPLE.map((p, i) => ({ id: `c${i}`, no: i + 1, commentNo: i + 1, text: `こんにちは${i}`, userId: p.userId, nickname: p.name, liveId: LV, capturedAt: now - 1000 * (NICO_PEOPLE.length - i) }));
  await sw.evaluate(([lv, r]) => chrome.storage.local.set({
    [`nls_comments_${lv}`]: r, [`nls_ctail_${lv}`]: r, nls_last_watch_url: `https://live.nicovideo.jp/watch/${lv}`,
    nls_influence_v1: { 'nico:10000001': { count: 300, at: Date.now() } }
  }), /** @type {const} */ ([LV, rows]));
  const page = await context.newPage();
  await page.goto(`${base}/popup.html?inline=1&dock=sidepanel`);
  await checkLane(page, ['はな'], 'niconico');
  await sw.evaluate(() => chrome.storage.local.set({ nls_influence_v1: { 'nico:10000001': { count: 300, at: Date.now() }, 'nico:10000002': { count: 52_000, at: Date.now() } } }));
  await checkLane(page, ['たろう', 'はな'], 'niconico');
  await expect(page.locator('#northStarLaneBody-influenceRanking .nl-top-support-rank__thumb-wrap').first()).toContainText('5.2万');
  // 広い欄で、右側に何も無い列が空かない
  await page.setViewportSize({ width: 420, height: 900 });
  await expect.poll(() => page.locator('#northStarLaneBody-influenceRanking').evaluate((el) => Math.round(el.parentElement.getBoundingClientRect().right - el.getBoundingClientRect().right))).toBe(0);
  if (process.env.INFLUENCE_SHOTS) { await page.locator("#influenceRankingSection").scrollIntoViewIfNeeded(); await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.INFLUENCE_SHOTS}/pop-influence.png` }); }
});
