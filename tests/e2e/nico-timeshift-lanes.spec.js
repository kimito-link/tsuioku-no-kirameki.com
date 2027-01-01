/**
 * ニコ生のタイムシフトで、会場の段が 0 人にならない。
 * (2026-12-30 りんく: 見出しは33人・ギフト480pt なのに、りんく・ギフト・こん太の段が全部 0 人。同じ症状が2回起きた)
 * 起き方は2つ: 横の欄が渡す顔ぶれに人が足りない / 会場を開いた後に届いた順位を、隠れた横の欄が読み直さない。
 */
import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';
import { laneMirrorKeyFor } from '../../src/lib/laneMirrorKey.js';
import { kokenContribStorageKey } from '../../src/lib/kokenContributionRankingApi.js';
import { nicoadContribStorageKey } from '../../src/lib/nicoadContributionRankingApi.js';
import { openInlineVenue } from './venueProbe.js';

const LV = 'lv888888888';
const extension = path.resolve('extension');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const program = { nicoliveProgramId: LV, status: 'ENDED', title: 'タイムシフト', beginTime: 1700000000, endTime: 1700003600, statistics: { watchCount: 100, commentCount: 30 }, supplier: { name: '配信者', pageUrl: 'https://www.nicovideo.jp/user/999999' } };
const PAGE = `<!doctype html><html><head><title>タイムシフト</title></head><body><script id="embedded-data" data-props='${JSON.stringify({ program })}'></script><video width="800" height="450"></video><div class="body" role="rowgroup"><div class="table"></div></div></body></html>`;

