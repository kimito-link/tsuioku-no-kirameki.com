// LP「できること」の実物画面(YouTube 動画の横の欄: 反応の多い人・おへんじ待ち)を、デモの名前で撮る。
// 使い方: npm run build のあと xvfb-run -a node scripts/lp-shots-video.mjs <出力フォルダ>。
// 本物の YouTube にはつながない。コメントの DOM は fixtures の写しの名前・本文・顔を作り物に差し替えて使う。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { VID, routeDemoVideo } from './lib/demo-video-page.mjs';
import { browserWindow } from './lib/browser-window.mjs';
const ext = path.resolve('extension');
const out = process.argv[2] || 'build/lp-shots';
fs.mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', { ...browserWindow(), viewport:{width:1280,height:900}, args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`] });
await routeDemoVideo(ctx);
let sw; for (let i=0;i<600 && !sw;i++){ sw = ctx.serviceWorkers().find((w)=>w.url().includes('/background')); if(!sw) await new Promise(r=>setTimeout(r,100)); }
const page = await ctx.newPage();
await page.goto(`https://www.youtube.com/watch?v=${VID}`);
for (let i=0;i<60;i++){ const v = await sw.evaluate(async()=> (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1?.videoId||''); if (v===VID) break; await new Promise(r=>setTimeout(r,500)); }
const extp = await ctx.newPage();
await extp.setViewportSize({ width: 480, height: 1000 });
await extp.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
await page.bringToFront(); await extp.reload();
await extp.waitForTimeout(8000);
await extp.screenshot({ path: `${out}/video-panel.png`, fullPage: true });
await extp.screenshot({ path: `${out}/video-faces.png`, clip: { x: 0, y: 430, width: 480, height: 170 } });
await extp.getByRole('button', { name: 'おへんじ待ちだけ見る' }).click().catch((e)=>console.log('pend ng', e.message.slice(0,60)));
await extp.waitForTimeout(1500);
await extp.screenshot({ path: `${out}/video-pending.png`, fullPage: true });
const nvv = extp.locator('.nlsb-nvv').first();
await nvv.screenshot({ path: `${out}/video-nvv.png` }).catch((e)=>console.log('nvv ng', e.message.slice(0,60)));
await ctx.close();
