/**
 * 「ネガティブなコメントも表示する」(2026-12-24 りんく: ふだんは両方・外したら跡も残さず出さない)を実際の画面で確かめる。
 * 会場・横の欄・コメント一覧のどこにもネガティブな本文が無いこと(文字の検索)と、戻すと出ることを見る。
 */
import path from 'node:path';
import { test, expect, dismissExtensionUsageTermsGate, openNlPopupSettings } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { VID, demoVideoPageHtml, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';

const KEY = 'nls_mood_show_negative_comments_v1';
const LV = 'lv888888888';
const SHOTS = process.env.NEGATIVE_SHOTS || '';
const HARSH = 'この配信きもい消えろ';
const LATE = 'うざいからやめちまえ';
const GOOD = '今日もかわいい';

const worker = async (context) => context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });
const baseOf = (sw) => new URL('.', sw.url()).href;
const setShow = (sw, on) => sw.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [KEY, on]);
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null);

/** 本文がどこかに出ているか(title・aria-label も数える。会場は body の外に付くので html から探す) @param {any} page @param {string} text */
const found = (page, text) => page.evaluate((t) => [...document.querySelectorAll('html *')].filter((el) =>
  !/^(SCRIPT|STYLE|TEMPLATE|TITLE)$/.test(el.tagName) && !el.closest('ytd-comment-thread-renderer') && ([...el.childNodes].some((n) => n.nodeType === 3 && n.data.includes(t))
    || [...el.attributes].some((a) => a.value.includes(t)))).map((el) => `${el.tagName}.${el.className}`), text);

async function openPanel(context, sw, frameName, after = async () => {}) {
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 2400 });
  await panel.goto(`${baseOf(sw)}sidepanel.html`, { waitUntil: 'domcontentloaded' });
  await after();
  await expect.poll(() => panel.frames().some((f) => f.url().includes(frameName)), { timeout: 30_000 }).toBe(true);
  return { panel, pop: panel.frames().find((f) => f.url().includes(frameName)) };
}

test('はじめにページと詳細設定: ふだんは ON・外すと残る', async ({ context }) => {
  const sw = await worker(context);
  const welcome = await context.newPage();
  await welcome.goto(`${baseOf(sw)}welcome.html`);
  const box = welcome.getByLabel('ネガティブなコメントも表示する');
  await expect(box).toBeChecked();
  if (SHOTS) await welcome.locator('.choice').scrollIntoViewIfNeeded();
  await shot(welcome, 'welcome');
  await box.uncheck();
  await expect.poll(() => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], KEY)).toBe(false);
  await welcome.reload();
  await expect(box).not.toBeChecked();

  const popup = await context.newPage();
  await popup.goto(`${baseOf(sw)}popup.html`, { waitUntil: 'domcontentloaded' });
  await dismissExtensionUsageTermsGate(popup);
  await openNlPopupSettings(popup);
  await expect(popup.locator('#moodShowNegativeComments')).not.toBeChecked();
  await popup.locator('#moodShowNegativeComments').check();
  await expect(box, '開いたままのページにも伝わる').toBeChecked();
});

