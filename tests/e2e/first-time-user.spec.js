// 初めて使う人の道すじ(2026-12-24)。はじめにページの「同意して始める」を押さずに配信を開いた人は、
// 記録が始まっていないことも始め方も配信ページでは分からなかった。ニコ生と動画ページの両方で見る。
import { test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

/** 新しく入れて、まだ同意していない状態にする */
async function beginPending(context) {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await expect.poll(() => sw.evaluate(() => Boolean(globalThis.__nlsRecordingConsent))).toBe(true);
  await sw.evaluate(() => globalThis.__nlsRecordingConsent.begin());
  return sw;
}

const PAGES = [
  { name: 'ニコ生', url: MOCK_WATCH, prepare: async () => {} },
  { name: '動画', url: `https://www.youtube.com/watch?v=${VID}`, prepare: (context) => routeDemoVideo(context) }
];

for (const { name, url, prepare } of PAGES) {
  test(`${name}: 同意の前は配信ページに説明が出て、その場で始められる`, async ({ context }) => {
    await prepare(context);
    const sw = await beginPending(context);
    const page = await context.newPage();
    await page.goto(url);
    const hint = page.locator('#nlsb-first-hint');
    await expect(hint.getByRole('heading', { name: '記録を始める前に' })).toBeVisible({ timeout: 30_000 });
    await expect(hint).not.toContainText('記録しています');
    await hint.getByRole('button', { name: '同意して始める' }).click();
    await expect(hint).toContainText('応援コメントを記録しています');
    await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('nls_recording_enabled')).nls_recording_enabled)).toBe(true);
  });

  test(`${name}: 説明を閉じても、会場に「同意して始める」が見えている`, async ({ context }) => {
    await prepare(context);
    await beginPending(context);
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    const hint = page.locator('#nlsb-first-hint');
    await hint.getByRole('button', { name: '閉じる' }).click({ timeout: 30_000 });
    await page.reload();
    await openInlineVenue(page);
    const agree = page.locator('.nlsb-empty-message').getByRole('button', { name: '同意して始める' });
    await expect(agree).toBeInViewport({ ratio: 1 });
    await expect(hint).toHaveCount(0);
    await agree.click();
    await expect(page.locator('.nlsb-empty-message .nlsb-consent')).toBeHidden();
  });
}

test('コメント一覧で、読めない顔だけが代わりの顔になる', async ({ context }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await context.route(/nimg\.jp|nicovideo\.jp/, (r) => r.fulfill({ status: 404, body: '' }));
  await context.route(/20000001\.jpg/, (r) => r.fulfill({ contentType: 'image/png', body: png }));
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({
    nls_comments_lv888888888: [1, 2, 3].map((n) => ({ id: `c${n}`, commentNo: String(n), text: `こんばんは${n}`, liveId: 'lv888888888', userId: String(20000000 + n), nickname: `ひと${n}`, avatarUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/2000/${20000000 + n}.jpg`, capturedAt: Date.now() - n * 1000 }))
  }));
  const page = await context.newPage();
  await page.goto(`${new URL('.', sw.url()).href}comeview.html?lv=lv888888888`);
  const faces = page.locator('#cvList img.nl-tl-row__avatar');
  await expect(faces).toHaveCount(3);
  await expect.poll(() => faces.evaluateAll((els) => els.filter((el) => el.complete && el.naturalWidth > 0).length)).toBe(3);
  await expect(page.locator('#cvList img[src$="/20000001.jpg"]'), '読める顔は本人のまま').toHaveCount(1);
});

test('初回の案内は、低い窓でも画面からはみ出さず、中を送れば同意のボタンを押せる', async ({ context }) => {
  await routeDemoVideo(context);
  await beginPending(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 260, height: 300 });
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const hint = page.locator('#nlsb-first-hint');
  await expect(hint.getByRole('heading', { name: '記録を始める前に' })).toBeAttached({ timeout: 30_000 });
  const box = await hint.boundingBox();
  expect(box && box.y >= 0 && box.x >= 0 && box.y + box.height <= 300, JSON.stringify(box)).toBe(true);
  await expect(hint.getByRole('button', { name: '閉じる' })).toBeInViewport();
  await hint.getByRole('button', { name: '同意して始める' }).click();
  await expect(hint).toContainText('記録しています');
});
