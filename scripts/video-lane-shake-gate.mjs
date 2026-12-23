// 動画の横の欄で、顔の列(見える範囲だけ顔を置く段)が揺れないかを測る門。
//
// 2026-12-10 りんく「しんどうしてます」(YouTube 動画の横の欄): 顔の段の行の数え方が、上ぞろえの段で
//   👍・💬 の札が折り返した背の高い顔を別の行に数え、行の高さを 8px と測っていた。段の上下の余白が
//   3,300⇄500px と行き来し、コメントの続きが届くたびに顔の列が揺れた(renderStoryUserLaneDom.js の noteLaneGridFromTiles)。
//   ここでは 👍・💬 つきの人を並べ、コメントを少しずつ足しながら、段の高さが縮んでまた伸びる(往復する)回数を数える。
//   人が増えるあいだ段は伸びるだけのはず。縮むのは揺れ。
//
// 使い方: npm run build && xvfb-run -a node scripts/video-lane-shake-gate.mjs [拡張フォルダ]
// 終了コード: 0 合格 / 1 段の高さが往復した / 2 測れない
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.argv[2] || process.env.EXT_DIR || 'extension');
const WIDTHS = [440, 360];
const START = 120;
const ADD = 12;
const MAX = 312;
const VID = 'laneShake01';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

/**
 * YouTube のコメント1件。5人に1人は返信つき(💬)、ほとんどに 👍 が付く = 札が折り返す顔が混ざる。
 *   先頭の3人は札なし(背が低い)。段の見積もりは先頭の顔1枚の高さを使うので、実ページと同じく見積もりが実際より低くなる。
 */
function commentHtml(i) {
  const u = `https://yt3.ggpht.com/laneshake${i}abcdefghijkl=s88-c-k-c0x00ffffff-no-rj`;
  const likes = i < 3 ? 0 : (i * 7) % 50;
  const replies = i % 5 === 3
    ? `<ytd-comment-replies-renderer><div id="more-replies"><button aria-label="${(i % 3) + 1} 件の返信">${(i % 3) + 1} 件の返信</button></div></ytd-comment-replies-renderer>`
    : '';
  return `<ytd-comment-thread-renderer><ytd-comment-view-model><div id="author-thumbnail"><yt-img-shadow><img id="img" src="${u}"></yt-img-shadow></div>`
    + `<div id="header-author"><a id="author-text" href="/@laneshake${i}">@laneshake${i}</a><span id="published-time-text"><a href="/watch?v=${VID}&lc=Ugz${i}abcdefghijkl">${(i % 9) + 1}日前</a></span></div>`
    + `<yt-attributed-string id="content-text">こんにちは ${i}</yt-attributed-string><span id="vote-count-middle">${likes || ''}</span></ytd-comment-view-model>${replies}</ytd-comment-thread-renderer>`;
}

