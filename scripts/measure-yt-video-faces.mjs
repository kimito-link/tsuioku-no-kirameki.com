// 調査用: 本物の YouTube 動画で、横の欄の顔が本物か・ゆっくり顔か・確かめに失敗したかを数える。
// 使い方(リポのフォルダで): node scripts/measure-yt-video-faces.mjs <拡張フォルダ> [動画URL]
import { chromium } from 'playwright';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { browserWindow } from './lib/browser-window.mjs';
if (!process.argv[2]) { console.error('拡張フォルダを指定してください'); process.exit(2); }
const src = resolve(process.argv[2]);
const url = process.argv[3] || 'https://www.youtube.com/watch?v=-iZVhJ6NTvA';
const ext = mkdtempSync(join(tmpdir(), 'nl-face-ext-'));
cpSync(src, ext, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await chromium.launchPersistentContext('', { ...browserWindow(), viewport: { width: 1400, height: 950 }, locale: 'ja-JP', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--window-position=-32000,-32000', '--mute-audio'] });
const failedReq = [];
ctx.on('requestfailed', (r) => { if (/ggpht|googleusercontent/.test(r.url())) failedReq.push(r.url().slice(0, 90) + ' ' + (r.failure()?.errorText || '')); });
ctx.on('response', (r) => { if (/ggpht|googleusercontent/.test(r.url()) && r.status() >= 400) failedReq.push(r.status() + ' ' + r.url().slice(0, 90)); });
try {
  let sw = ctx.serviceWorkers()[0];
  for (let i = 0; !sw && i < 150; i++) { await sleep(100); sw = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')); }
  const base = sw.url().replace(/\/[^/]*$/, '');
  const panel = await ctx.newPage();
  await panel.goto(`${base}/yt-sidepanel.html`);
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  await panel.reload();
  await page.bringToFront();
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 1200); await sleep(1500); }
  const snaps = [];
  for (let t = 0; t < 6; t++) {
    await sleep(5000);
    snaps.push(await panel.evaluate(() => {
      const imgs = [...document.querySelectorAll('img.nl-story-userlane-avatar')];
      const rows = imgs.map((i) => ({ name: i.title || '', src: (i.getAttribute('src') || '').slice(0, 70), failed: i.dataset.nlsbAvatarRetrySrc || '' }));
      return { faces: imgs.length, real: rows.filter((r) => r.src.startsWith('https')).length, yukkuri: rows.filter((r) => r.src.startsWith('data:')).length, markedFailed: rows.filter((r) => r.failed).length, rows: rows.slice(0, 40) };
    }));
  }
  const wrap = await sw.evaluate(async () => (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1);
  const rows = wrap?.card?.behavior?.rows || [];
  const out = { src, url, version: await sw.evaluate(() => chrome.runtime.getManifest().version), cardRows: rows.length, cardRowsHttps: rows.filter((r) => /^https:/.test(r.avatarUrl || '')).length, cardSample: rows.slice(0, 12).map((r) => `${r.name} ${(r.avatarUrl || '').slice(0, 60)}`), failedReq: failedReq.slice(0, 40), failedReqCount: failedReq.length, last: snaps[snaps.length - 1], timeline: snaps.map((s) => [s.faces, s.real, s.yukkuri, s.markedFailed]) };
  const file = resolve(`.artifacts/yt-face-real-${out.version}.json`);
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ version: out.version, cardRows: out.cardRows, cardRowsHttps: out.cardRowsHttps, timeline: out.timeline, failedReqCount: out.failedReqCount }));
  console.log('saved', file);
} finally { await ctx.close(); rmSync(ext, { recursive: true, force: true }); }
