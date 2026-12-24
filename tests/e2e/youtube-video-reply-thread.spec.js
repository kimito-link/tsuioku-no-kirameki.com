// youtube-video-reply-thread.spec.js — 2026-12-09(りんく「返信の場合、最新順じゃなくてぶらさげるべき」「本人のサムネ・アカウント情報も」):
//   YouTube の通常動画(実ページの DOM kKl0E22tU78 の写し)で、拡張を読み込んだ本物の Chromium の画面を見る。
//   1) 横の欄の会場: 返信だけの人(KviBaba)は単独の行にならず、親(HikakinTV)の行の下に顔・@ハンドルつきで出る
//   2) 人ごとの欄: 見出しに本人の顔と ✓、返信は「詳しく」を開かなくても見える
//   3) 視聴ページの会場: 同じく返信だけの人の席が無く、親の吹き出しの下に返した人の顔が出る
//   本物の YouTube には繋がない(ページは route で返す)。
import { expectInfluenceFacesShown } from './influenceFaces.js';
import { test as base, chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const FIX = path.resolve(__dirname, '../../src/lib/youtube/fixtures/real-dom');
const SHOTS = process.env.REPLY_THREAD_SHOTS || '';
const VID = 'kKl0E22tU78';
const threads =
  fs.readFileSync(path.join(FIX, 'kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8') +
  fs.readFileSync(path.join(FIX, 'kKl0E22tU78-thread-kvibaba.slim.html'), 'utf8');

const player = {
  videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '6781234', lengthSeconds: '754' },
  microformat: { playerMicroformatRenderer: { likeCount: '12345', publishDate: '2026-11-13T05:00:00-08:00' } },
};
const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト - YouTube</title></head><body>
<h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>
<script>var ytcfg = { set() {} }; ytcfg.set({"INNERTUBE_API_KEY":"test-key","INNERTUBE_CONTEXT_CLIENT_VERSION":"2.20261201.00.00"});</script>
<script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>
<div id="comments">${threads}</div>
</body></html>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    // content script は headless では載らない(playwright.config と同じ)。CI は xvfb の仮想画面
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://') && w.url().includes('/background'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** @param {import('@playwright/test').Page | import('@playwright/test').Locator} p @param {string} name */
async function shot(p, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: path.join(SHOTS, name) }).catch(() => {});
}