function ytHtml() {
  const player = JSON.stringify({ videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '1000', lengthSeconds: '200' } });
  const initial = JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } });
  let rows = '';
  for (let i = 0; i < START; i += 1) rows += commentHtml(i);
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>揺れの門 - YouTube</title>
<script>var ytInitialPlayerResponse = ${player}; var ytInitialData = ${initial};</script></head><body>
<ytd-watch-flexy video-id="${VID}"><ytd-watch-metadata><h1><yt-formatted-string>揺れの門</yt-formatted-string></h1></ytd-watch-metadata></ytd-watch-flexy>
<ytd-comments id="comments"><ytd-comments-header-renderer><span id="count">${MAX} 件のコメント</span></ytd-comments-header-renderer><div id="contents">${rows}</div></ytd-comments></body></html>`;
}

/** @param {number} width */
async function measure(width) {
  const context = await chromium.launchPersistentContext('', {
    ...browserWindow(),
    viewport: { width: 1280, height: 900 },
    args: [
      // 横の欄は裏のタブになるので、間引かれないようにする(実際の横の欄は表に出ている)
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
    ],
  });
  try {
    // 顔は実ページのように少しずつ届く(0.2〜3秒)
    await context.route(/https:\/\/yt3\.ggpht\.com\/.*/, async (route) => {
      await sleep(200 + Math.random() * 2800);
      await route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => {});
    });
    await context.route(/https:\/\/www\.youtube\.com\/.*/, (route) => (route.request().resourceType() !== 'document'
      ? route.fulfill({ status: 204, body: '' })
      : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ytHtml() })));
    let sw = null;
    for (let i = 0; i < 200 && !sw; i += 1) {
      sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || null;
      if (!sw) await sleep(100);
    }
    if (!sw) throw new Error('拡張の service worker が見つからない');
    const base = sw.url().replace(/\/[^/]*$/, '');
    const panel = await context.newPage();
    await panel.setViewportSize({ width, height: 1100 });
    await panel.goto(`${base}/yt-sidepanel.html`);
    const page = await context.newPage();
    await page.goto(`https://www.youtube.com/watch?v=${VID}`, { waitUntil: 'domcontentloaded' });
    await sleep(2500);
    await panel.reload();
    await page.bringToFront();
    const laneSel = '.nl-story-userlane[data-lane-name="link"]';
    let faces = 0;
    for (let i = 0; i < 40 && faces <= 20; i += 1) {
      faces = await panel.evaluate(() => document.querySelectorAll('.nl-story-userlane-avatar').length);
      if (faces <= 20) await sleep(500);
    }
    if (faces <= 20) return { width, error: `顔の列が出ない(${faces} 人)` };
    await sleep(3000);
    // 顔の列の途中まで送る(見える範囲だけ顔を置く段になる)
    await panel.evaluate((sel) => {
      const main = document.querySelector('.nl-main') || document.scrollingElement;
      const lane = document.querySelector(sel);
      if (lane && main) main.scrollTop = lane.getBoundingClientRect().top + main.scrollTop + 900;
      /** @type {number[]} */
      const heights = [];
      /** @type {any} */ (window).__laneHeights = heights;
      setInterval(() => {
        const el = document.querySelector(sel);
        heights.push(el ? Math.round(el.getBoundingClientRect().height) : 0);
      }, 20);
    }, laneSel);
    // コメントの続きが届くのと同じように、少しずつ足す
    for (let n = START; n < MAX; n += ADD) {
      const html = Array.from({ length: Math.min(ADD, MAX - n) }, (_, k) => commentHtml(n + k)).join('');
      await page.evaluate((h) => document.querySelector('#contents')?.insertAdjacentHTML('beforeend', h), html);
      await sleep(1500);
    }
    await sleep(3000);
    const heights = /** @type {number[]} */ (await panel.evaluate(() => /** @type {any} */ (window).__laneHeights));
    let reversals = 0;
    let lastDir = 0;
    const seen = [];
    // 行の高さは小数なので、余白の丸めで 1〜2px 動くことはある(目に見えない)。3px 以上の動きだけを数える
    let ref = heights[0] ?? 0;
    for (const h of heights) {
      if (Math.abs(h - ref) < 3) continue;
      seen.push(h);
      const dir = Math.sign(h - ref);
      if (lastDir && dir !== lastDir) reversals += 1;
      lastDir = dir;
      ref = h;
    }
    return { width, samples: heights.length, reversals, heights: seen.slice(0, 24) };
  } finally {
    await context.close();
  }
}

async function main() {
  let code = 0;
  for (const width of WIDTHS) {
    const r = await measure(width);
    console.log(JSON.stringify({ extDir, ...r }));
    if (r.error) {
      console.error(`× 幅 ${width}px: ${r.error}(測れない)`);
      code = Math.max(code, 2);
    } else if (r.reversals > 0) {
      console.error(`× 幅 ${width}px: 顔の段の高さが ${r.reversals} 回縮んでまた伸びた(揺れ・renderStoryUserLaneDom.js の noteLaneGridFromTiles を見る)`);
      code = code === 2 ? 2 : 1;
    } else {
      console.log(`○ 幅 ${width}px: コメントが増えるあいだ顔の段は伸びるだけ(往復 0 回)`);
    }
  }
  return code;
}

try {
  process.exit(await main());
} catch (err) {
  console.error(err);
  process.exit(2);
}
