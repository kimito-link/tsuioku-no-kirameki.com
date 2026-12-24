#!/usr/bin/env node
// measure-video-coverage.mjs — 「動画ページの網羅」計器(v0.1.2308)。
// りんく 2026-11-30「動画を見たときに全ての情報が網羅できないと意味がない」「計器もいれたはずだけど」。
// 今までの計器(verify:extension・e2e・flickerMeter)は「画面が開くか・壊れていないか」を見るだけで、
//   ①ページにある値が横の欄・会場に出ているか ②顔にアカウントのリンクがあるか ③「ほか N 人」で切れていないか
//   ④開いてから数字が出るまでの秒数 ⑤同じ内容での書き直し(ちらつき) を数えていなかった。だから捕まえられなかった。
// 使い方: npm run build のあと
//   node scripts/measure-video-coverage.mjs <動画URL> [--live <ライブURL>] [--secs 30]
//   拡張は extension/ を一時フォルダへ写し(VOICEVOX のポートだけ変える)、新しい一時プロファイルで読む。普段の Chrome には触らない。
//   --live を渡すと同じ計器をライブ画面にも当て、ライブで出ている項目が動画で出ていなければ赤(exit 1)。
// 出力: .artifacts/video-coverage/<時刻>.json と、1 行ずつの合否。どれかが赤なら exit 1。
import { chromium } from 'playwright';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { browserWindow } from './lib/browser-window.mjs';

const args = process.argv.slice(2);
const videoUrl = args.find((a) => /^https?:\/\//.test(a) && args[args.indexOf(a) - 1] !== '--live');
const liveUrl = args.includes('--live') ? args[args.indexOf('--live') + 1] : '';
const secs = Number(args.includes('--secs') ? args[args.indexOf('--secs') + 1] : 30) || 30;
if (!videoUrl) {
  console.error('使い方: node scripts/measure-video-coverage.mjs <動画URL> [--live <ライブURL>] [--secs 30]');
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** extension/ を写して VOICEVOX のポートを変える(読み上げを鳴らさない) */
function stageExtension() {
  const dir = mkdtempSync(join(tmpdir(), 'nl-cov-ext-'));
  cpSync(resolve('extension'), dir, { recursive: true });
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|json|html)$/.test(n)) {
        const t = readFileSync(p, 'utf8');
        if (t.includes('50021')) writeFileSync(p, t.replaceAll('50021', '59999'));
      }
    }
  };
  walk(dir);
  return dir;
}

