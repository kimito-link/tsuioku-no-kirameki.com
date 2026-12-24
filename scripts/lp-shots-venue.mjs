// LP「できること」の実物画面(会場: 声の選択・影響力の数字・PICK UP 最大)を、デモの名前で撮る。
// 使い方: npm run build のあと xvfb-run -a node scripts/lp-shots-venue.mjs <出力フォルダ>(拡張は画面ありでしか載らない)。
// 外へはつながない(VOICEVOX の声の一覧だけ作り物を返す)。撮った画像は tsuioku-no-kirameki/images/lp/feature-*.webp に縮めて置く。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
const ext = path.resolve('extension');
const LV = 'lv348888888';
const out = process.argv[2] || 'build/lp-shots';
fs.mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', { ...browserWindow(), viewport:{width:1280,height:800}, args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`] });
const speakers = [['ずんだもん',3],['四国めたん',2],['春日部つむぎ',8],['雨晴はう',10],['玄野武宏',11]].map(([name,id])=>({name,speaker_uuid:'u'+id,styles:[{name:'ノーマル',id}],version:'0.0.0'}));
await ctx.route(/^https?:\/\//, r => {
  const u = r.request().url();
  if (u.includes('127.0.0.1:50021/speakers')) return r.fulfill({ contentType:'application/json', body: JSON.stringify(speakers) });
  if (u.includes('127.0.0.1:50021/version')) return r.fulfill({ contentType:'application/json', body: '"0.25.0"' });
  return r.abort();
});
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).hostname;
const people = ['そらいろ','もちもち','ほしぞら','ゆきだるま','ねこまる','たけのこ','みかん','くもり','さくら','こはる','あおば','ひなた'];
const texts = ['こんばんは！','待ってました〜','いまの面白かった','すごい上手','かわいい','888888','初見です','今日も来たよ','最高！ありがとう','がんばれー','神回','つまらん','下手すぎ','おつかれさま'];
const now = Date.now();
const mk = (i, t0) => { const p = (i * 5) % people.length; const k = (i * 7) % texts.length; return { id:`c${i}`, no:i+1, commentNo:i+1, text:texts[k], userId:String(20000001+p), nickname:people[p], liveId:LV, capturedAt:t0 }; };
const rows = Array.from({length:60},(_,i)=>mk(i, now-120_000+i*1500));
const gifts = [['20000001','そらいろ',500],['20000003','ほしぞら',300],['20000001','そらいろ',200],['20000006','たけのこ',100],['20000009','さくら',50]].map(([u,n,pt],i)=>({userId:u,nickname:n,itemId:'g'+i,itemName:'くす玉',point:pt,message:'',contributionRank:null,capturedAt:now-60_000+i*1000}));
const infl = { 'nico:20000001': { count: 12400, at: now }, 'nico:20000003': { count: 3800, at: now }, 'nico:20000006': { count: 152000, at: now }, 'nico:20000002': { count: 860, at: now } };
await sw.evaluate(async (o)=>{await chrome.storage.local.set(o);},{[`nls_comments_${LV}`]:rows,[`nls_gift_events_${LV}`]:gifts,nls_influence_v1:infl});
const page = await ctx.newPage();
await page.goto(`chrome-extension://${id}/venue.html?lv=${LV}`);
await page.waitForTimeout(5000);
for (let i = 60; i < 90; i++) {
  rows.push(mk(i, Date.now()));
  await sw.evaluate(async (o)=>{await chrome.storage.local.set(o);},{[`nls_comments_${LV}`]:rows});
  await page.waitForTimeout(250);
}
await page.waitForTimeout(3000);
await page.screenshot({path:`${out}/venue.png`});
await page.locator('.nl-story-userlane-cell', { hasText: 'そらいろ' }).first().click();
await page.waitForTimeout(1500);
await page.screenshot({path:`${out}/venue-panel.png`});
const sel = page.locator('.nlsb-speech-panel select').first();
try { const opts = await sel.locator('option').allTextContents(); console.log('opts', opts.join('|')); const z = opts.find((o)=>/ずんだもん/.test(o)); if (z) await sel.selectOption({ label: z }); } catch (e) { console.log('sel ng', e.message.slice(0,80)); }
await page.waitForTimeout(800);
const panel = page.locator('.nlsb-speech-panel').first();
try { await panel.screenshot({path:`${out}/voice-panel.png`}); } catch (e) { console.log('panel ng', e.message.slice(0,80)); }
await page.locator('.nlsb-speech-panel button[aria-label*="閉"], .nlsb-speech-panel .nlsb-close, .nlsb-speech-panel button:has-text("×")').first().click().catch(()=>{});
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/seats.png`, clip: { x: 38, y: 324, width: 1204, height: 300 } });
await page.evaluate(() => {
  const el = document.querySelector('.nlsb-pickup');
  if (!el) return;
  el.removeAttribute('data-empty');
  el.dataset.nlPickupKey = 'lp-shot';
  el.querySelector('.nlsb-pickup__body').textContent = 'いつも見てます！今日の歌、最高でした';
  window.dispatchEvent(new Event('resize'));
});
await page.waitForTimeout(500);
await page.getByRole('button', { name: '最大' }).click().catch((e)=>console.log('max ng', e.message.slice(0,60)));
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/pickup-max.png` });
await ctx.close();
