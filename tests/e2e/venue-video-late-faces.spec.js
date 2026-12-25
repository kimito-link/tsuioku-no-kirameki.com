// 動画の会場で、本人のアイコンがあるのに頭文字の丸のまま残る席が無いことを確かめる(2026-12-25 本物の YouTube 動画で295枚中13人)。
//   あとからアイコンが届いた人と、1回目だけ画像が読めなかった人。本物の YouTube には繋がない(ページと画像は route で返す)。
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const SHOTS = process.env.VENUE_FACE_SHOTS || '';
const VID = 'kKl0E22tU78';
const thread = fs.readFileSync(path.resolve(__dirname, '../../src/lib/youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8');
const EARLY = ['aozora', 'bunko', 'chika', 'daichi'];
const LATER = ['emiri', 'fuyuki', 'ginga'];
const FAILS_ONCE = 'daichi';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト - YouTube</title></head><body>
<h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '100', lengthSeconds: '754' } })};</script>
<div id="comments"></div>
</body></html>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  }
});

/** 動画のページを開いて、コメントを足す関数と、席の顔を読む関数を返す @param {import('@playwright/test').BrowserContext} context @param {() => boolean} isBusy */
async function openVideo(context, isBusy) {
  await context.route(/https:\/\/www\.youtube\.com\/.*/, (route) => (
    route.request().resourceType() === 'document'
      ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml })
      : route.fulfill({ status: 204, body: '' })
  ));
  await context.route(/https:\/\/yt3\.ggpht\.com\/.*/, (route) => {
    return isBusy() && route.request().url().includes(FAILS_ONCE)
      ? route.fulfill({ status: 429, body: '' })
      : route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const add = (/** @type {string[]} */ names, /** @type {string[]} */ withIcon) => page.evaluate(({ html, people, icons }) => {
    for (const name of people) {
      const host = document.createElement('div');
      host.innerHTML = html.replaceAll('HikakinTV', name).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-${name}`);
      const el = host.firstElementChild;
      el.querySelector('#replies')?.remove();
      el.querySelector('#author-comment-badge')?.replaceChildren();
      el.querySelector('.channel-owner')?.classList.remove('channel-owner');
      el.querySelector('#pinned-comment-badge')?.replaceChildren();
      el.querySelector('ytd-comment-view-model')?.removeAttribute('pinned');
      for (const img of el.querySelectorAll('img')) {
        img.dataset.who = name;
        if (icons.includes(name)) img.src = `https://yt3.ggpht.com/face-${name}=s88`;
        else img.removeAttribute('src');
      }
      el.querySelector('#content-text').textContent = `${name} のコメント`;
      document.getElementById('comments').append(el);
    }
  }, { html: thread, people: names, icons: withIcon });
  /** 席の人 → 本人のアイコンが出ているか */
  const faces = () => page.locator('.nlsb-vgrid-unit').evaluateAll((els) => Object.fromEntries(els.map((el) => [
    /@?([a-z]+)/.exec(el.querySelector('.nl-story-userlane-cell').textContent)?.[1],
    el.querySelector('img.nl-story-userlane-avatar')?.src.startsWith('https://yt3.ggpht.com/') === true
  ])));
  const showAllIcons = () => page.evaluate(() => {
    for (const img of document.querySelectorAll('#comments img[data-who]:not([src])')) img.src = `https://yt3.ggpht.com/face-${img.dataset.who}=s88`;
  });
  return { page, add, faces, showAllIcons };
}

test('動画の会場: アイコンがあとから届いた人も、1回目に読めなかった人も、本人のアイコンになる', async ({ context }) => {
  test.setTimeout(150_000);
  let busy = true;
  const { page, add, faces, showAllIcons } = await openVideo(context, () => busy);
  await add(EARLY, [FAILS_ONCE]);
  await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
  await expect.poll(async () => Object.keys(await faces()).length, { timeout: 30_000 }).toBe(EARLY.length);
  expect(await faces()).toEqual({ aozora: false, bunko: false, chika: false, daichi: false });
  busy = false;

  // 続きのコメントと一緒に、先にいた人のアイコンも届く
  await showAllIcons();
  await add(LATER, LATER);
  const everyone = Object.fromEntries([...EARLY, ...LATER].map((n) => [n, true]));
  await expect.poll(faces, { timeout: 20_000 }).toEqual({ ...everyone, [FAILS_ONCE]: expect.any(Boolean) });
  await expect.poll(faces, { timeout: 60_000 }).toEqual(everyone);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'late-faces.png') });
});

// 80 人を超えると、席の顔はカードでなく記録の箱から出る。箱に先に入った行へ、あとから届いたアイコンが書き足されること
test('動画の会場: 80人を超えても、アイコンがあとから届いた人は本人のアイコンになる', async ({ context }) => {
  test.setTimeout(150_000);
  const { page, add, faces, showAllIcons } = await openVideo(context, () => false);
  // @ を外した名前が16文字以上だと、ニコ生のタイムシフトの匿名 ID と同じ形になる(本物の動画で1,096人中277人が丸のままだった)
  const crowd = Array.from({ length: 90 }, (_, i) => `octopusenthusiast${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`);
  await add(crowd, []);
  await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
  await expect.poll(async () => Object.keys(await faces()).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(60);
  expect(Object.values(await faces()).filter(Boolean)).toHaveLength(0);

  // 人数は同じまま、顔だけ届く
  await showAllIcons();
  await expect.poll(async () => Object.values(await faces()).filter((real) => !real).length, { timeout: 60_000 }).toBe(0);

  // 名前のある人のカードに、ニコ生の匿名の人の呼び名(匿名7688 など)を出さない
  await page.locator('.nlsb-vgrid-unit .nl-story-userlane-cell').first().hover();
  const card = page.locator('.nlsb-hover-card--open');
  await expect(card.locator('.nlsb-hover-card__name')).toContainText('octopusenthusiast', { timeout: 10_000 });
  await expect(card).not.toContainText('匿名');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'late-faces-crowd.png') });
});
