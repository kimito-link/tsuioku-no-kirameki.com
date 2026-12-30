// yt-video-comment-emotes.spec.js — YouTube の動画のコメントと返信の絵の絵文字が、会場と横の欄で絵になる(名前の文字を出さない)。
//   コメントの形は 2026-12-28 に会社PC の本物のページで見たもの(絵の場所は伏せ字)。本物の YouTube には繋がない。
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const extensionPath = path.join(root, 'extension');
const VID = 'kKl0E22tU78';
const thread = fs.readFileSync(path.join(root, 'src/lib/youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8');
const CRY = 'https://yt3.googleusercontent.com/sample_cry_0123456789=s16-w24-h24-c-k-nd';
const HEART = 'https://lh3.googleusercontent.com/sample_heart_0123456789=s16-w24-h24-c-k-nd';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const pageHtml = `<!doctype html><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>テスト - YouTube</title><h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '321', lengthSeconds: '754' } })};</script>
<div id="comments"></div>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', ...browserWindow(), viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await use(context);
    await context.close();
  },
});

test('動画のコメントと返信の絵文字は、会場でも横の欄でも絵で出る', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/^https:\/\/(yt3|lh3)\.googleusercontent\.com\//, (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
  await context.route('https://www.youtube.com/**', (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: pageHtml }) : r.fulfill({ status: 204, body: '' })));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.evaluate(({ html, src, heart }) => {
    const box = document.getElementById('comments');
    const img = `<img alt="ごうきゅう" src="${src}">`;
    [['aozora', img], ['bunko', `泣いた<img alt="face-red-heart-shape" src="${heart}">`]].forEach(([name, body], i) => {
      const host = document.createElement('div');
      host.innerHTML = html.replaceAll('HikakinTV', name).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-puwlZl4Aa000${i}`);
      const el = host.firstElementChild;
      el.querySelector('#replies')?.remove();
      el.querySelector('#content-text').innerHTML = body;
      box.append(el);
    });
  }, { html: thread, src: CRY, heart: HEART });

  // 置き場は yt3 と lh3 の両方(lh3 は 0.1.2679 で文字のまま出ていた・2026-12-28 会社PC)
  const pictures = async (els) => (await els.evaluateAll((a) => a.map((e) => getComputedStyle(e).backgroundImage))).map((u) => /(yt3|lh3)\.googleusercontent\.com\/sample_\w+=w72/.exec(u)?.[1]).sort();
  await page.locator('button', { hasText: '会場モード' }).first().click();
  const seats = page.locator('.nlsb-vgrid-text');
  await expect(seats).toHaveCount(2, { timeout: 30_000 });
  await expect(seats.locator('.nl-emote')).toHaveCount(2);
  // 絵は届いてから出るので、出るまで待つ
  await expect.poll(() => pictures(seats.locator('.nl-emote'))).toEqual(['lh3', 'yt3']);
  expect((await seats.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '泣いた']);
  // 席を押すと出る発言パネルにも、名前の文字を出さない
  await page.locator('.nlsb-vgrid-unit').first().locator('.nlsb-vgrid-text').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('venue.png') });

  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const lines = panel.frameLocator('iframe[data-nl-src]').locator('.nlsb-nvv__text');
  await expect(lines).toHaveCount(2, { timeout: 30_000 });
  await expect(lines.locator('.nl-emote')).toHaveCount(2);
  await expect.poll(() => pictures(lines.locator('.nl-emote'))).toEqual(['lh3', 'yt3']);
  expect((await lines.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '泣いた']);
  await lines.first().click();
  await panel.waitForTimeout(1500);
  await panel.screenshot({ path: test.info().outputPath('panel.png') });
});