// 名前とアイコンのある5人・ID だけの5人・匿名の5人が2件ずつ
const people = [
  ...Array.from({ length: 5 }, (_, i) => ({ userId: `10000${i}`, nickname: `名前${i}`, avatarUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/10/10000${i}.jpg` })),
  ...Array.from({ length: 5 }, (_, i) => ({ userId: `20000${i}`, nickname: '', avatarUrl: '' })),
  ...Array.from({ length: 5 }, (_, i) => ({ userId: `a:timeshift${i}xyz`, nickname: '', avatarUrl: '' }))
];
const comments = [...people, ...people].map((p, i) => ({ ...p, id: `c${i}`, commentNo: String(i + 1), liveId: LV, text: `こんにちは ${i}`, vpos: i * 100, capturedAt: 1700000000000 + i * 1000 }));
const ranking = (/** @type {number} */ from, /** @type {number} */ n) => ({ liveId: LV, lastOk: true, capturedAt: Date.now(), rows: Array.from({ length: n }, (_, i) => ({ rank: i + 1, name: `贈った人${from + i}`, userPageUrl: `https://www.nicovideo.jp/user/${from + i}`, contribution: 480 - i * 100 })) });

/** @param {(o: { context: import('@playwright/test').BrowserContext, sw: import('@playwright/test').Worker, base: string }) => Promise<void>} run */
async function withTimeshift(run) {
  const context = await chromium.launchPersistentContext('', { channel: 'chromium', ...browserWindow(), args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    await context.route(/^https?:/, (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === 'live.nicovideo.jp' && route.request().resourceType() === 'document') return route.fulfill({ contentType: 'text/html', body: PAGE });
      if (/\/20000\d\.jpg/.test(u.pathname)) return route.fulfill({ status: 404, body: '' });
      if (u.hostname.endsWith('nimg.jp')) return route.fulfill({ contentType: 'image/png', body: PNG });
      return route.fulfill({ status: 204, body: '' });
    });
    const sw = context.serviceWorkers().find((w) => w.url().endsWith('/background.js')) || await context.waitForEvent('serviceworker');
    await sw.evaluate((items) => chrome.storage.local.set(items), { [`nls_comments_${LV}`]: comments });
    await run({ context, sw, base: `chrome-extension://${sw.url().split('/')[2]}` });
  } finally { await context.close(); }
}

/** 段ごとの、見えている人数。 @param {import('@playwright/test').Page} page */
const lanes = (page) => page.evaluate(() => Object.fromEntries(['link', 'gift', 'ad', 'konta', 'tanu'].map((name) => [name,
  Array.from(document.querySelectorAll(`.nlsb-venue-lane-stack [data-lane-name="${name}"] .nl-story-userlane-cell`)).filter((c) => c.getBoundingClientRect().width > 0).length])));

/** いま保存されている、横の欄の顔ぶれ。 @param {import('@playwright/test').Worker} sw */
const mirrorOf = (sw) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], laneMirrorKeyFor(LV));

test('横の欄の顔ぶれに人が足りなくても、記録にいる人は段に出る', async () => {
  test.setTimeout(120_000);
  await withTimeshift(async ({ context, sw }) => {
    const watch = await context.newPage();
    await watch.goto(`https://live.nicovideo.jp/watch/${LV}`);
    const cell = { displaySrc: '', title: '匿名', idLine: '', nameLine: '匿名', userId: 'a:timeshift0xyz', recentTexts: [] };
    await sw.evaluate(([key, snap]) => chrome.storage.local.set({ [key]: { ...snap, capturedAt: Date.now() } }), /** @type {const} */ ([laneMirrorKeyFor(LV), { liveId: LV, link: [], gift: [], ad: [], konta: [], tanu: [cell], pickedLength: 999, totalCandidates: 1, contentHash: 'x', writer: 'popup', writerId: 'e2e' }]));
    await openInlineVenue(watch);
    // 名前とアイコンのある5人はりんく段、アイコンを読めなかった5人はこん太段、匿名の5人はたぬ姉段
    await expect.poll(async () => { const { link, konta, tanu } = await lanes(watch); return { link, konta, tanu }; }, { timeout: 40_000 }).toEqual({ link: 5, konta: 5, tanu: 5 });
    // ページの中の横の欄が満員の顔ぶれで書き直していたら、何も確かめていない
    expect((await mirrorOf(sw)).writerId).toBe('e2e');
    await watch.screenshot({ path: '.artifacts/ts-lanes-a.png' });
  });
});

test('会場を開いた後にギフトと広告の順位が届いても、段に出る', async () => {
  test.setTimeout(120_000);
  await withTimeshift(async ({ context, sw, base }) => {
    const watch = await context.newPage();
    await watch.goto(`https://live.nicovideo.jp/watch/${LV}`);
    const pop = await context.newPage();
    await pop.goto(`${base}/popup.html?inline=1&dock=sidepanel&lv=${LV}`);
    await pop.waitForTimeout(6000);
    await openInlineVenue(watch);
    // 会場を開くと横の欄は隠れる。headless は隠れても visible のままなので、隠れた印をここで付ける
    await pop.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await watch.waitForTimeout(8000);
    // 会場が横の欄の顔ぶれを使っている状態で届ける(顔ぶれが無い間は、会場が順位を自分で読む)
    const mirror = await mirrorOf(sw);
    expect(mirror.link.length + mirror.konta.length + mirror.tanu.length).toBe(15);
    expect(Date.now() - mirror.capturedAt).toBeLessThan(120_000);
    const before = await lanes(watch);
    expect(before.link + before.konta + before.tanu).toBe(15);
    expect([before.gift, before.ad]).toEqual([0, 0]);
    await sw.evaluate((items) => chrome.storage.local.set(items), { [kokenContribStorageKey(LV)]: ranking(300001, 3), [nicoadContribStorageKey(LV)]: ranking(400001, 2) });
    await expect.poll(async () => { const n = await lanes(watch); return [n.gift, n.ad]; }, { timeout: 40_000 }).toEqual([3, 2]);
    const after = await mirrorOf(sw);
    expect([after.gift.length, after.ad.length]).toEqual([3, 2]);
    await watch.screenshot({ path: '.artifacts/ts-lanes-b.png' });
  });
});
