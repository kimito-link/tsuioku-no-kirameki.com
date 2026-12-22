// LP「PC の Chrome 拡張だからできること」の画像。配信ページ(作り物)の中に会場が開いた画面を、デモの名前で撮る。
// 使い方: node scripts/lp-shots-inpage.mjs <出力フォルダ> [拡張フォルダ]。公開中の版で撮るときは、その版の extension/ を渡す。外へはつながない。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || 'build/lp-shots';
const ext = path.resolve(process.argv[3] || 'extension');
const LV = 'lv888888888';
const PAGE = `http://127.0.0.1:3456/watch/${LV}/`;
fs.mkdirSync(out, { recursive: true });
const face = `data:image/webp;base64,${fs.readFileSync('tsuioku-no-kirameki/images/yukkuri/link-yukkuri-smile-mouth-open.webp').toString('base64')}`;
const people = ['そらいろ', 'もちもち', 'ほしぞら', 'ゆきだるま', 'ねこまる', 'たけのこ', 'みかん', 'くもり', 'さくら', 'こはる', 'あおば', 'ひなた', 'つばめ', 'こむぎ', 'れもん', 'すずめ', 'ゆず', 'わらび', 'もみじ', 'しずく', 'まめ', 'くるみ', 'なのは', 'いちご', 'ことり', 'はっか', 'ぽんず', 'すばる', 'かえで', 'らむね', 'ひつじ', 'あんず'];
const texts = ['こんばんは！', '待ってました〜', 'いまの面白かった', 'すごい上手', 'かわいい', '初見です', '今日も来たよ', '最高！ありがとう', 'がんばれー', '神回'];
const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>デモ配信</title><style>
body{margin:0;font-family:system-ui,sans-serif;background:#f3f4f6;color:#222}
header{height:44px;padding:0 20px;display:flex;align-items:center;background:#fff;border-bottom:1px solid #ddd;font-weight:700}
main{display:grid;grid-template-columns:1fr 280px;gap:14px;padding:14px 20px}
.player{position:relative;aspect-ratio:16/9;background:linear-gradient(#8ecbe8 0 62%,#7fb77e 62%);border-radius:8px;overflow:hidden}
.player img{position:absolute;left:50%;top:3%;height:46%;transform:translateX(-50%)}
.player b{position:absolute;left:14px;top:12px;padding:3px 10px;border-radius:4px;background:#c9342c;color:#fff;font-size:14px}
aside{background:#fff;border:1px solid #ddd;border-radius:8px;padding:10px 14px;font-size:14px;line-height:2.1}
a{color:inherit;text-decoration:none}h1{font-size:19px;margin:12px 0}</style>
<header>配信ページ（デモ）</header><main><div><div class="player"><b>LIVE</b><img src="${face}" alt=""></div><h1>今日ものんびり雑談します</h1></div>
<aside>${texts.concat(texts).map((t) => `<div>${t}</div>`).join('')}</aside></main></html>`;
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
await ctx.route(/^https?:\/\//, (r) => (r.request().url() === PAGE ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.abort()));
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const save = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
const now = Date.now();
// 人によって件数に差をつける(順位が付くように)
const mk = (i, at) => { const p = i % 3 ? (i * 7) % people.length : (i * 7) % 8; return { id: `c${i}`, no: i + 1, commentNo: i + 1, text: texts[(i * 3) % 10], userId: String(20000001 + p), nickname: people[p], liveId: LV, capturedAt: at }; };
const rows = Array.from({ length: 160 }, (_, i) => mk(i, now - 330_000 + i * 2000));
const profiles = Object.fromEntries(people.map((n, i) => [String(20000001 + i), { nickname: n, updatedAt: now }]));
await new Promise((r) => setTimeout(r, 1500));
await save({ [`nls_comments_${LV}`]: rows, nls_user_comment_profile_v1: profiles });
const page = await ctx.newPage();
await page.goto(PAGE);
await page.locator('.nlsb-toggle').click();
await page.locator('.nlsb-seating').waitFor();
await page.getByRole('button', { name: /読み上げ: ON/ }).click().catch(() => {});
for (let i = 160; i < 190; i++) {
  rows.push(mk(i, Date.now()));
  await save({ [`nls_comments_${LV}`]: rows });
  await page.waitForTimeout(250);
}
// 声を止めて撮ると PICK UP は名前だけになるので、いちばん新しいコメントの文を入れる(lp-shots-venue.mjs と同じ)
await page.locator('.nlsb-pickup__body').evaluate((el, t) => { el.textContent = t; }, texts[7]);
await page.screenshot({ path: `${out}/inpage.png`, clip: { x: 0, y: 0, width: 1280, height: 744 } });
// POP モード(配信ページの横に出す欄)。sidepanel.html を横の欄の幅で開き、話題・場の空気・順位の所を撮る(来場者数などは作り物の配信では取れない)
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 420, height: 1040 });
await pop.goto(`chrome-extension://${new URL(sw.url()).hostname}/sidepanel.html`);
await page.bringToFront();
await page.waitForTimeout(8000);
await pop.screenshot({ path: `${out}/pop.png`, clip: { x: 6, y: 400, width: 408, height: 508 } });
await ctx.close();