/** 1 ページを測る @param {string} url */
async function measure(url, ext) {
  const profile = mkdtempSync(join(tmpdir(), 'nl-cov-prof-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    ...browserWindow(), viewport: { width: 1500, height: 1000 }, locale: 'ja-JP',
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--window-position=-32000,-32000', '--mute-audio'],
  });
  try {
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const base = sw.url().replace(/\/[^/]*$/, '');
    const panel = await ctx.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    const page = await ctx.newPage();
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await sleep(2000);
    await panel.reload();
    await page.bringToFront();
    const firstAt = {};
    let opened = false;
    while (Date.now() - t0 < 25_000) {
      if (!opened) opened = await page.evaluate(() => { const b = document.querySelector('#nlsb-venue-root .nlsb-toggle'); if (b) { b.click(); return true; } return false; }).catch(() => false);
      const v = await page.evaluate(() => (document.querySelector('#nlsb-venue-root')?.innerText || '')).catch(() => '');
      for (const [k, re] of [['再生', /再生\s*[\d,]+/], ['コメント', /コメント\s*[\d,]+/], ['高評価', /高評価\s*[\d,]+/]]) if (re.test(v) && firstAt[k] == null) firstAt[k] = +((Date.now() - t0) / 1000).toFixed(1);
      if (Object.keys(firstAt).length === 3) break;
      await sleep(250);
    }
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 800); await sleep(800); }
    await sleep(4000);
    // ⑤ ちらつき: 同じ内容のまま書き直した回数(会場・横の欄)
    const observe = (sel) => {
      const root = sel === 'body' ? document.body : document.querySelector(sel);
      if (!root) return false;
      const w = /** @type {any} */ (window);
      w.__nlCov = { n: 0 };
      const skip = (n) => n && n.closest && n.closest('.nlcl-chara, .nlsb-compose-input');
      w.__nlCovMo = new MutationObserver((l) => { for (const m of l) if (!skip(m.target.nodeType === 1 ? m.target : m.target.parentElement)) w.__nlCov.n += 1; });
      w.__nlCovMo.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
      return true;
    };
    await page.evaluate(observe, '#nlsb-venue-root').catch(() => false);
    await panel.evaluate(observe, 'body').catch(() => false);
    await sleep(secs * 1000);
    const flicker = {
      venue: await page.evaluate(() => /** @type {any} */ (window).__nlCov?.n ?? null).catch(() => null),
      panel: await panel.evaluate(() => /** @type {any} */ (window).__nlCov?.n ?? null).catch(() => null),
    };
    // ①〜③ ページの値と、横の欄・会場に出ているもの
    const pageVals = await page.evaluate(() => {
      const t = (s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
      return {
        title: t('ytd-watch-metadata h1') || document.title.replace(/ - YouTube$/, ''),
        channel: t('ytd-watch-metadata ytd-channel-name #text') || t('#owner #channel-name'),
        commentsHeader: t('ytd-comments-header-renderer #count'),
        hasRelated: !!document.querySelector('ytd-watch-next-secondary-results-renderer a[href*="/watch?v="]'),
      };
    }).catch(() => ({}));
    const venue = await page.evaluate(() => {
      const r = document.querySelector('#nlsb-venue-root');
      const tiles = [...document.querySelectorAll('#nlsb-venue-root .nl-story-userlane-cell')];
      return {
        text: (r?.innerText || '').slice(0, 4000),
        tiles: tiles.length,
        linkedTiles: tiles.filter((x) => x.getAttribute('href') || x.dataset.nlProfileHref).length,
        hoka: /ほか \d+ 人/.test(r?.innerText || ''),
      };
    }).catch(() => ({ text: '', tiles: 0, linkedTiles: 0, hoka: false }));
    const pnl = await panel.evaluate(() => {
      const txt = document.body.innerText;
      const seats = document.querySelectorAll('.nlsb-nvv__seat').length;
      return {
        text: txt.slice(0, 8000),
        seats,
        linkedSeats: document.querySelectorAll('.nlsb-nvv__face-link').length,
        hoka: /ほか \d+ 人/.test(txt),
        related: document.querySelectorAll('.nlsb-related__item').length,
        feedBtn: !!document.querySelector('[data-yt-feed]'),
      };
    }).catch(() => ({ text: '', seats: 0, linkedSeats: 0, hoka: false, related: 0, feedBtn: false }));
    const has = (txt, s) => !!s && txt.includes(s.slice(0, 20));
    const items = {
      'タイトル(横の欄)': has(pnl.text, pageVals.title),
      '再生数(会場の帯)': firstAt['再生'] != null,
      'コメント数(会場の帯)': firstAt['コメント'] != null,
      '高評価(会場の帯)': firstAt['高評価'] != null,
      'チャンネル名(横の欄)': has(pnl.text, pageVals.channel),
      '全部読むボタン(横の欄)': pnl.feedBtn,
      '「ほか N 人」で切れていない(横の欄)': !pnl.hoka,
      '「ほか N 人」で切れていない(会場)': !venue.hoka,
      '顔にアカウントのリンク(横の欄)': pnl.seats === 0 || pnl.linkedSeats === pnl.seats,
      '顔にアカウントのリンク(会場)': venue.tiles === 0 || venue.linkedTiles === venue.tiles,
      '関連動画(横の欄)': !pageVals.hasRelated || pnl.related > 0,
    };
    return { url, firstAtSec: firstAt, flicker, pageVals, counts: { panelSeats: pnl.seats, panelLinked: pnl.linkedSeats, venueTiles: venue.tiles, venueLinked: venue.linkedTiles, related: pnl.related }, items };
  } finally {
    await ctx.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

const ext = stageExtension();
try {
  const video = await measure(videoUrl, ext);
  const live = liveUrl ? await measure(liveUrl, ext) : null;
  let red = false;
  console.log(`動画: ${videoUrl}`);
  for (const [k, ok] of Object.entries(video.items)) {
    if (!ok) red = true;
    console.log(`${ok ? '○' : '×'} ${k}`);
  }
  console.log(`数字が出るまで(秒): ${JSON.stringify(video.firstAtSec)} / ${secs}秒の書き直し: 会場 ${video.flicker.venue}・横の欄 ${video.flicker.panel}`);
  if (live) {
    for (const k of ['再生数(会場の帯)', 'コメント数(会場の帯)', '高評価(会場の帯)']) if (live.items[k] && !video.items[k]) { red = true; console.log(`× ライブでは出るのに動画で出ない: ${k}`); }
    for (const k of ['再生', 'コメント', '高評価']) {
      const lv = live.firstAtSec[k]; const vv = video.firstAtSec[k];
      if (lv != null && (vv == null || vv > lv + 3)) { red = true; console.log(`× ライブより 3 秒以上遅い: ${k}(ライブ ${lv}秒・動画 ${vv ?? '出ない'})`); }
    }
    if (live.flicker.panel != null && video.flicker.panel != null && video.flicker.panel > live.flicker.panel * 2 + 200) { red = true; console.log(`× 横の欄の書き直しがライブの2倍超(ライブ ${live.flicker.panel}・動画 ${video.flicker.panel})`); }
  }
  const out = resolve('.artifacts/video-coverage');
  mkdirSync(out, { recursive: true });
  const file = join(out, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify({ video, live, red }, null, 2));
  console.log(`${red ? '赤' : '緑'}: ${file}`);
  process.exitCode = red ? 1 : 0;
} finally {
  rmSync(ext, { recursive: true, force: true });
}
