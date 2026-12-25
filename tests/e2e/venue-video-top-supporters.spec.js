// venue-video-top-supporters.spec.js — 2026-12-22(りんく「今見ると会場モードにランキングない」):
//   YouTube の動画で、コメントがまだ読めていないうちに会場を開き、あとからコメントが届いても、
//   会場の一番上に「応援者トップ」が出る。低い窓・狭い窓でも上位3人は全部見える。
//   その下・席の上に、場の空気のゲージが1行で出て針が隠れない(「ゲージもうえのほうがいいよね」)。
//   横の欄は開かない(りんくの画面と同じ)。本物の YouTube には繋がない(ページは route で返す)。
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const SHOTS = process.env.VENUE_TOP_SHOTS || '';
const VID = 'kKl0E22tU78';
const thread = fs.readFileSync(path.resolve(__dirname, '../../src/lib/youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8');
/** [名前, いいね, コメント数]。順位は コメント数 → もらった反応 */
const PEOPLE = [
  ['aozora', 2, 1], ['bunko', 1, 1], ['chika', 9, 1], ['daichi', 15, 1], ['emiri', 4, 1], ['fuyuki', 3, 1],
  ['ginga', 6, 1], ['hinata', 2, 3], ['itsuki', 5, 1], ['junko', 7, 1], ['kaede', 8, 1], ['minato', 1, 1]
];
const WANT_TOP3 = ['hinata', 'daichi', 'chika'];
const SIZES = [[1280, 900], [1280, 620], [560, 800]];

const player = {
  videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '32132', lengthSeconds: '754' },
  microformat: { playerMicroformatRenderer: { likeCount: '755', publishDate: '2026-12-19T05:00:00-08:00' } }
};
const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト - YouTube</title></head><body>
<h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>
<div id="comments"></div>
</body></html>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      deviceScaleFactor: SHOTS ? 2 : 1,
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

