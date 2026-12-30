// youtube-replay-to-live.spec.js — 録画のページから同じタブでライブへ移ったとき、横の欄が動画の形のまま残らず、
//   ライブの数(同時視聴者数)と送信欄が出る。以前は「いまライブか」を別の名前の鍵で読んでいて、ほぼ空の欄になっていた。
//   本物の YouTube には繋がない(ページは route で返す)。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const REPLAY = 'ARCHIVExxxx';
const LIVE = 'LIVExxxxxxx';
/** 配信中に記録し、そのあと終わった配信。endedIds に入れると録画のページになる */
const WATCHED = 'WATCHEDxxxx';
const CHAT_ROWS = 12;
const endedIds = new Set([REPLAY]);
const onAir = (id) => !endedIds.has(id);

const initial = (id) => ({
  currentVideoEndpoint: { watchEndpoint: { videoId: id } },
  contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ videoPrimaryInfoRenderer: { viewCount: {
    videoViewCountRenderer: onAir(id)
      ? { originalViewCount: '4321', viewCount: { simpleText: '4,321 人が視聴中' }, isLive: true }
      : { viewCount: { simpleText: '98,765 回視聴' } },
  } } }] } } } },
});
const player = (id) => ({
  videoDetails: { videoId: id, isLive: onAir(id), isLiveContent: true, viewCount: '98765', lengthSeconds: onAir(id) ? '0' : '7540' },
  microformat: { playerMicroformatRenderer: { liveBroadcastDetails: {
    isLiveNow: onAir(id),
    startTimestamp: '2026-12-22T05:00:00+00:00',
    ...(onAir(id) ? {} : { endTimestamp: '2026-12-22T07:00:00+00:00' }),
  } } },
});
const pageHtml = (id) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${id}"><title>テスト - YouTube</title></head><body>
<ytd-watch-flexy video-id="${id}"></ytd-watch-flexy><h1>テスト</h1>${id === WATCHED && onAir(id) ? `<iframe id="chatframe" src="/live_chat?v=${id}"></iframe>` : ''}
<script>var ytInitialData = ${JSON.stringify(initial(id))}; var ytInitialPlayerResponse = ${JSON.stringify(player(id))};</script>
</body></html>`;
const chatHtml = `<!doctype html><meta charset="utf-8"><title>チャット</title>
<yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>
<script>setTimeout(() => {
  for (let i = 0; i < ${CHAT_ROWS}; i += 1) {
    const row = document.createElement('yt-live-chat-text-message-renderer');
    row.id = 'chat-' + i;
    row.innerHTML = '<span id="author-name">@人' + i + '</span><span id="message">コメント' + i + '</span>';
    document.getElementById('items').append(row);
  }
}, 500);</script>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** 録画を開き、横の欄が動画の形になるまで待つ @param {import('@playwright/test').BrowserContext} context */
async function openReplayWithPanel(context) {
  await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
    const url = new URL(route.request().url());
    const id = url.searchParams.get('v');
    if (route.request().resourceType() !== 'document' || !id) {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: url.pathname === '/live_chat' ? chatHtml : pageHtml(id) });
  });
  const isWorker = (w) => w.url().startsWith('chrome-extension://') && w.url().includes('/background');
  const sw = context.serviceWorkers().find(isWorker) || (await context.waitForEvent('serviceworker', { predicate: isWorker, timeout: 60_000 }));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${REPLAY}`);
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  await expect(panel.locator('html')).toHaveAttribute('data-nl-video-watch', '1', { timeout: 30_000 });
  // 動画のコメント欄へ書けるので、発言欄を出す。75文字の上限はニコ生とニコニコ動画だけ
  await expect(panel.locator('#commentInput')).toBeVisible();
  await expect(panel.locator('#commentInput')).not.toHaveAttribute('maxlength');
  return { page, panel };
}

/** @param {import('@playwright/test').Page} panel */
async function expectLivePanel(panel) {
  await expect(panel.locator('html')).not.toHaveAttribute('data-nl-video-watch', '1', { timeout: 15_000 });
  await expect(panel.locator('#watchConcurrentCard')).toContainText('4,321', { timeout: 15_000 });
  await expect(panel.locator('#watchConcurrentCard')).toBeVisible();
  await expect(panel.locator('#postCommentBtn')).toBeVisible();
}

test.describe('YouTube の録画からライブへ移る', () => {
  test('ページを開き直して移ると、横の欄がライブの形になる', async ({ context }) => {
    const { page, panel } = await openReplayWithPanel(context);
    await page.goto(`https://www.youtube.com/watch?v=${LIVE}`);
    await expectLivePanel(panel);
  });

  test('ページを読み直さずに移っても、横の欄がライブの形になる', async ({ context }) => {
    const { page, panel } = await openReplayWithPanel(context);
    await page.evaluate(({ id, response }) => {
      history.pushState(null, '', `/watch?v=${id}`);
      document.querySelector('ytd-watch-flexy')?.setAttribute('video-id', id);
      document.querySelector('link[rel=canonical]')?.setAttribute('href', location.href);
      window.dispatchEvent(new CustomEvent('yt-navigate-finish', { detail: { response } }));
    }, { id: LIVE, response: { response: initial(LIVE), playerResponse: player(LIVE) } });
    await expectLivePanel(panel);
  });

  test('配信中に記録した配信の録画へ戻ると、記録したチャットの件数が出る', async ({ context }) => {
    const { page, panel } = await openReplayWithPanel(context);
    const topRecorded = panel.locator('[data-nl-video-top-stats] .nl-live-stat-card--comments');
    await page.goto(`https://www.youtube.com/watch?v=${WATCHED}`);
    await expect(panel.locator('#count')).toHaveText(String(CHAT_ROWS), { timeout: 30_000 });
    endedIds.add(WATCHED);
    await page.goto(`https://www.youtube.com/watch?v=${LIVE}`);
    await expectLivePanel(panel);
    await page.goto(`https://www.youtube.com/watch?v=${WATCHED}`);
    await expect(topRecorded).toContainText(`${CHAT_ROWS}`, { timeout: 15_000 });
    await expect(topRecorded).toContainText('件のチャット');
    await expect(topRecorded).not.toContainText('読み込み中');
  });
});
