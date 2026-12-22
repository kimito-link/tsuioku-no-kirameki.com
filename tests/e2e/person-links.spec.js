/**
 * 横の欄とコメビュで、人のリンクがその人のページへ飛ぶ(全サービス)。会場は venue-person-page.spec.js。
 * 正解は personPages.js の1か所。ページが無い人(匿名・SHOWROOM・ABEMA)にはリンクを出さない。
 */
import { test, expect } from './fixtures.js';
import { NICO_PEOPLE, PERSON_PAGES, blankOutsidePages, chatItemsOf } from './personPages.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const LV = 'lv348877002';
/** 横の欄で人が出る場所(応援の順位・流れるコメント・人ごとの一覧・応援レーン) */
const PEOPLE_PLACES = ['#topSupportRankStrip', '.nl-comment-ticker', '#userRoomList', '.nl-story-userlane'];

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  return context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });
}

/** @param {import('@playwright/test').Page} page */
const peopleLinks = (page) => page.evaluate((places) => places.flatMap((where) => (
  [...document.querySelectorAll(`${where} a[href]`)].map((a) => ({ where, text: (a.textContent || '').trim(), href: /** @type {HTMLAnchorElement} */ (a).href }))
)), PEOPLE_PLACES);

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ name: string, page: string }[]} people
 * @param {string} service
 */
async function checkSidePanel(page, people, service) {
  const pages = people.map((p) => p.page).filter(Boolean).sort();
  await expect(page.locator('#userRoomList li').first(), `[${service}] 人ごとの一覧が出る`).toBeAttached({ timeout: 30_000 });
  const linked = async (/** @type {string} */ where) => [...new Set((await peopleLinks(page)).filter((l) => l.where === where).map((l) => l.href))].sort();
  for (const where of ['#topSupportRankStrip', '#userRoomList']) {
    await expect.poll(() => linked(where), { timeout: 30_000, message: `[${service}] 横の欄 ${where} の行き先` }).toEqual(pages);
  }
  for (const l of await peopleLinks(page)) {
    expect(pages, `[${service}] 横の欄 ${l.where}「${l.text}」の行き先`).toContain(l.href);
    const named = people.filter((p) => p.name && l.text.includes(p.name));
    if (named.length === 1) expect(l.href, `[${service}] 横の欄 ${l.where} の ${named[0].name}`).toBe(named[0].page);
  }
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ name: string, page: string }[]} people
 * @param {string} service
 */
async function checkComeview(page, people, service) {
  await expect(page.locator('#cvList .nl-tl-row')).toHaveCount(people.length, { timeout: 30_000 });
  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    const row = page.locator('#cvList .nl-tl-row', { hasText: `こんにちは${i}` });
    expect(await row.getAttribute('href') || '', `[${service}] コメビュの行 ${p.name}`).toBe(p.page);
    await row.locator('.nl-tl-row__name').click();
    await expect(page.locator('#cvPanel')).toBeVisible();
    const open = page.locator('#cvPanelBody button', { hasText: 'ユーザーページ' });
    if (p.page) {
      const [tab] = await Promise.all([page.context().waitForEvent('page'), open.click()]);
      await expect.poll(() => tab.url(), { message: `[${service}] コメビュの詳細 ${p.name}` }).toBe(p.page);
      await tab.close();
    } else {
      await expect(open, `[${service}] コメビュの詳細 ${p.name} に行き先なし`).toHaveCount(0);
    }
    await page.locator('#cvPanelClose').click();
  }
}

for (const s of PERSON_PAGES) {
  test(`${s.service}: 横の欄とコメビュの人のリンクが、その人のページへ飛ぶ`, async ({ context }) => {
    await blankOutsidePages(context);
    const base = (await extWorker(context)).url().replace(/\/[^/]*$/, '');
    const page = await context.newPage();
    await page.goto(`${base}/status.html`);
    const res = await page.evaluate(([videoId, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items, claimActive: true } }), /** @type {const} */ ([s.key, chatItemsOf(s)]));
    expect(res?.ok).toBe(true);
    await page.goto(`${base}/yt-sidepanel.html`);
    await checkSidePanel(page, s.people, s.service);
    await page.goto(`${base}/yt-comeview.html?lv=${computePseudoLvForVideoId(s.key)}`);
    await checkComeview(page, s.people, s.service);
  });
}

test('niconico: 横の欄とコメビュの人のリンクが、その人のページへ飛ぶ', async ({ context }) => {
  await blankOutsidePages(context);
  const sw = await extWorker(context);
  const base = sw.url().replace(/\/[^/]*$/, '');
  const now = Date.now();
  const rows = NICO_PEOPLE.map((p, i) => ({ id: `c${i}`, no: i + 1, commentNo: i + 1, text: `こんにちは${i}`, userId: p.userId, nickname: p.name, liveId: LV, capturedAt: now - 1000 * (NICO_PEOPLE.length - i) }));
  await sw.evaluate(([lv, r]) => chrome.storage.local.set({
    [`nls_comments_${lv}`]: r, [`nls_ctail_${lv}`]: r, nls_last_watch_url: `https://live.nicovideo.jp/watch/${lv}`
  }), /** @type {const} */ ([LV, rows]));
  const page = await context.newPage();
  await page.goto(`${base}/popup.html?inline=1&dock=sidepanel`);
  await checkSidePanel(page, NICO_PEOPLE, 'niconico');
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  await checkComeview(page, NICO_PEOPLE, 'niconico');
});