test('動画の会場は、コメントがあとから届いても一番上に応援者トップを出し、低い窓でも上位3人とゲージが見える', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/https:\/\/www\.youtube\.com\/.*/, (route) => (
    route.request().resourceType() === 'document'
      ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml })
      : route.fulfill({ status: 204, body: '' })
  ));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const open = page.locator('button', { hasText: '会場モード' }).first();
  await expect(open).toBeVisible({ timeout: 30_000 });
  await open.click();
  // 会場が最初の集計を終えて(0人)から、コメントが届く
  await expect(page.locator('.nlsb-vgrid-caption')).not.toBeEmpty({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await page.evaluate(({ html, people }) => {
    const box = document.getElementById('comments');
    let n = 0;
    for (const [name, likes, count] of people) {
      for (let i = 0; i < count; i += 1) {
        n += 1;
        const host = document.createElement('div');
        host.innerHTML = html.replaceAll('HikakinTV', name).replaceAll('4597', String(likes)).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-puwlZl4Aa${String(n).padStart(4, '0')}`);
        const el = host.firstElementChild;
        el.querySelector('#replies')?.remove();
        el.querySelector('#author-comment-badge')?.replaceChildren();
        el.querySelector('.channel-owner')?.classList.remove('channel-owner'); // 複製元は投稿者本人
        el.querySelector('#pinned-comment-badge')?.replaceChildren();
        el.querySelector('ytd-comment-view-model')?.removeAttribute('pinned');
        for (const img of el.querySelectorAll('img')) img.removeAttribute('src');
        el.querySelector('#vote-count-middle').textContent = String(likes);
        el.querySelector('#content-text').textContent = `${name} のコメント ${i + 1}`;
        box.append(el);
      }
    }
  }, { html: thread, people: PEOPLE });
  await expect.poll(() => page.locator('.nlsb-vgrid-unit').count(), { timeout: 30_000 }).toBeGreaterThan(5);

  const cells = page.locator('.nlsb-topbar-cell');
  await expect.poll(() => cells.count(), { timeout: 8000 }).toBe(8);
  const names = await cells.evaluateAll((els) => els.map((el) => el.textContent || ''));
  for (let i = 0; i < 3; i += 1) expect(names[i]).toContain(WANT_TOP3[i]);

  // アイコンが無い人の顔は、席でも応援者トップでも同じ丸(名前の頭文字)
  const faces = (/** @type {string} */ sel) => page.locator(sel).evaluateAll((els) => els.map((el) => [
    /@?([a-z]+)/.exec(el.textContent)?.[1], decodeURIComponent(el.querySelector('img.nl-story-userlane-avatar')?.src || '')
  ]));
  await expect.poll(async () => (await faces('.nlsb-vgrid-unit .nl-story-userlane-cell')).filter(([, src]) => src.includes('<text')).length, { timeout: 8000 }).toBe(PEOPLE.length);
  const seatFaces = Object.fromEntries(await faces('.nlsb-vgrid-unit .nl-story-userlane-cell'));
  expect(new Set(Object.values(seatFaces)).size, '人ごとに違う丸').toBe(PEOPLE.length);
  for (const [name, src] of await faces('.nlsb-topbar-cell')) expect(src, `${name} の応援者トップの顔`).toBe(seatFaces[name]);

  // 2026-12-25 りんく決定(「POP とか会場に影響力ranking」): 帯の「影響力」で、フォロワー・登録者の多い順に入れ替わる。
  //   人数の無い人は入れない。人数があとから届いても並び直る。「応援者トップ」に戻すと元の並び
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const setCounts = (/** @type {Record<string, number>} */ counts) => sw.evaluate(async (c) => {
    const key = 'nls_influence_v1';
    const cur = (await chrome.storage.local.get(key))[key] || {};
    const at = Date.now();
    for (const [name, count] of Object.entries(c)) cur[`yt:@${name}`] = { count, at };
    await chrome.storage.local.set({ [key]: cur });
  }, counts);
  const topNames = () => cells.evaluateAll((els) => els.map((el) => /([a-z]+)/.exec(el.querySelector('.nl-story-userlane-name, [class*="name"]')?.textContent || el.textContent || '')?.[1]));
  await setCounts({ minato: 52_000, bunko: 300 });
  await page.locator('.nlsb-topbar-mode[data-mode="influence"]').click();
  await expect.poll(topNames, { timeout: 10_000 }).toEqual(['minato', 'bunko']);
  await expect(cells.first().locator('.nl-influence-tag')).toHaveText('5.2万');
  await setCounts({ kaede: 1_200 });
  await expect.poll(topNames, { timeout: 10_000 }).toEqual(['minato', 'kaede', 'bunko']);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, 'venue-top-influence.png') });
  }
  await page.locator('.nlsb-topbar-mode[data-mode="support"]').click();
  await expect.poll(topNames, { timeout: 8000 }).toEqual(expect.arrayContaining(WANT_TOP3));
  expect((await topNames()).slice(0, 3)).toEqual(WANT_TOP3);

  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `venue-top-${width}x${height}.png`) });
    }
    const seen = await page.evaluate(() => {
      const list = document.querySelector('.nlsb-topbar-list').getBoundingClientRect();
      const full = (el, box) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      };
      const seats = document.querySelector('.nlsb-seats').getBoundingClientRect();
      return {
        title: document.querySelector('.nlsb-title').textContent,
        top: Array.from(document.querySelectorAll('.nlsb-topbar-cell')).slice(0, 3).filter((el) => full(el, list)).length,
        gauge: (() => {
          const g = document.querySelector('.nlsb-bar > .nlsb-atm');
          const needle = g?.querySelector('.nlsb-atm__needle')?.getBoundingClientRect();
          if (!needle) return 'ゲージが無い';
          const r = g.getBoundingClientRect();
          if (r.bottom > document.querySelector('.nlsb-toprow').getBoundingClientRect().top + 1) return '応援者トップの上に無い';
          if (r.height > 34) return `1行でない(${Math.round(r.height)}px)`;
          const hit = document.elementFromPoint(needle.left + needle.width / 2, needle.top + needle.height / 2);
          return hit?.classList.contains('nlsb-atm__needle') ? 'ok' : `針の上に ${hit?.className} がある`;
        })(),
        seats: Array.from(document.querySelectorAll('.nlsb-vgrid-unit')).filter((el) => full(el, seats)).length
      };
    });
    expect(seen.title).toBe('会場参加者 12人');
    expect(seen.top, `${width}x${height} で全部見えている上位3人`).toBe(3);
    expect(seen.gauge, `${width}x${height} のポジティブ・ネガティブのゲージ`).toBe('ok');
    expect(seen.seats, `${width}x${height} で全部見えている席`).toBeGreaterThan(0);
  }
});
