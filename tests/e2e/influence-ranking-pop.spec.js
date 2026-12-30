/**
 * 横の欄の「影響力」の段(2026-12-25 りんく決定・全サービス)。コメントやギフトをした人を、フォロワー・登録者の多い順に並べる。
 * 並べ方はマーケレポートと同じ src/lib/influenceRanking.js。人数の無い人・匿名は入れない。人数があとから届いても並び直る。
 * 本物のサイトには繋がない(person-links.spec.js と同じ記録の口)。
 */
import { testOffline as test, expect } from './fixtures.js';
import { NICO_PEOPLE, PERSON_PAGES, blankOutsidePages, chatItemsOf } from './personPages.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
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

/** コメントの無い、ギフトだけの人も応援した人。会場と横の欄で同じ人が同じ順に並ぶ(2026-12-28 ミクチャの本物のページ: 会場の8人が全員、横の欄に居なかった) */
for (const service of ['twitch', 'kick', 'showroom', 'tiktok']) {
  test(`${service}: ギフトだけの人も、影響力の順位が会場と横の欄で同じになる`, async ({ context }) => {
    const found = PERSON_PAGES.find((x) => x.service === service) || PERSON_PAGES[0];
    const s = { ...found, people: found.people.map((p, i) => (i === 1 ? { ...p, name: 'とてもながいなまえのおうえんしゃさんですよ' } : p)) };
    await blankOutsidePages(context);
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`);
    const items = chatItemsOf(s).map((it, i) => (i === 0 ? { ...it, text: 'ギフト', kind: 'superchat', amount: 100, currency: 'JPY', giftName: 'ギフト' } : it));
    await helper.evaluate(([videoId, list]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items: list, claimActive: true } }), /** @type {const} */ ([s.key, items]));
    const want = await writeCounts(sw, s.people);
    expect(want.length).toBeGreaterThan(1);
    const panel = await context.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    await checkLane(panel, want, service);
    await expect(panel.locator('#northStarLaneBody-influenceRanking .nl-top-support-rank__count').last(), 'コメントの無い人に「0件」と出さない').toHaveText('応援');
    const venue = await context.newPage();
    await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(s.key)}`);
    await venue.locator('.nlsb-topbar-mode[data-mode="influence"]').click({ timeout: 30_000 });
    const names = () => venue.locator('.nlsb-topbar-cell .nl-story-userlane-meta').allTextContents();
    await expect.poll(async () => (await names()).map((n) => n.trim()), { timeout: 20_000 }).toEqual(want.map((n) => expect.stringContaining(n.replace(/^@/, ''))));

    // 名前が長くて切れても、カードの人数の札は切れない
    await venue.locator('.nlsb-topbar-cell').first().hover();
    const cardName = venue.locator('.nlsb-hover-card--open .nlsb-hover-card__name');
    await expect(cardName.locator('.nlsb-speech-count')).toContainText('5.2万');
    expect(await cardName.evaluate((el) => {
      const badge = /** @type {HTMLElement} */ (el.querySelector('.nlsb-speech-count')).getBoundingClientRect();
      const card = /** @type {HTMLElement} */ (el.closest('.nlsb-hover-card')).getBoundingClientRect();
      const text = /** @type {HTMLElement} */ (el.querySelector('.nlsb-hover-card__name-text') || el);
      return { cut: text.scrollHeight > text.clientHeight, inside: badge.width > 0 && badge.right <= Math.min(card.right, el.getBoundingClientRect().right) + 1 };
    })).toEqual({ cut: true, inside: true });
    if (process.env.INFLUENCE_SHOTS) await venue.screenshot({ path: `${process.env.INFLUENCE_SHOTS}/card-${service}.png` });
  });
}

/** 2026-12-28 Twitch の大きな配信: 横の欄を開いたあとに1回だけ書いた人が、約2,000行あとに順位から消えた(src/lib/heldRowsWithTail.js) */
test('twitch: 横の欄を開いたあとに書いた人が、コメントが3,000行進んでも影響力の順位に残る', async ({ context }) => {
  test.setTimeout(180_000);
  const s = PERSON_PAGES.find((x) => x.service === 'twitch') || PERSON_PAGES[0];
  await blankOutsidePages(context);
  const sw = await extWorker(context);
  const base = sw.url().replace(/\/[^/]*$/, '');
  const helper = await context.newPage();
  await helper.goto(`${base}/status.html`);
  const items = chatItemsOf(s);
  const send = (/** @type {object[]} */ list) => helper.evaluate(([videoId, rows]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items: rows, claimActive: true } }), /** @type {const} */ ([s.key, list]));
  const crowd = (/** @type {number} */ from, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ ...items[0], id: `crowd-${from + i}`, text: `わいわい${from + i}`, name: `客${(from + i) % 40}`, channelId: `UCcrowd${(from + i) % 40}`, login: `crowd${(from + i) % 40}`, postedAtMs: Date.now() + i }));
  await send(crowd(0, 50));
  const want = await writeCounts(sw, s.people);
  const panel = await context.newPage();
  await panel.goto(`${base}/yt-sidepanel.html`);
  await expect(panel.locator('#influenceRankingSection')).toBeHidden();
  await panel.waitForTimeout(3000);
  await send(items);
  await checkLane(panel, want, 'twitch');
  for (let at = 50; at < 3500; at += 300) {
    await send(crowd(at, 300));
    await panel.waitForTimeout(3500);
  }
  await checkLane(panel, want, 'twitch 3,000行あと');
});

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
