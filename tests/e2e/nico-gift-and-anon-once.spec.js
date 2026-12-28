/**
 * ニコ生: 1回のことは1回だけ、2回のことは2回とも記録に残る。
 * 番号の無い匿名コメント(ライブと過去の取り込み)・コメント欄のギフト通知・通信のギフト・会場の演出を通しで見る。
 */
import { testOffline as test, expect } from './fixtures.js';
import { drawComments, extWorker, openWatch, postIntercept, routeWatchOnly, shownRows } from './nicoWatchMock.js';
import { openInlineVenue } from './venueProbe.js';

const POLL = { timeout: 20_000 };
const NOTICE = '【ギフト貢献1位】あかねさんがギフト「お祭り団扇ガチャ子（20pt）」を贈りました';

/** @param {import('@playwright/test').Worker} sw @param {string} lv */
const savedGifts = (sw, lv) => sw.evaluate(async (key) => {
  const list = (await chrome.storage.local.get(key))[key] || [];
  return list.map((g) => ({ name: g.nickname, item: g.itemName, point: g.point }));
}, `nls_gift_events_${lv}`);

/** コメント欄を、番号セルが空のギフト通知 count 行で描き直す。 */
const drawNotices = (page, count) => page.evaluate(([text, n]) => {
  document.getElementById('mock-table').innerHTML = Array.from({ length: n }, (_, i) =>
    `<div class="table-row" role="row" data-comment-type="normal"><span class="comment-number">${100 + i}</span><div class="content-area"><span class="comment-text">わこつ${i}</span></div></div>`
    + `<div class="table-row" role="row" data-comment-type="gift"><span class="comment-number"></span><div class="content-area"><span class="comment-text">${text}</span></div></div>`).join('');
}, [NOTICE, count]);

test('番号の無い匿名コメントは、ライブと過去の取り込みで届いても1行。2回送った分は2行', async ({ context }) => {
  const live = 'lv137500001';
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  const row = (vpos) => ({ commentNo: '', text: 'きたよ', userId: 'a:testAnonymous01', vpos });
  const saved = async () => (await shownRows(sw, live)).filter((r) => r.text === 'きたよ').map((r) => r.vpos).sort((a, b) => a - b);
  // 記録が動き始めるのを、画面の行で待つ
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [row(1200)] });
  await expect.poll(saved, POLL).toEqual([1200]);
  await page.waitForTimeout(2500); // 過去の取り込みは、保存した時刻の秒が変わってから届く
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [row(1200), row(1500)] });
  await expect.poll(saved, POLL).toEqual([1200, 1500]);
});

test('「LIVE」「5分前」とだけ書いたコメントも、通信で届けば記録に残る', async ({ context }) => {
  const live = 'lv137500009';
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: ['LIVE', '5分前'].map((text, i) => (
    { commentNo: String(i + 2), text, userId: 'a:testAnonymous02', vpos: 1000 + i })) });
  await expect.poll(async () => (await shownRows(sw, live)).map((r) => r.text).sort(), POLL).toEqual(['5分前', 'LIVE', 'わこつ']);
});

test('コメント欄に並んだ同じギフト通知2行は2回分。描き直しても読み直しても増えない', async ({ context }) => {
  test.setTimeout(120_000);
  const live = 'lv136200001';
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  const twice = Array.from({ length: 2 }, () => ({ name: 'あかね', item: 'お祭り団扇ガチャ子', point: 20 }));
  await drawNotices(page, 2);
  await expect.poll(() => savedGifts(sw, live), POLL).toEqual(twice);
  await page.evaluate(() => document.getElementById('mock-table').replaceChildren());
  await page.waitForTimeout(3000);
  await drawNotices(page, 2);
  await page.waitForTimeout(8000);
  expect(await savedGifts(sw, live)).toEqual(twice);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await drawNotices(page, 2);
  await page.waitForTimeout(8000);
  expect(await savedGifts(sw, live)).toEqual(twice);
});

for (const [who, userId, nickname] of [['名前のある人', '136000', 'あかね'], ['匿名の人', '', '名無し']]) {
  test(`${who}のギフト: 品名の無い知らせと組の1回は、保存もコメビュの行も会場の演出も1回。3秒あけた2回目は別に数える`, async ({ context }) => {
    test.setTimeout(150_000);
    const live = userId ? 'lv136000001' : 'lv136000002';
    await routeWatchOnly(context);
    const sw = await extWorker(context);
    const page = await openWatch(context, live);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openInlineVenue(page);
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      window.nlsFlown = 0;
      document.addEventListener('animationstart', (e) => {
        if (e.target instanceof Element && e.target.classList.contains('nlsb-gift-proj')) window.nlsFlown += 1;
      }, true);
    });
    const gift = (id, item) => ({ userId, nickname, point: 300, messageId: id, itemId: item ? 'lobster' : '', itemName: item, thrownAt: Date.now() });
    const send = async (n) => {
      await postIntercept(page, { type: 'NLS_INTERCEPT_GIFT_USERS', users: [gift(`${n}-plain`, '')] });
      await page.waitForTimeout(400);
      await postIntercept(page, { type: 'NLS_INTERCEPT_GIFT_USERS', users: [gift(`${n}-item`, 'ロブスター')] });
    };
    const one = { name: nickname, item: 'ロブスター', point: 300 };
    await send(1);
    await page.waitForTimeout(3000);
    await send(2);
    await expect.poll(() => savedGifts(sw, live), POLL).toEqual([one, one]);
    await page.waitForTimeout(9000); // 品名の無い知らせの待ち時間が過ぎても増えない
    expect(await savedGifts(sw, live)).toEqual([one, one]);
    expect(await page.evaluate(() => window.nlsFlown)).toBe(2);
    const comeview = await context.newPage();
    await comeview.goto(`chrome-extension://${new URL(sw.url()).host}/comeview.html?lv=${live}`);
    const giftRows = comeview.locator('#cvList .nl-tl-gift');
    await expect(giftRows).toHaveCount(2, POLL);
    for (const row of await giftRows.all()) await expect(row).toContainText('ロブスター');
  });
}