test('ライブ: 外すと会場・横の欄・コメント一覧のどこにも出ず、戻すと出る', async ({ context }) => {
  test.setTimeout(150_000);
  const sw = await worker(context);
  const now = Date.now();
  const row = (i, text) => ({ id: `c${i}`, commentNo: String(i), text, liveId: LV, userId: String(71234500 + (i % 6)), nickname: `ひと${i % 6}`, capturedAt: now - (40 - i) * 1000 });
  const comments = Array.from({ length: 30 }, (_, i) => row(i + 1, i % 5 === 4 ? HARSH : `${GOOD}${i}`));
  await sw.evaluate((items) => chrome.storage.local.set(items), { [`nls_comments_${LV}`]: comments, nls_last_watch_url: E2E_MOCK_WATCH_URL });

  const { panel, pop } = await openPanel(context, sw, 'popup.html');
  const list = await context.newPage();
  await list.goto(`${baseOf(sw)}comeview.html?lv=${LV}`);
  const venue = await context.newPage();
  await venue.setViewportSize({ width: 1280, height: 800 });
  await venue.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(venue);

  // ライブの会場は、開いてから来たコメントを吹き出しと PICK UP に出す
  const push = (/** @type {any[]} */ rows) => sw.evaluate(async ([k, add]) => {
    const cur = (await chrome.storage.local.get(k))[k] || [];
    await chrome.storage.local.set({ [k]: [...cur, ...add] });
  }, [`nls_ctail_${LV}`, rows.map((r) => ({ ...r, capturedAt: Date.now() }))]);
  await venue.waitForTimeout(3000);
  await push([row(31, HARSH)]);

  // ふだんは両方見える(ここで出ていないと、あとの「出ない」が空振りになる)
  await expect.poll(async () => (await found(list, HARSH)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await found(pop, HARSH)).length, { timeout: 60_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await found(venue, HARSH)).length, { timeout: 60_000 }).toBeGreaterThan(0);

  await setShow(sw, false);
  for (const [name, page] of [['会場', venue], ['横の欄', pop], ['コメント一覧', list]]) {
    await expect.poll(() => found(page, HARSH), { timeout: 20_000, message: `${name}に残っている` }).toEqual([]);
    if (page !== venue) expect((await found(page, GOOD)).length, `${name}のふつうのコメントは残る`).toBeGreaterThan(0);
  }

  // 外したあとに来たコメントも出ない
  await push([row(32, LATE), row(33, `${GOOD}の続き`)]);
  await expect.poll(async () => (await found(list, `${GOOD}の続き`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await found(venue, `${GOOD}の続き`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  for (const [name, page] of [['会場', venue], ['横の欄', pop], ['コメント一覧', list]]) {
    expect(await found(page, LATE), `${name}に新しいネガティブが出た`).toEqual([]);
    expect(await found(page, HARSH), `${name}に戻ってきた`).toEqual([]);
  }
  await shot(panel, 'live-panel-off');

  // 記録は消えていない → 戻すと出る
  await setShow(sw, true);
  await expect.poll(async () => (await found(list, HARSH)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await found(pop, HARSH)).length, { timeout: 20_000 }).toBeGreaterThan(0);
});

test('動画: 外すと会場と横の欄のコメントに出ず、戻すと出る', async ({ context }) => {
  test.setTimeout(150_000);
  await routeDemoVideo(context);
  await context.route(/^https:\/\/www\.youtube\.com\/watch/, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: demoVideoPageHtml('<h1>デモ動画</h1>').split('BGM何ですか？').join(HARSH) }));
  const sw = await worker(context);
  const venue = await context.newPage();
  await venue.setViewportSize({ width: 1280, height: 800 });
  const { panel, pop } = await openPanel(context, sw, 'yt-sidepanel', async () => { await venue.goto(`https://www.youtube.com/watch?v=${VID}`); await openInlineVenue(venue); });
  await expect.poll(async () => (await found(venue, HARSH)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await shot(venue, 'video-venue-on');
  await expect.poll(async () => (await found(pop, HARSH)).length, { timeout: 30_000 }).toBeGreaterThan(0);

  await setShow(sw, false);
  await venue.bringToFront();
  for (const [name, page] of [['会場', venue], ['横の欄', pop]]) {
    await expect.poll(() => found(page, HARSH), { timeout: 20_000, message: `${name}に残っている` }).toEqual([]);
    expect((await found(page, '編集すごく見やすい')).length, `${name}のふつうのコメントは残る`).toBeGreaterThan(0);
  }
  await shot(venue, 'video-venue-off');
  await panel.bringToFront();
  await shot(panel, 'video-panel-off');

  await setShow(sw, true);
  await venue.bringToFront();
  await expect.poll(async () => (await found(venue, HARSH)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await found(pop, HARSH)).length, { timeout: 20_000 }).toBeGreaterThan(0);
});

// ニコ生以外は保存場所が仕切られている。はじめにページで外した設定が、ほかのサービスの画面にも届くことを見る
for (const [service, key] of [['YouTube', 'abcdEFGH123'], ['Twitch', 'tw.testchan.41234567890']]) {
  test(`${service}のライブ: はじめにページで外すと、会場とコメント一覧に出ない`, async ({ context }) => {
    const sw = await worker(context);
    const base = baseOf(sw);
    const welcome = await context.newPage();
    await welcome.goto(`${base}welcome.html`);
    const list = await context.newPage();
    await list.goto(`${base}yt-comeview.html`);
    const send = (/** @type {string[]} */ texts) => list.evaluate(([k, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, claimActive: true, items } }), [key, texts.map((text, i) => ({
      id: `m-${text}-${i}`, channelId: `person-${i}`, name: `ファン${i}`, login: `fan${i}`, iconUrl: '', badges: [], ts: '', text, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }))]);
    await list.evaluate((k) => chrome.storage.local.set({ yt_last_stream_url: { url: k.startsWith('tw.') ? 'https://www.twitch.tv/testchan' : `https://www.youtube.com/watch?v=${k}`, key: k, at: Date.now() } }), key);
    await send([GOOD, HARSH, 'こんにちは']);
    await list.reload();
    const venue = await context.newPage();
    await venue.setViewportSize({ width: 1280, height: 900 });
    await venue.goto(`${base}yt-venue.html?lv=${computePseudoLvForVideoId(key)}`);
    await expect.poll(async () => (await found(list, HARSH)).length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(venue.locator('.nlsb-venue-lane-stack .nl-story-userlane-cell').first()).toBeVisible({ timeout: 40_000 });

    await welcome.getByLabel('ネガティブなコメントも表示する').uncheck();
    await expect.poll(() => found(list, HARSH), { timeout: 20_000 }).toEqual([]);
    await send([LATE, `${GOOD}の続き`]);
    await expect.poll(async () => (await found(list, `${GOOD}の続き`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await found(venue, `${GOOD}の続き`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
    for (const page of [list, venue]) for (const text of [HARSH, LATE]) expect(await found(page, text)).toEqual([]);

    await welcome.getByLabel('ネガティブなコメントも表示する').check();
    await expect.poll(async () => (await found(list, LATE)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  });
}
