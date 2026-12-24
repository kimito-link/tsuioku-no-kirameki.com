/**
 * 「読み込み中」は、どの画面でも同じ動く印で見える(2026-12-24 りんく「会場モードだとよみこみ中がわかりづらい」「POPも」「ローディング感がほしい」)。
 *   会場(ニコ生・ほかのライブ・動画)と横の欄を開いた直後から見張り、
 *   1. 「読み込み中」と見えている文字は、全部 loadingMark.js の印が付いて動いている
 *   2. 印は、読み終わったら消える。誰も来ない配信でも回り続けない
 */
import { testOffline as test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const SHOTS = process.env.LOADING_SHOTS || '';
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

/** 開いてからずっと 100ms おきに画面を見る。部品を通っていない「読み込み中」と、止まっている印を覚えておく。 */
async function watchLoading(page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const seen = { shown: [], missed: [], still: [] };
    window.__loading = seen;
    const add = (list, v) => { if (!list.includes(v)) list.push(v); };
    const own = (el) => el.closest('.nlsb-root, [data-nl-loading]') || location.protocol === 'chrome-extension:';
    const visible = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getClientRects().length > 0;
    setInterval(() => {
      const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        const text = n.nodeValue.trim();
        if (!/読み込み中|読み込んでいます|取得中|接続中/.test(text) || !el || el.closest('script, style, option') || !own(el) || !visible(el)) continue;
        const mark = el.closest('[data-nl-loading]');
        if (!mark) { add(seen.missed, `${el.className || el.id}: ${text.slice(0, 60)}`); continue; }
        add(seen.shown, text);
        if (!mark.getAnimations({ subtree: true }).some((a) => a.playState === 'running')) add(seen.still, text);
      }
    }, 100);
  });
}

async function expectAllMarked(page) {
  // 開いた直後に数えると、見張りがまだ1回も回っていないことがある
  await expect.poll(() => page.evaluate(() => window.__loading.shown.length), { message: '「読み込み中」が一度も見えなかった', timeout: 3_000 }).toBeGreaterThan(0);
  const seen = await page.evaluate(() => window.__loading);
  expect(seen.missed, '部品(loadingMark.js)を通っていない「読み込み中」').toEqual([]);
  expect(seen.still, '止まって見える「読み込み中」').toEqual([]);
  return seen;
}

