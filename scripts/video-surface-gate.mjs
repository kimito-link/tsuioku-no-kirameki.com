// 動画の面の回帰ゲート。PR 本文は見ない。固定ページで記録・会場・スクロール・点滅を測る。
//
// 1. 全サービスのライブと動画を、カードを作る関数に固定の人を渡して数える(ネットワーク無し)。
// 2. 拡張を仮想画面の Chrome で読み、YouTube(shadow のコメント・ミックス付き)と Twitch の録画フィクスチャを開く。
//    CPU を 4 倍遅くし、記録 > 0・会場 > 0・スクロールで増えることを storage で見る。
// 点滅は、同じ状態でボタンの disabled が往復した回数。0 が合格。
//
// 使い方: npm run build && node scripts/video-surface-gate.mjs
// 終了コード: 0 合格 / 1 不合格。測れなければ 2。
import { chromium } from 'playwright';
import { Window } from 'happy-dom';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildViewerBehaviorBoard } from '../src/lib/viewerBehavior.js';
import { buildYtVideoWatchCardModel } from '../src/lib/youtube/ytVideoWatchCard.js';
import { ytVideoCommentsFromDom } from '../src/lib/youtube/ytVideoWatchMeta.js';
import { buildNicoVideoWatchCardModel } from '../src/lib/niconico/nicoVideoWatchCard.js';
import { buildVodVideoWatchCardModel } from '../src/lib/videoWatch/videoWatchCard.js';
import { applyMarketingExportGate, shouldEarlyEnableMarketingButton } from '../src/lib/marketingExportGate.js';
import {
  VIDEO_SURFACE_PLATFORMS,
  videoSurfaceSnapshot,
} from '../src/lib/videoWatch/videoSurfaceRoster.js';
import { browserWindow } from './lib/browser-window.mjs';

const VID = 'surfaceFix1';
const outPath = resolve(process.env.VIDEO_SURFACE_OUT || '.artifacts/video-surface.json');
const shotDir = resolve(process.env.VIDEO_SURFACE_SHOTS || '.artifacts');
const throttle = Number(process.env.CPU_THROTTLE || 4);

/** 仮想画面では撮影できないことがある。合格は storage の数で決める。 */
async function shot(page, name) {
  try {
    mkdirSync(shotDir, { recursive: true });
    await page.screenshot({ path: resolve(shotDir, name) });
  } catch { /* 撮影できなくても数の判定は続ける */ }
}

function people(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `user-${i}`,
    channelId: `user-${i}`,
    userId: `user-${i}`,
    name: `応援${i}`,
    avatarUrl: 'https://example.com/a.png',
    commentCount: 1,
  }));
}

function cardFor(platform, n) {
  const authors = people(n);
  if (platform === 'youtube') return buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: authors, videoComments: [] });
  if (platform === 'niconico') return buildNicoVideoWatchCardModel({ videoId: 'sm9', videoAuthors: authors, videoComments: [] });
  return buildVodVideoWatchCardModel({ platform, videoId: '123456', pageKey: `${platform}:123456`, videoAuthors: authors });
}

function liveBoard(platform, n) {
  return buildViewerBehaviorBoard({
    visiblePeople: people(n),
    nowMs: 1_700_000_000_000,
    contentKind: 'live',
    platform,
  });
}

/** @param {Document} doc @param {string} liveId @param {any} [card] */
function buttonFlips(doc, liveId, card) {
  const btn = /** @type {HTMLButtonElement} */ (doc.getElementById('exportMarketingQuickBtn'));
  let flips = 0;
  /** @type {boolean | null} */
  let prev = null;
  for (let i = 0; i < 8; i += 1) {
    if (shouldEarlyEnableMarketingButton(btn, liveId)) btn.disabled = false;
    applyMarketingExportGate(doc, {
      liveId,
      displayCount: 0,
      storageCount: 0,
      commentReadState: 'storage_ok',
      ...(card ? { pageIdentity: { service: 'youtube', key: VID, card } } : {}),
    });
    if (prev != null && btn.disabled !== prev) flips += 1;
    prev = btn.disabled;
  }
  return flips;
}

function marketingPage(withFacts) {
  const w = new Window();
  const doc = w.document;
  doc.body.innerHTML = '<button id="exportMarketingQuickBtn"></button><button id="devMonitorExportMarketingBtn"></button>';
  doc.documentElement.setAttribute('data-nl-video-watch', '1');
  if (withFacts) doc.body.insertAdjacentHTML('beforeend', '<p class="nlsb-video-watch-card__facts">コメント 450 件</p>');
  return doc;
}

/**
 * ブラウザを使わない分。全サービスのライブと動画。
 * @returns {{ videoSurfaceMiss: number, videoScrollMiss: number, marketingRepaints: number, rows: { platform: string, kind: string, faces: number, recorded: number, venue: number }[] }}
 */