// 2026-12-28: 返信に絵の絵文字がある本物の動画は、会社PC で17本見ても見つからなかった。返信を読んだ応答の形は本物、絵文字の付き方は親のコメントで見た形で作る
test('続きを読んで届いた返信の絵文字も、会場と横の欄で絵で出る', async ({ context }) => {
  test.setTimeout(120_000);
  const author = (n) => ({ channelId: `UC${String(n).repeat(22)}`, displayName: `@hito${n}`, avatarThumbnailUrl: '', channelCommand: { innertubeCommand: { browseEndpoint: { browseId: `UC${String(n).repeat(22)}`, canonicalBaseUrl: `/@hito${n}` } } } });
  const token = (t) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: t, request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } } } });
  const entity = (key, commentId, replyLevel, content, n, replies) => ({ entityKey: key, payload: { commentEntityPayload: {
    key, properties: { commentId, content, publishedTime: '1 日前', replyLevel }, author: author(n), toolbar: { likeCountNotliked: '0', replyCount: replies ? String(replies) : '' } } } });
  const answer = (targetId, continuationItems, mutations) => ({
    onResponseReceivedEndpoints: [{ appendContinuationItemsAction: { targetId, continuationItems } }],
    frameworkUpdates: { entityBatchUpdate: { mutations } },
  });
  const PARENT = 'UgyPARENTPARENTPAR4AaABAg';
  const name = ':face-red-heart-shape:';
  const run = (startIndex) => [{ startIndex, length: name.length, element: { type: { imageType: { image: { sources: [{ url: HEART, width: 16, height: 16 }] } } } } }];
  const first = answer('comments-section', [{ commentThreadRenderer: {
    commentViewModel: { commentViewModel: { commentKey: 'K1', commentId: PARENT } },
    replies: { commentRepliesRenderer: { targetId: `comment-replies-item-${PARENT}`, subThreads: [token('REPLIES-TOKEN')] } },
  } }], [entity('K1', PARENT, 0, { content: 'おめでとう' }, 1, 2)]);
  const replies = answer(`comment-replies-item-${PARENT}`, [
    { commentViewModel: { commentKey: 'R1', commentId: `${PARENT}.r1` } }, { commentViewModel: { commentKey: 'R2', commentId: `${PARENT}.r2` } },
  ], [entity('R1', `${PARENT}.r1`, 1, { content: `私も${name}`, attachmentRuns: run(2) }, 2), entity('R2', `${PARENT}.r2`, 1, { content: name, attachmentRuns: run(0) }, 3)]);
  const initial = { currentVideoEndpoint: { watchEndpoint: { videoId: VID } }, contents: { twoColumnWatchNextResults: { results: { results: { contents: [
    { itemSectionRenderer: { sectionIdentifier: 'comment-item-section', targetId: 'comments-section', contents: [token('FIRST-COMMENT-TOKEN')] } }] } } } } };
  const html = `${pageHtml.replace(/\bvar ytInitialData = .*?; var ytInitialPlayerResponse/, () => `window.ytcfg = { get: () => ({ client: { clientName: 'WEB', clientVersion: '2.0' } }) }; var ytInitialData = ${JSON.stringify(initial)}; var ytInitialPlayerResponse`)}`;

  await context.route(/^https:\/\/(yt3|lh3)\.googleusercontent\.com\//, (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
  await context.route('https://www.youtube.com/**', (r) => {
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (!r.request().url().includes('/youtubei/v1/next')) return r.fulfill({ status: 204, body: '' });
    return r.fulfill({ json: /REPLIES-TOKEN/.test(r.request().postData() || '') ? replies : first });
  });
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.locator('button', { hasText: '会場モード' }).first().click();
  await expect(page.locator('.nlsb-vgrid-text')).toHaveCount(1, { timeout: 30_000 });
  await page.locator('.nlsb-vgrid-more').click();
  const venueReplies = page.locator('.nlsb-vgrid-reply-text');
  await expect(venueReplies).toHaveCount(2, { timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('venue.png') });
  await expect(venueReplies.locator('.nl-emote')).toHaveCount(2);
  expect((await venueReplies.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '私も']);

  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const lines = panel.frameLocator('iframe[data-nl-src]').locator('.nlsb-nvv__reply-text');
  await expect(lines).toHaveCount(2, { timeout: 30_000 });
  await panel.screenshot({ path: test.info().outputPath('panel.png') });
  await expect(lines.locator('.nl-emote')).toHaveCount(2);
  expect((await lines.allTextContents()).map((s) => s.trim()).sort()).toEqual(['', '私も']);
});

// 2026-12-28 会社PC(0.1.2682): 横の欄は本文を記録の箱から戻すので、絵の一覧を持つカードより先に新しい行が来る。
//   その間の約6秒、名前の文字のまま出ていた。カードの書き込みを止めた形で同じ順番を作る
test('新しいコメントがカードより先に箱から届いても、横の欄に絵文字の名前の文字を出さない', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/^https:\/\/(yt3|lh3)\.googleusercontent\.com\//, (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
  await context.route('https://www.youtube.com/**', (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: pageHtml }) : r.fulfill({ status: 204, body: '' })));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const add = (name, body, i) => page.evaluate(({ html, name: who, body: text, i: n }) => {
    const host = document.createElement('div');
    host.innerHTML = html.replaceAll('HikakinTV', who).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-puwlZl4Aa000${n}`);
    const el = host.firstElementChild;
    el.querySelector('#replies')?.remove();
    el.querySelector('#content-text').innerHTML = text;
    document.getElementById('comments').append(el);
  }, { html: thread, name, body, i });
  await add('aozora', 'おめでとう', 0);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const lines = panel.frameLocator('iframe[data-nl-src]').locator('.nlsb-nvv__text');
  await expect(lines).toHaveCount(1, { timeout: 30_000 });
  // カードを今の中身で止める。箱には新しい行が入り、横の欄は古いカードのまま描き直す
  await sw.evaluate(async () => {
    const KEY = 'yt_video_watch_card_v1';
    const old = (await chrome.storage.local.get(KEY))[KEY];
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = (items, ...rest) => set(items[KEY] ? { ...items, [KEY]: { ...old, at: Date.now() } } : items, ...rest);
  });
  await add('bunko', `泣いた<img alt="face-red-heart-shape" src="${HEART}">`, 1);
  await expect(lines).toHaveCount(2, { timeout: 30_000 });
  await expect(lines.locator('.nl-emote')).toHaveCount(1);
  expect((await lines.allTextContents()).map((t) => t.trim()).sort()).toEqual(['おめでとう', '泣いた']);
});