const venueLoading = (page) => page.locator('.nlsb-loading-center');
const extBase = async (context) => new URL('.', (context.serviceWorkers()[0] || await context.waitForEvent('serviceworker')).url()).href;
const chatItems = (videoId) => ({ type: 'YT_CHAT_ITEMS', payload: { videoId, chatFilterLabel: '', claimActive: true, items: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, channelId: `person-${i}`, name: `ファン${i}`, login: `fan${i}`, iconUrl: '', badges: [], ts: '', text: `こんにちは ${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() })) } });

for (const [platform, key] of [
  ['youtube', 'vAbCdEfGh12'], ['twitch', 'tw.testch.9001'], ['kick', 'kk.testkick.9001'], ['tiktok', 'tt.testtok.7300000001'], ['twitcasting', 'tc.testcaster.8888'],
  ['whowatch', 'ww.24680.13579'], ['showroom', 'sr.test_room.555666'], ['mixch', 'mx.123456.7777'], ['abema', 'ab.testabema.sess01'],
]) {
  test(`${platform} のライブの会場: 開いた直後は読み込み中、人が来たら消える`, async ({ context }) => {
    const base = await extBase(context);
    const helper = await context.newPage();
    await helper.goto(`${base}status.html`);
    const venue = await context.newPage();
    await watchLoading(venue);
    await venue.goto(`${base}yt-venue.html?lv=${computePseudoLvForVideoId(key)}&pf=${platform}`, { waitUntil: 'domcontentloaded' });
    await expect(venueLoading(venue)).toBeVisible({ timeout: 20_000 });
    await expect(venue.locator('.nlsb-empty-message')).toBeHidden();
    await shot(venue, `${platform}-live-venue`);
    await helper.evaluate((m) => chrome.runtime.sendMessage(m), chatItems(key));
    await expect(venue.locator('.nl-story-userlane-cell').first()).toBeVisible({ timeout: 30_000 });
    await expect(venueLoading(venue)).toBeHidden();
    await expectAllMarked(venue);
  });
}

test('配信ページの中の会場: 席が無くて低い箱でも、読み込み中が切れない', async ({ context }) => {
  const page = await context.newPage();
  await page.route('https://live.nicovideo.jp/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<title>e2e</title><h1>e2e</h1>' }));
  await watchLoading(page);
  for (const height of [800, 520, 400, 340]) {
    await page.setViewportSize({ width: 1280, height });
    await page.goto('https://live.nicovideo.jp/watch/lv888888888');
    await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
    await expect(venueLoading(page)).toBeVisible();
    const cut = await page.evaluate(() => {
      const panel = document.querySelector('.nlsb-loading-center > *').getBoundingClientRect();
      const seats = document.querySelector('.nlsb-seats').getBoundingClientRect();
      const box = document.querySelector('.nlsb-seating').getBoundingClientRect();
      return panel.top < seats.top || panel.bottom > Math.min(seats.bottom, box.bottom, innerHeight);
    });
    await shot(page, `inline-venue-${height}`);
    expect(cut, `高さ ${height}`).toBe(false);
  }
  await expectAllMarked(page);
});

test('誰もコメントしていない配信の会場: 回り続けず、空の案内に変わる', async ({ context }) => {
  const base = await extBase(context);
  const venue = await context.newPage();
  await watchLoading(venue);
  await venue.goto(`${base}venue.html?lv=lv888888888`, { waitUntil: 'domcontentloaded' });
  await expect(venueLoading(venue)).toBeVisible({ timeout: 20_000 });
  await expect(venueLoading(venue)).toBeHidden({ timeout: 20_000 });
  await expect(venue.locator('.nlsb-empty-message')).toBeVisible();
  await expectAllMarked(venue);
});

test('動画の会場: 続きを読んでいる間だけ、一番上に進み具合が出る', async ({ context }) => {
  await routeDemoVideo(context);
  const page = await context.newPage();
  await watchLoading(page);
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  await expect(page.locator('.nlsb-vgrid .nl-story-userlane-cell').first()).toBeVisible({ timeout: 30_000 });
  const feed = (state) => page.evaluate(({ vid, s }) => window.postMessage({
    source: 'nl-yt-comment-feed', videoId: vid, total: 100, state: s,
    comments: Array.from({ length: 34 }, (_, i) => ({ commentId: `Ugx${i}`, id: `@p${i}`, handle: `@p${i}`, name: `@p${i}`, text: `見ました ${i}`, likes: i })),
  }, '*'), { vid: VID, s: state });
  await feed({ loading: true, mode: 'all', hasMore: true });
  const more = page.locator('.nlsb-loading-more');
  await expect(more).toHaveText('読み込み中 34%');
  await page.waitForTimeout(500);
  await shot(page, 'youtube-video-venue');
  await feed({ loading: false, mode: '', done: true, hasMore: false });
  await expect(more).toBeHidden({ timeout: 10_000 });
  await expectAllMarked(page);
});

test('動画の会場: まだ誰も並んでいないとき、輪の下に「続きを見る」が透けて重ならない', async ({ context }) => {
  await routeDemoVideo(context);
  const page = await context.newPage();
  await watchLoading(page);
  await page.addInitScript(() => new MutationObserver(() => document.querySelectorAll('#comments').forEach((el) => el.remove())).observe(document, { childList: true, subtree: true }));
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  await page.evaluate((vid) => setInterval(() => window.postMessage({
    source: 'nl-yt-comment-feed', videoId: vid, total: 100, comments: [], state: { loading: true, mode: 'more', hasMore: true },
  }, '*'), 300), VID);
  await expect(venueLoading(page)).toBeVisible({ timeout: 10_000 });
  const more = page.locator('.nlsb-vgrid-more');
  await expect(more).toHaveText(/続き|読み込/, { timeout: 10_000 });
  await expect(venueLoading(page)).toBeVisible();
  expect(await more.evaluate((el) => !el.hidden && getComputedStyle(el).visibility)).toBe('hidden');
  await shot(page, 'youtube-video-venue-empty');
  await expectAllMarked(page);
});

test('コメントが0件の動画の横の欄: 読み込み中が回り続けない', async ({ context }) => {
  await routeDemoVideo(context, '<ytd-comments-header-renderer><h2 id="count">0 件のコメント</h2></ytd-comments-header-renderer>');
  const page = await context.newPage();
  await page.addInitScript(() => new MutationObserver(() => document.querySelectorAll('#comments').forEach((el) => el.remove())).observe(document, { childList: true, subtree: true }));
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 800 });
  await panel.goto(`${await extBase(context)}yt-sidepanel.html`);
  await page.bringToFront();
  await expect(panel.locator('.nl-video-stat-load')).toHaveText('コメントはまだありません', { timeout: 30_000 });
  await expect(panel.locator('.nl-video-stat-load[data-nl-loading]')).toHaveCount(0);
  await expect(panel.locator('#nlInitialLoadShade')).toBeHidden({ timeout: 20_000 });
  await expect(panel.locator('[data-yt-feed]')).toHaveCount(0);
  await shot(panel, 'youtube-video-zero-pop');
  await page.locator('.nlsb-toggle').click();
  await expect(venueLoading(page)).toBeHidden({ timeout: 30_000 });
  const zero = page.locator('.nlsb-vgrid-more');
  await expect(zero).toHaveText('コメントはまだありません', { timeout: 30_000 });
  await expect(zero).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.nlsb-vgrid-caption')).toHaveText('コメントはまだありません');
  await expect(page.locator('[data-vgrid-feed]')).toHaveCount(0);
  await shot(page, 'youtube-video-zero-venue');
});

for (const [name, path] of [['niconico', 'popup.html?inline=1&dock=sidepanel'], ['youtube', 'yt-sidepanel.html']]) {
  test(`${name} の横の欄: 最初の幕から読み込み中が動いて見える`, async ({ context }) => {
    const base = await extBase(context);
    const helper = await context.newPage();
    await helper.goto(`${base}status.html`);
    await helper.evaluate(() => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.youtube.com/watch?v=vAbCdEfGh12', key: 'vAbCdEfGh12', at: Date.now() } }));
    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 800 });
    await watchLoading(page);
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#nlInitialLoadShade')).toBeHidden({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    await shot(page, `${name}-pop`);
    await expectAllMarked(page);
    // 数が入った札に、印だけ残っていない
    expect(await page.evaluate(() => [...document.querySelectorAll('[data-nl-loading="text"]')].filter((el) => !/中|読み込んで/.test(el.textContent)).map((el) => el.outerHTML.slice(0, 100)))).toEqual([]);
  });
}