export function measureInProcess() {
  /** @type {{ platform: string, kind: string, faces: number, recorded: number, venue: number }[]} */
  const rows = [];
  let videoSurfaceMiss = 0;
  let videoScrollMiss = 0;
  for (const platform of VIDEO_SURFACE_PLATFORMS) {
    const card = cardFor(platform, 3);
    const snap = videoSurfaceSnapshot(card);
    const more = videoSurfaceSnapshot(cardFor(platform, 5));
    rows.push({ platform, kind: 'video', faces: snap.faces, recorded: snap.recorded, venue: snap.venuePeople });
    if (!(snap.faces > 0 && snap.recorded > 0 && snap.venuePeople > 0 && snap.venueItems > 0)) videoSurfaceMiss += 1;
    if (!(more.recorded > snap.recorded && more.venuePeople > snap.venuePeople)) videoScrollMiss += 1;
    const live = liveBoard(platform, 3);
    const liveMore = liveBoard(platform, 5);
    const faces = live.rows.filter((r) => r && !r.isAnonymous).length;
    rows.push({ platform, kind: 'live', faces, recorded: live.commentsTotal, venue: faces });
    if (!(faces > 0 && live.commentsTotal > 0)) videoSurfaceMiss += 1;
    if (!(liveMore.commentsTotal > live.commentsTotal)) videoScrollMiss += 1;
  }
  const shadow = new Window();
  const yc = shadow.document.createElement('ytd-comments');
  const host = yc.attachShadow({ mode: 'open' });
  const thread = shadow.document.createElement('ytd-comment-thread-renderer');
  const threadShadow = thread.attachShadow({ mode: 'open' });
  const vm = shadow.document.createElement('ytd-comment-view-model');
  const vmShadow = vm.attachShadow({ mode: 'open' });
  vmShadow.innerHTML = '<a id="author-text" href="/channel/UCaaaaaaaaaaaaaaaaaaaaaa">花</a><yt-formatted-string id="content-text">いち</yt-formatted-string>';
  threadShadow.append(vm);
  host.append(thread);
  shadow.document.body.append(yc);
  const read = ytVideoCommentsFromDom(shadow.document);
  if (!read.some((r) => String(r.text || '').includes('いち'))) videoSurfaceMiss += 1;

  const caseDoc = marketingPage(true);
  const faceDoc = marketingPage(true);
  const marketingRepaints = buttonFlips(caseDoc, 'AbCdefghijk') + buttonFlips(faceDoc, 'AbCdefghijk', cardFor('youtube', 3));
  return { videoSurfaceMiss, videoScrollMiss, marketingRepaints, rows };
}