test('返信は親の下に、返した人の顔・@ハンドル・✓つきで出る(横の欄・人ごとの欄・会場)', async ({ context }) => {
  await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
    // コメントした人の登録者数(本物と同じ resolve_url → browse の形)。HikakinTV だけ数があり、KviBaba はページに出ていない人
    const u = new URL(route.request().url());
    const json = (/** @type {any} */ body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const ucOf = (/** @type {string} */ handle) => `UC${handle.replace(/[^A-Za-z0-9]/g, '').padEnd(22, 'x').slice(0, 22)}`;
    if (u.pathname === '/youtubei/v1/navigation/resolve_url') {
      const handle = /youtube\.com\/(@[^"?/]+)/.exec(route.request().postData() || '')?.[1] || '';
      return json(handle ? { endpoint: { browseEndpoint: { browseId: ucOf(decodeURIComponent(handle)) } } } : {});
    }
    if (u.pathname === '/youtubei/v1/browse') {
      const browseId = String(JSON.parse(route.request().postData() || '{}').browseId || '');
      const rows = browseId === ucOf('@HikakinTV') ? [{ metadataParts: [{ text: { content: 'チャンネル登録者数 1960万人' } }] }] : [];
      return json({ metadata: { channelMetadataRenderer: { externalId: browseId } }, header: { pageHeaderRenderer: { content: { pageHeaderViewModel: { metadata: { contentMetadataViewModel: { metadataRows: rows } } } } } } });
    }
    if (route.request().resourceType() !== 'document') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml });
  });
  // 顔の画像も外へ取りに行かない。取れないと頭文字の丸に替わり、読み込みの速さしだいで落ちる
  await context.route(/https:\/\/yt3\.(ggpht|googleusercontent)\.com\/.*/, (route) => route.fulfill({
    status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#888"/></svg>'
  }));
  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await expect.poll(async () => (await sw.evaluate(async () => (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1?.videoId || '')), { timeout: 30_000 }).toBe(VID);

  // 1) 横の欄の会場
  await page.bringToFront();
  const ext = await context.newPage();
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await ext.reload();
  await expect.poll(() => ext.locator('.nlsb-nvv__seat').count(), { timeout: 30_000 }).toBeGreaterThan(0);
  const seats = await ext.locator('.nlsb-nvv__seat').evaluateAll((els) => els.map((el) => ({
    name: el.querySelector('.nlsb-nvv__name')?.textContent || '',
    reply: el.querySelector('.nlsb-nvv__reply')?.textContent || '',
    replyImg: el.querySelector('.nlsb-nvv__reply img.nl-reply-author__face')?.getAttribute('src') || '',
    more: el.querySelector('.nlsb-nvv__reply--more')?.textContent || '',
  })));
  expect(seats.some((s) => /KviBaba/.test(s.name))).toBe(false);
  const hk = seats.find((s) => /HikakinTV/.test(s.name));
  expect(hk?.reply).toContain('@KviBaba');
  expect(hk?.reply).toContain('ヒカキンさん、皆さん');
  expect(hk?.replyImg).toMatch(/^https:\/\//);
  // 返信 54 件のうち書いた行は1つ=残りは 53 件(書いた行の数だけ引く・会場と同じ数え方)
  expect(hk?.more).toContain('ほか 53 件');
  await shot(ext.locator('.nlsb-nvv').first(), 'b-panel.png');
  await expectInfluenceFacesShown(ext, expect, { label: 'YouTube 動画' });

  // 2) 人ごとの欄(HikakinTV の顔を押す)
  await ext.locator('.nl-story-userlane-cell[data-user-key^="u:"]', { hasText: 'HikakinTV' }).first().click();
  const head = ext.locator('.nlsb-person-detail__name--head');
  await expect(head).toContainText('@HikakinTV');
  await expect(head).toContainText('✓');
  const line = ext.locator('.nlsb-person-detail__reply-line').first();
  await expect(line).toBeVisible();
  await expect(line).toContainText('@KviBaba');
  await shot(ext.locator('.nlsb-person-detail').first(), 'c-person.png');

  // 3) 視聴ページの会場(🏟 会場モード)
  await page.bringToFront();
  const open = page.locator('button', { hasText: '会場モード' }).first();
  await expect(open).toBeVisible({ timeout: 30_000 });
  await open.click();
  await expect.poll(() => page.locator('.nlsb-vgrid-unit').count(), { timeout: 30_000 }).toBeGreaterThan(0);
  const units = await page.locator('.nlsb-vgrid-unit').evaluateAll((els) => els.map((el) => ({
    name: el.getAttribute('data-vgrid-name') || '',
    reply: el.querySelector('.nlsb-vgrid-reply')?.textContent || '',
    more: el.querySelector('.nlsb-vgrid-replies-more')?.textContent || '',
  })));
  expect(units.some((u) => /KviBaba/.test(u.name))).toBe(false);
  const hkUnit = units.find((u) => /HikakinTV/.test(u.name));
  expect(hkUnit?.reply).toContain('@KviBaba');
  expect(hkUnit?.more).toContain('ほか 53 件');
  const unitEl = page.locator('.nlsb-vgrid-unit', { has: page.locator('.nlsb-vgrid-reply') }).first();
  await unitEl.scrollIntoViewIfNeeded();
  // 2026-12-19(りんく「サムネだしてちゃんと会場モードみたいにそのアカウントにとべるように」):
  //   返信した人の顔は見分けられる大きさで、押すと名前と同じその人のアカウントへ
  const face = await unitEl.locator('.nlsb-vgrid-reply').first().evaluate((line) => {
    const img = line.querySelector('.nl-reply-author__face');
    const r = img ? img.getBoundingClientRect() : null;
    return {
      w: r ? Math.round(r.width) : 0,
      faceHref: img?.closest('a')?.getAttribute('href') || '',
      nameHref: line.querySelector('a.nl-reply-author__name')?.getAttribute('href') || '',
    };
  });
  expect(face.w).toBeGreaterThanOrEqual(26);
  expect(face.faceHref).toMatch(/^https:\/\/www\.youtube\.com\//);
  expect(face.faceHref).toBe(face.nameHref);
  await shot(unitEl, 'a-venue.png');

  // 2026-12-24(会社PC の実ページで動画の席 14 人に札が無かった): 席を描いたあとに届いた人数も席の札に出る。
  //   ライブの席の描き直しが動画の席の控えを捨てていたので、描き直しの間を空けてから人数を書き換える
  await page.waitForTimeout(3000);
  await sw.evaluate(async () => {
    const key = 'nls_influence_v1';
    const cur = (await chrome.storage.local.get(key))[key] || {};
    const at = Date.now();
    await chrome.storage.local.set({ [key]: { ...cur, 'yt:@hikakintv': { count: 7777, at }, 'yt:UCHikakinTVxxxxxxxxxxxxx': { count: 7777, at } } });
  });
  const hkTag = page.locator('.nlsb-vgrid-unit[data-vgrid-name*="HikakinTV"] .nl-influence-tag').first();
  await expect(hkTag).toHaveText('7777', { timeout: 10_000 });
  // 2026-12-25(会社PC の実ページで POP の動画の欄だけ札が9人抜けた): 横の欄の会場の席も、あとから届いた人数で札が変わる
  const panelSeat = ext.locator('.nlsb-nvv__seat', { hasText: 'HikakinTV' }).first();
  await expect(panelSeat.locator('.nl-tl-influence').first()).toHaveText('7777', { timeout: 10_000 });
});
