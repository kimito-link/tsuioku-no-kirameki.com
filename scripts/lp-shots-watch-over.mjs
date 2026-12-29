// LP「見守り機能」の実物画面(コメント一覧の OFF と ON)を、デモの名前で撮る。
// 使い方: xvfb-run -a node scripts/lp-shots-watch-over.mjs <出力フォルダ>。撮った2枚は tsuioku-no-kirameki/images/lp/feature-watch-over-*.webp に縮めて置く。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
import { KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../src/lib/moodPrefs.js';

const ext = path.resolve('extension');
const out = process.argv[2] || 'build/lp-shots';
const LV = 'lv348888888';
fs.mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext('', { ...browserWindow(), viewport: { width: 460, height: 640 }, deviceScaleFactor: 2, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
await ctx.route(/^https?:\/\//, (r) => r.abort());
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const people = ['そらいろ', 'もちもち', 'ほしぞら', 'ゆきだるま', 'ねこまる', 'たけのこ'];
const texts = ['こんばんは！', '下手すぎ', '待ってました〜', 'つまらん', 'いまの面白かった', '最高！ありがとう'];
const now = Date.now();
const rows = texts.map((text, i) => ({ id: `c${i}`, commentNo: String(i + 1), text, liveId: LV, userId: String(20000001 + (i % 6)), nickname: people[i % 6], capturedAt: now - (20 - i) * 1000 }));
await sw.evaluate((o) => chrome.storage.local.set(o), { [`nls_comments_${LV}`]: rows, [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: true });
const page = await ctx.newPage();
await page.goto(`${new URL('.', sw.url()).href}comeview.html?lv=${LV}`);
for (const [name, show, wait] of [['off', true, 'つまらん'], ['on', false, '最高！ありがとう']]) {
  await sw.evaluate((o) => chrome.storage.local.set(o), { [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: show });
  await page.getByText(wait).first().waitFor();
  await page.waitForTimeout(2500);
  const left = await page.evaluate((ts) => ts.filter((t) => document.body.innerText.includes(t)), texts);
  console.log(name, left.join(' / '));
  await page.screenshot({ path: `${out}/watch-over-${name}.png`, clip: { x: 0, y: 86, width: 460, height: 440 } });
}
await ctx.close();