function ytHtml() {
  const player = JSON.stringify({
    videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '700000', lengthSeconds: '200' },
  });
  const initial = JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } });
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト - YouTube</title></head><body>
<h1>fixture</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialPlayerResponse = ${player}; var ytInitialData = ${initial};
(function () {
  var yc = document.createElement('ytd-comments');
  document.body.appendChild(yc);
  var host = yc.attachShadow({ mode: 'open' });
  function thread(name, text, mark) {
    var th = document.createElement('ytd-comment-thread-renderer');
    var ts = th.attachShadow({ mode: 'open' });
    var vm = document.createElement('ytd-comment-view-model');
    var vs = vm.attachShadow({ mode: 'open' });
    var id = 'UC' + String(mark).repeat(22);
    vs.innerHTML = '<a id="author-text" href="/channel/' + id + '">' + name + '</a><yt-formatted-string id="content-text">' + text + '</yt-formatted-string>';
    ts.appendChild(vm);
    host.appendChild(th);
  }
  thread('花', 'いち', 'a');
  thread('次', 'に', 'b');
  window.__addSurfaceComment = function () { thread('増', 'ふえた', 'c'); };
})();
</script></body></html>`;
}

function twitchHtml(extra) {
  const row = (login, text, t) => `<div class="vod-message"><div class="vod-message__header"><p>${t}</p></div><span class="chat-author__display-name" data-a-user="${login}">${login}</span><div class="video-chat__message"><span class="text-fragment">${text}</span></div></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>twitch fixture</title></head><body><h1>fixture</h1>${row('hana', 'いち', '0:10')}${row('tsugi', 'に', '0:11')}${extra ? row('masu', 'ふえた', '0:12') : ''}</body></html>`;
}

async function extensionWorker(context) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().includes('/background.js'))
      || context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('extension service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function readKey(sw, key) {
  return sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k] || null, key);
}

async function throttlePage(page) {
  try {
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  } catch {
    /* スロットルが無くても待ちは壁時計で長く取る */
  }
}

/**
 * @param {import('playwright').Page} page
 * @param {import('playwright').Worker} sw
 * @param {string} key
 * @param {(card: any) => number} read
 */
async function pollCount(page, sw, key, read) {
  const deadline = Date.now() + 30_000;
  let last = null;
  while (Date.now() < deadline) {
    const wrap = await readKey(sw, key);
    const card = wrap?.card;
    const n = card ? read(card) : 0;
    if (n > 0) return { n, card };
    last = wrap;
    await page.waitForTimeout(500);
  }
  return { n: 0, card: last?.card || null };
}

async function measureExtension() {
  const extDir = resolve(process.env.EXT_DIR || 'extension');
  // Chrome の headless では content script が載らない(playwright.config と同じ)。
  // CI は xvfb-run の仮想画面で、この headless: false を動かす。
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    ...browserWindow(),
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  let videoSurfaceMiss = 0;
  let videoScrollMiss = 0;
  /** @type {string[]} */
  const notes = [];
  try {
    const sw = await extensionWorker(context);
    await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
      if (route.request().resourceType() !== 'document') {
        await route.fulfill({ status: 204, body: '' });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ytHtml() });
    });
    await context.route(/https:\/\/www\.twitch\.tv\/.*/, async (route) => {
      if (route.request().resourceType() !== 'document') {
        await route.fulfill({ status: 204, body: '' });
        return;
      }
      const extra = new URL(route.request().url()).searchParams.get('more') === '1';
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: twitchHtml(extra) });
    });
    const page = await context.newPage();
    await throttlePage(page);
    await page.goto(`https://www.youtube.com/watch?v=${VID}&list=RDsurface`, { waitUntil: 'domcontentloaded' });
    await shot(page, 'video-surface-youtube-before.png');
    const first = await pollCount(page, sw, 'yt_video_watch_card_v1', (card) => {
      const snap = videoSurfaceSnapshot(card);
      return snap.recorded > 0 && snap.venuePeople > 0 ? snap.recorded : 0;
    });
    if (!(first.n > 0)) {
      videoSurfaceMiss += 1;
      notes.push('youtube: 記録か会場が 0');
    } else {
      await page.evaluate(() => { const fn = /** @type {any} */ (window).__addSurfaceComment; if (fn) fn(); });
      const deadline = Date.now() + 30_000;
      let grew = false;
      while (Date.now() < deadline) {
        const wrap = await readKey(sw, 'yt_video_watch_card_v1');
        const n = videoSurfaceSnapshot(wrap?.card).recorded;
        if (n > first.n) { grew = true; break; }
        await page.waitForTimeout(500);
      }
      if (!grew) {
        videoScrollMiss += 1;
        notes.push('youtube: スクロールで増えない');
      }
    }
    await shot(page, 'video-surface-youtube-after.png');

    await sw.evaluate(async () => { await chrome.storage.local.remove('nls_vod_video_watch_card_v1'); });
    await page.goto('https://www.twitch.tv/videos/123456789', { waitUntil: 'domcontentloaded' });
    await shot(page, 'video-surface-twitch-before.png');
    const tw = await pollCount(page, sw, 'nls_vod_video_watch_card_v1', (card) => {
      const snap = videoSurfaceSnapshot(card);
      return snap.recorded > 0 && snap.venuePeople > 0 ? snap.recorded : 0;
    });
    if (!(tw.n > 0)) {
      videoSurfaceMiss += 1;
      notes.push('twitch: 記録か会場が 0');
    } else {
      await page.goto('https://www.twitch.tv/videos/123456789?more=1', { waitUntil: 'domcontentloaded' });
      const deadline = Date.now() + 20_000;
      let grew = false;
      while (Date.now() < deadline) {
        await page.click('body').catch(() => {});
        const wrap = await readKey(sw, 'nls_vod_video_watch_card_v1');
        const n = videoSurfaceSnapshot(wrap?.card).recorded;
        if (n > tw.n) { grew = true; break; }
        await page.waitForTimeout(400);
      }
      if (!grew) {
        videoScrollMiss += 1;
        notes.push('twitch: 行を足しても増えない');
      }
    }
    await shot(page, 'video-surface-twitch-after.png');
  } finally {
    await context.close();
  }
  return { videoSurfaceMiss, videoScrollMiss, notes };
}

export async function measureVideoSurface() {
  const proc = measureInProcess();
  let ext = { videoSurfaceMiss: 0, videoScrollMiss: 0, notes: /** @type {string[]} */ ([]) };
  if (process.env.VIDEO_SURFACE_SKIP_EXT === '1') {
    ext = { videoSurfaceMiss: 0, videoScrollMiss: 0, notes: ['extension skipped'] };
  } else {
    ext = await measureExtension();
  }
  return {
    videoSurfaceMiss: proc.videoSurfaceMiss + ext.videoSurfaceMiss,
    videoScrollMiss: proc.videoScrollMiss + ext.videoScrollMiss,
    marketingRepaints: proc.marketingRepaints,
    rows: proc.rows,
    extensionNotes: ext.notes,
    throttle,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  try {
    const result = await measureVideoSurface();
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ videoSurfaceMiss: result.videoSurfaceMiss, videoScrollMiss: result.videoScrollMiss, marketingRepaints: result.marketingRepaints, extensionNotes: result.extensionNotes }));
    if (result.videoSurfaceMiss > 0 || result.videoScrollMiss > 0 || result.marketingRepaints > 0) process.exit(1);
  } catch (err) {
    console.error(err);
    process.exit(2);
  }
}
