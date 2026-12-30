// Chrome ウェブストアの画像5枚(1280×800)を、見本のデータで撮る。外へはつながない(視聴者の名前・顔・コメントは出ない)。
// 使い方: npm run build のあと xvfb-run -a node scripts/store-shots.mjs [出力フォルダ] [番号,番号]
// 画面が変わったら同じコマンドで撮り直す。並べる順は番号のとおり。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { VID, routeDemoVideo } from './lib/demo-video-page.mjs';
import { aggregateMarketingReport } from '../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../src/lib/marketingChartsHtml.js';
import { KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../src/lib/moodPrefs.js';
import { readAllCommentsForLive } from '../src/lib/readAllCommentsForLive.js';
import { browserWindow } from './lib/browser-window.mjs';
import { launchFreshScreenshotContext, commentKey, giftKey, waitForSavedRows, assertEmptyStart, waitForVenueDisplay, captureVerified } from './lib/store-shots-check.mjs';
import { giftEventsKeysWithArchive, readFullStoredGiftEventsFromBag } from '../src/lib/giftEventsArchive.js';
import { COMMENT_DB_NAME, COMMENT_DB_STORE, COMMENT_DB_INDEX_BY_LIVE } from '../src/lib/commentDb.js';

const out = process.argv[2] || 'build/store-shots';
const only = (process.argv[3] || '1,2,3,4,5').split(',');
const ext = path.resolve('extension');
fs.mkdirSync(out, { recursive: true });

const LV = 'lv888888888';
const PAGE = `http://127.0.0.1:3456/watch/${LV}/`;
const PANEL_W = 420;
const people = ['そらいろ', 'もちもち', 'ほしぞら', 'ゆきだるま', 'ねこまる', 'たけのこ', 'みかん', 'くもり', 'さくら', 'こはる', 'あおば', 'ひなた', 'つばめ', 'こむぎ', 'れもん', 'すずめ', 'ゆず', 'わらび', 'もみじ', 'しずく', 'まめ', 'くるみ', 'なのは', 'いちご', 'ことり', 'はっか', 'ぽんず', 'すばる', 'かえで', 'らむね', 'ひつじ', 'あんず'];
const texts = ['こんばんは！', '待ってました〜', 'いまの面白かった', 'すごい上手', 'かわいい', '初見です', '今日も来たよ', '最高！ありがとう', 'がんばれー', '神回', 'その曲なんですか？', '歌声が好きです'];
const face = `data:image/webp;base64,${fs.readFileSync('tsuioku-no-kirameki/images/yukkuri/link-yukkuri-smile-mouth-open.webp').toString('base64')}`;
const pageHtml = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>見本の配信</title><style>
body{margin:0;font-family:system-ui,sans-serif;background:#f3f4f6;color:#222}
header{height:44px;padding:0 20px;display:flex;align-items:center;background:#fff;border-bottom:1px solid #ddd;font-weight:700}
main{padding:14px 20px}
.player{position:relative;aspect-ratio:16/9;background:linear-gradient(#8ecbe8 0 62%,#7fb77e 62%);border-radius:8px;overflow:hidden}
.player img{position:absolute;left:50%;bottom:12%;height:62%;transform:translateX(-50%)}
.player b{position:absolute;left:14px;top:12px;padding:3px 10px;border-radius:4px;background:#c9342c;color:#fff;font-size:14px}
a{color:inherit;text-decoration:none}h1{font-size:19px;margin:12px 0}</style>
<header>配信ページ（見本）</header><main><div class="player"><b>LIVE</b><img src="${face}" alt=""></div><h1>今日ものんびり雑談します</h1></main></html>`;

const playerHtml = `${pageHtml.slice(0, pageHtml.indexOf('</style>'))}
body{background:#8ecbe8}.player{height:100vh;width:100%;aspect-ratio:auto;border-radius:0}</style><div class="player"><b>LIVE</b><img src="${face}" alt=""></div>`;

const now = Date.now();
const INITIAL_COMMENTS = 160;
const watchData = JSON.stringify({ program: { nicoliveProgramId: LV, title: '今日ものんびり雑談します', status: 'ON_AIR', beginTime: Math.floor(now / 1000) - 2520, statistics: { watchCount: 348, commentCount: INITIAL_COMMENTS } } }).replace(/"/g, '&quot;');
const watchHtml = pageHtml.replace('</main>', `</main><script id="embedded-data" data-props="${watchData}"></script>`);
const person = (i) => (i % 3 ? (i * 7) % people.length : (i * 7) % 8);
const row = (i, at) => ({ id: `c${i}`, no: i + 1, commentNo: i + 1, text: texts[(i * 5) % texts.length], userId: String(20000001 + person(i)), nickname: people[person(i)], liveId: LV, capturedAt: at });
const speakers = [['ずんだもん', 3], ['四国めたん', 2], ['春日部つむぎ', 8], ['雨晴はう', 10], ['玄野武宏', 11]]
  .map(([name, id]) => ({ name, speaker_uuid: `u${id}`, styles: [{ name: 'ノーマル', id }], version: '0.0.0' }));

async function sideBySide(ctx, page, panel, name) {
  const shots = [await page.screenshot(), await panel.screenshot()];
  const join = await ctx.newPage();
  await join.setViewportSize({ width: 1280, height: 800 });
  await join.setContent(`<body style="margin:0;display:flex">${shots.map((b) => `<img src="data:image/png;base64,${b.toString('base64')}">`).join('')}`);
  await join.screenshot({ path: `${out}/${name}.png` });
  await join.close();
}

async function shootExtension() {
  const ctx = await launchFreshScreenshotContext(chromium, { ...browserWindow(), viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  await ctx.route(/^https?:\/\//, (r) => {
    const u = r.request().url();
    if (u === PAGE) return r.fulfill({ contentType: 'text/html; charset=utf-8', body: watchHtml });
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: playerHtml });
    if (u.includes('127.0.0.1:50021/speakers')) return r.fulfill({ json: speakers });
    if (u.includes('127.0.0.1:50021/version')) return r.fulfill({ json: '0.25.0' });
    return r.abort();
  });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).hostname;
  const save = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
  const rows = Array.from({ length: INITIAL_COMMENTS }, (_, i) => row(i, now - 330_000 + i * 2000));
  const gifts = [[0, 500], [2, 300], [0, 200], [5, 100], [8, 50]].map(([p, point], i) => ({ userId: String(20000001 + p), nickname: people[p], itemId: `g${i}`, itemName: 'くす玉', point, message: '', contributionRank: null, capturedAt: now - 60_000 + i * 1000 }));
  await new Promise((r) => setTimeout(r, 1500));
  await save({
    nls_venue_first_hint_seen_v1: true,
    [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: true,
    nls_user_comment_profile_v1: Object.fromEntries(people.map((n, i) => [String(20000001 + i), { nickname: n, updatedAt: now }])),
    nls_influence_v1: { 'nico:20000001': { count: 12400, at: now }, 'nico:20000003': { count: 3800, at: now }, 'nico:20000006': { count: 152000, at: now }, 'nico:20000002': { count: 860, at: now } },
  });
  const sendComments = async (page, list) => {
    await page.waitForFunction(() => !!document.documentElement.getAttribute('data-nls-page-token'), null, { timeout: 30000 });
    await page.evaluate((items) => {
      window.postMessage({
        type: 'NLS_INTERCEPT_CHAT_ROWS',
        rows: items.map((r) => ({ commentNo: String(r.commentNo), text: r.text, userId: r.userId, nickname: r.nickname, capturedAt: r.capturedAt })),
        _token: document.documentElement.getAttribute('data-nls-page-token')
      }, location.origin);
    }, list);
  };
  const readComments = () => readAllCommentsForLive(LV, {
    readAllFromCommentDb: () => sw.evaluate(async ({ name, store, index, liveId }) => {
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d.name === name)) return null;
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const req = db.transaction(store, 'readonly').objectStore(store).index(index).getAll(liveId);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    }, { name: COMMENT_DB_NAME, store: COMMENT_DB_STORE, index: COMMENT_DB_INDEX_BY_LIVE, liveId: LV }),
    getMany: (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys),
    nowMs: Date.now()
  });
  const readGifts = async () => readFullStoredGiftEventsFromBag(
    await sw.evaluate((k) => chrome.storage.local.get(k), giftEventsKeysWithArchive(LV)), LV);
  const waitForSaved = () => waitForSavedRows('保存されたコメント', readComments, () => rows, commentKey);
  const waitForGiftsSaved = () => waitForSavedRows('保存されたギフト', readGifts, () => gifts, giftKey);
  const verifySaved = async () => { await waitForSaved(); await waitForGiftsSaved(); };
  const giftPoints = gifts.reduce((sum, g) => sum + g.point, 0);
  const venueExpected = () => ({
    comments: rows.length,
    giftPoints,
    people: [...new Set(rows.map((r) => r.userId))].map((userId) => ({ userId })),
    pickupCandidates: rows.map(({ userId, nickname, text }) => ({ userId, nickname, text })),
    requirePickupText: true
  });
  const talk = async (page, from, n) => {
    for (let i = from; i < from + n; i++) {
      const next = row(i, Date.now());
      rows.push(next);
      await sendComments(page, [next]);
      await page.waitForTimeout(250);
    }
    await waitForSaved();
  };

  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280 - PANEL_W, height: 800 });
  await page.goto(PAGE);
  await page.waitForTimeout(3000);
  assertEmptyStart(await readComments(), await readGifts());
  // 本物のページで拡張が受け取る公式の数と、いまコメントしている人(同接の推定に使う)
  const usersForStats = people.map((name, i) => ({ uid: String(20000001 + i), name }));
  await page.evaluate(({ users, comments }) => {
    const token = document.documentElement.getAttribute('data-nls-page-token');
    const post = (m) => window.postMessage({ ...m, _token: token }, location.origin);
    post({ type: 'NLS_INTERCEPT_USERID', entries: [], users });
    post({ type: 'NLS_INTERCEPT_STATISTICS', viewers: 348, comments, adPoints: 600, giftPoints: 0 });
  }, { users: usersForStats, comments: rows.length });

  await sendComments(page, rows);
  await page.evaluate((items) => {
    window.postMessage({
      type: 'NLS_INTERCEPT_GIFT_USERS',
      users: items.map((g, i) => ({ userId: g.userId, nickname: g.nickname, point: g.point, messageId: 'gift-' + i, itemId: g.itemId, itemName: g.itemName, thrownAt: g.capturedAt })),
      _token: document.documentElement.getAttribute('data-nls-page-token')
    }, location.origin);
  }, gifts);
  await verifySaved();
  await page.evaluate(({ comments, giftPoints }) => window.postMessage({ type: 'NLS_INTERCEPT_STATISTICS', viewers: 348, comments, adPoints: 600, giftPoints, _token: document.documentElement.getAttribute('data-nls-page-token') }, location.origin), { comments: rows.length, giftPoints });

  if (only.includes('1')) {
    // 配信ページの右に横の欄を並べた形(Chrome のサイドパネルと同じ幅)
    const panel = await ctx.newPage();
    await panel.setViewportSize({ width: PANEL_W, height: 800 });
    await panel.goto(`chrome-extension://${id}/sidepanel.html`);
    await page.bringToFront();
    await talk(page, rows.length, 20);
    await page.waitForTimeout(8000);
    // 公式の見本数も増えた件数にそろえ、横の欄を開き直さずに表示件数を確かめる
    await page.evaluate(({ comments, giftPoints }) => window.postMessage({ type: 'NLS_INTERCEPT_STATISTICS', viewers: 348, comments, adPoints: 600, giftPoints, _token: document.documentElement.getAttribute('data-nls-page-token') }, location.origin), { comments: rows.length, giftPoints });
    await page.waitForTimeout(1500);
    await page.bringToFront();
    let inner = panel;
    for (let i = 0; i < 60; i++) {
      const f = panel.frames().find((fr) => fr.url().includes('/popup.html'));
      if (f) { inner = f; break; }
      await panel.waitForTimeout(250);
    }
    await inner.waitForFunction((n) => document.getElementById('liveStatComments')?.textContent?.replace(/,/g, '') === String(n), rows.length, { timeout: 30000 });
    await inner.waitForFunction((n) => {
      const el = document.getElementById('liveStatCommentsOfficial');
      return el?.textContent?.startsWith(`公式 ${n} 件`) && !el.textContent.includes('記録が先行');
    }, rows.length, { timeout: 15000 });
    await panel.waitForTimeout(1000);
    await captureVerified({
      verifySaved,
      verifyDisplay: async () => {
        await inner.waitForFunction((n) => document.getElementById('liveStatComments')?.textContent?.replace(/,/g, '') === String(n), rows.length, { timeout: 30000 });
        await inner.waitForFunction((n) => {
          const el = document.getElementById('liveStatCommentsOfficial');
          return el?.textContent?.startsWith('公式 ' + n + ' 件') && !el.textContent.includes('記録が先行');
        }, rows.length, { timeout: 15000 });
      },
      capture: () => sideBySide(ctx, page, panel, '1-panel')
    });
    await panel.close();
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  if (only.includes('2') || only.includes('3')) {
    // 配信ページの中に開いた会場(映像の上に重なる形)
    await page.locator('.nlsb-toggle').click();
    await page.locator('.nlsb-seating').waitFor();
    await page.waitForTimeout(5000);
    await talk(page, rows.length, 20);
    await page.evaluate(({ comments, giftPoints }) => window.postMessage({ type: 'NLS_INTERCEPT_STATISTICS', viewers: 348, comments, adPoints: 600, giftPoints, _token: document.documentElement.getAttribute('data-nls-page-token') }, location.origin), { comments: rows.length, giftPoints });
    await page.waitForTimeout(8000);
    await captureVerified({
      verifySaved,
      verifyDisplay: () => waitForVenueDisplay(page, { ...venueExpected(), requirePickupText: false }),
      prepare: () => waitForVenueDisplay(page, venueExpected(), undefined, true),
      capture: () => page.screenshot({ path: out + '/2-venue.png' })
    });
    await page.locator('.nl-story-userlane-cell', { hasText: 'そらいろ' }).first().click();
    await page.waitForTimeout(1500);
    await captureVerified({
      verifySaved,
      verifyDisplay: async () => {
        await page.getByText(/そらいろ.*の発言/).first().waitFor({ state: 'visible', timeout: 30000 });
      },
      capture: () => page.screenshot({ path: out + '/3-voice.png' })
    });
  }
  await ctx.close();
}

async function shootVideo() {
  const ctx = await launchFreshScreenshotContext(chromium, { ...browserWindow(), viewport: { width: 1280 - PANEL_W, height: 800 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  const head = pageHtml.slice(pageHtml.indexOf('<style>')).replace('<b>LIVE</b>', '').replace('配信ページ（見本）', '動画ページ（見本）').replace('今日ものんびり雑談します', '歌ってみたの裏側を話します').replace('</html>', '');
  await routeDemoVideo(ctx, `${head}<style>#comments{display:none}</style>`);
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({ nls_venue_first_hint_seen_v1: true, 'ytm:nls_venue_first_hint_seen_v1': true }));
  const page = await ctx.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.waitForTimeout(5000);
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: PANEL_W, height: 800 });
  await panel.goto(`${new URL('.', sw.url())}yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  await panel.waitForTimeout(8000);
  // 遅い PC でも、見本のコメントが出るまで待ってから撮る
  await panel.getByText('いつも楽しみにしてます！').first().waitFor({ state: 'attached', timeout: 30000 });
  await panel.getByRole('button', { name: 'おへんじ待ちだけ見る' }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await panel.waitForTimeout(1000);
  await sideBySide(ctx, page, panel, '4-video');
  await ctx.close();
}

async function shootReport() {
  const T0 = Date.UTC(2026, 11, 19, 11, 0, 0);
  const comments = [];
  for (let m = 0; m < 60; m++) {
    const rate = m < 5 ? 3 : m >= 22 && m < 30 ? 22 : m >= 45 && m < 50 ? 14 : 6;
    for (let k = 0; k < rate; k++) {
      const n = comments.length;
      const u = Math.floor(20 * ((n * 0.618) % 1) ** 2);
      comments.push({ id: `d${n}`, liveId: LV, commentNo: String(n + 1), text: texts[(n * 5 + m) % texts.length], userId: String(20000001 + u), nickname: people[u], capturedAt: T0 + m * 60000 + k * (60000 / rate), vpos: (m * 60 + k) * 100, is184: false });
    }
  }
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform: 'niconico', contentKind: 'live', commentsForAnalytics: comments });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, timezoneId: 'Asia/Tokyo' });
  await p.route('**/*', (r) => r.abort());
  await p.setContent(html);
  // 撮影する画像では集計の説明を省き、結果を横いっぱいに見せる(レポート自体は変えない)
  await p.addStyleTag({ content: '*{content-visibility:visible!important} .mkt-header__source,.mkt-header__sub,.mkt-op-why{display:none!important} .mkt-header{padding-block:12px!important} .mkt-main{max-width:none!important;padding-inline:16px!important} .mkt-op-lead{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 20px!important} .mkt-op-lead p{margin:0!important}' });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/5-report.png` });
  await b.close();
}

if (['1', '2', '3'].some((n) => only.includes(n))) await shootExtension();
if (only.includes('4')) await shootVideo();
if (only.includes('5')) await shootReport();
