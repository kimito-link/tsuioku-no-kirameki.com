// 動画の横の欄で、本人の顔が「届くのが遅いだけ」でゆっくり顔のまま残らないかを測る門。
//
// 2026-12-10 りんく「youtubeでゆっくり顔になってる」: 本人の顔の URL は来ているのに、横の欄が重いあいだ
//   顔の確かめ(supportGrowthAvatarLoad.js)が 3 秒で時間切れ→失敗として覚え、ずっとゆっくり顔のままだった。
//   ここでは顔の画像を 4.5 秒遅らせて返し、全員が本物の顔に戻るかを見る(ネットワーク無し・固定ページ)。
//
// 使い方: npm run build && xvfb-run -a node scripts/video-face-slow-gate.mjs [拡張フォルダ]
// 終了コード: 0 合格 / 1 本物の顔に戻らない人がいる / 2 測れない
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.argv[2] || process.env.EXT_DIR || 'extension');
const PEOPLE = 40;
const FACE_DELAY_MS = 4500;
const WAIT_MS = 15_000;
const VID = 'faceSlowGt1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 8x8 の単色 PNG(顔の代わり) */
function png() {
  const w = 8;
  const raw = Buffer.alloc((w * 3 + 1) * w);
  for (let y = 0; y < w; y += 1) for (let x = 0; x < w; x += 1) raw.set([200, 40, 40], y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** YouTube の動画ページの形(半分は顔の img が空で、本物の URL は yt-img-shadow の thumbnail にだけある) */
function ytHtml() {
  const player = JSON.stringify({ videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '1000', lengthSeconds: '200' } });
  const initial = JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } });
  let rows = '';
  for (let i = 0; i < PEOPLE; i += 1) {
    const u = `https://yt3.ggpht.com/slowface${i}abcdefghijkl=s88-c-k-c0x00ffffff-no-rj`;
    const src = i % 2 ? '' : ` src="${u}"`;
    rows += `<ytd-comment-thread-renderer><ytd-comment-view-model><div id="author-thumbnail"><yt-img-shadow data-u="${u}"><img id="img"${src}></yt-img-shadow></div>`
      + `<div id="header-author"><a id="author-text" href="/@slow${i}">@slow${i}</a><span id="published-time-text"><a href="/watch?v=${VID}&lc=Ugz${i}abcdefghijkl">${(i % 9) + 1}日前</a></span></div>`
      + `<yt-attributed-string id="content-text">こんにちは ${i}</yt-attributed-string></ytd-comment-view-model></ytd-comment-thread-renderer>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>顔の門 - YouTube</title>
<script>addEventListener('DOMContentLoaded', () => { for (const s of document.querySelectorAll('yt-img-shadow')) s.thumbnail = { thumbnails: [{ url: s.dataset.u }] }; });</script>
<script>var ytInitialPlayerResponse = ${player}; var ytInitialData = ${initial};</script></head><body>
<ytd-watch-flexy video-id="${VID}"><ytd-watch-metadata><h1><yt-formatted-string>顔の門</yt-formatted-string></h1></ytd-watch-metadata></ytd-watch-flexy>
<ytd-comments id="comments"><ytd-comments-header-renderer><span id="count">${PEOPLE} 件のコメント</span></ytd-comments-header-renderer>${rows}</ytd-comments></body></html>`;
}

async function main() {
  const face = png();
  const context = await chromium.launchPersistentContext('', {
    ...browserWindow(),
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  try {
    await context.route(/https:\/\/yt3\.ggpht\.com\/.*/, async (route) => {
      await sleep(FACE_DELAY_MS);
      await route.fulfill({ status: 200, contentType: 'image/png', body: face }).catch(() => {});
    });
    await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
      if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204, body: '' });
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ytHtml() });
    });
    let sw = null;
    for (let i = 0; i < 200 && !sw; i += 1) {
      sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || null;
      if (!sw) await sleep(100);
    }
    if (!sw) throw new Error('拡張の service worker が見つからない');
    const base = sw.url().replace(/\/[^/]*$/, '');
    const panel = await context.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    const page = await context.newPage();
    await page.goto(`https://www.youtube.com/watch?v=${VID}`, { waitUntil: 'domcontentloaded' });
    await sleep(2000);
    await panel.reload();
    await page.bringToFront();
    const count = () => panel.evaluate(() => {
      const imgs = [...document.querySelectorAll('img.nl-story-userlane-avatar')];
      return { faces: imgs.length, real: imgs.filter((i) => /^https:/.test(i.getAttribute('src') || '')).length };
    }).catch(() => ({ faces: 0, real: 0 }));
    const t0 = Date.now();
    let last = { faces: 0, real: 0 };
    while (Date.now() - t0 < WAIT_MS + 20_000) {
      last = await count();
      if (last.faces >= PEOPLE && Date.now() - t0 >= WAIT_MS) break;
      await sleep(1000);
    }
    console.log(JSON.stringify({ extDir, faceDelayMs: FACE_DELAY_MS, ...last }));
    if (last.faces < PEOPLE) {
      console.error(`× 顔の列が ${last.faces}/${PEOPLE} 人しか出ていない(測れない)`);
      return 2;
    }
    if (last.real < last.faces) {
      console.error(`× 本人の顔が遅れて届いても、${last.faces - last.real} 人がゆっくり顔のまま(supportGrowthAvatarLoad.js の時間切れを見る)`);
      return 1;
    }
    console.log(`○ 顔が ${FACE_DELAY_MS / 1000} 秒遅れても、${last.faces} 人全員が本人の顔`);
    return 0;
  } finally {
    await context.close();
  }
}

try {
  process.exit(await main());
} catch (err) {
  console.error(err);
  process.exit(2);
}
