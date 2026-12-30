// nico-video-past-log-walk.spec.js — 2026-12-07(りんく「YouTube みたいに全部完了にできないの?」):
//   ニコニコ動画のページが最初に読んだ分(新しい方の一部)のあと、横の欄の見回りの合図ごとに過去ログを 1 回ずつ読み足し、
//   動画のカードが「最後まで読み込み済み」になること。チャンネルの動画の形(main が 2 つ・片方は空・so47062888 実測)で確かめる。
//   本物のニコニコには繋がない(ページ・視聴データ・nvcomment は route で返す)。ログインしていない形では理由が残ることも見る。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const VID = 'so47062888';
const T0 = Date.parse('2026-11-30T00:00:00Z');
const TOTAL = 1500; // community スレッドのコメント数(no 1..1500・2 秒に 1 件)

const comment = (no) => ({ id: String(no), no, vposMs: no * 100, body: `コメント${no}`, commands: [], userId: `nvc:u${no % 41}`, isPremium: false, score: 0, postedAt: new Date(T0 + no * 2000).toISOString(), nicoruCount: 0, source: 'nicoru' });
const ALL = Array.from({ length: TOTAL }, (_, i) => comment(i + 1));
const targets = [{ id: '1', fork: 'owner' }, { id: '1', fork: 'main' }, { id: '2', fork: 'main' }, { id: '2', fork: 'easy' }];

const watchData = (loggedIn) => ({
  meta: { status: 200 },
  data: {
    video: { id: VID, title: 'テスト動画', count: { view: 100, comment: TOTAL, mylist: 1, like: 1 }, duration: 600 },
    owner: null,
    channel: { id: 'ch1', name: 'テストチャンネル' },
    viewer: loggedIn ? { id: 1, isPremium: true } : null,
    comment: { nvComment: { server: 'https://public.nvcomment.nicovideo.jp', threadKey: 'test-key', params: { language: 'ja-jp', targets } } },
  },
});

/** ページが開いた直後に読む分(新しい方から 300 件)は、ページ自身が nvcomment を呼ぶ(page-intercept が拾う) */
const pageHtml = (loggedIn) => `<!doctype html><html><head><meta charset="utf-8">
<meta name="server-response" content="${JSON.stringify({ data: { response: watchData(loggedIn).data } }).replace(/"/g, '&quot;')}">
<title>テスト動画 - ニコニコ動画</title></head><body><h1>テスト動画</h1>
<script>fetch('https://public.nvcomment.nicovideo.jp/v1/threads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ params: { targets: ${JSON.stringify(targets)} }, threadKey: 'test-key', additionals: {} }) });</script>
</body></html>`;

function threadsResponse(body, loggedIn) {
  const when = body?.additionals?.when;
  if (when != null && !loggedIn) return { status: 400, body: { meta: { status: 400, errorCode: 'INVALID_TOKEN' } } };
  const list = (body?.params?.targets || []).map((t) => {
    if (t.id !== '2' || t.fork !== 'main') return { id: t.id, fork: t.fork, commentCount: 0, comments: [] };
    const before = when == null ? ALL : ALL.filter((c) => Date.parse(c.postedAt) < when * 1000);
    const take = when == null ? before.slice(-300) : before.slice(Math.max(0, before.length - 1000));
    return { id: t.id, fork: t.fork, commentCount: TOTAL, comments: take };
  });
  return { status: 200, body: { meta: { status: 200 }, data: { globalComments: [], threads: list } } };
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      args: ['--headless=new', `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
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
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** @param {import('@playwright/test').BrowserContext} context @param {boolean} loggedIn @param {{ down: boolean }} [server] down の間は過去ログの口だけ 500 */
async function serveNico(context, loggedIn, server = { down: false }) {
  const walkCalls = [];
  await context.route(/https:\/\/[^/]*nicovideo\.jp\/.*/, async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes('public.nvcomment.nicovideo.jp/v1/threads')) {
      if (req.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': 'https://www.nicovideo.jp', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': '*', 'access-control-allow-credentials': 'true' } });
        return;
      }
      const body = JSON.parse(req.postData() || '{}');
      if (body?.additionals?.when != null) walkCalls.push(body);
      const r = server.down && body?.additionals?.when != null ? { status: 500, body: {} } : threadsResponse(body, loggedIn);
      await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': 'https://www.nicovideo.jp', 'access-control-allow-credentials': 'true' }, body: JSON.stringify(r.body) });
      return;
    }
    if (url.includes('/api/watch/v3/')) {
      // ログインしていないと視聴データは返らない(2026-12-22 実測: 400 UNAUTHORIZED)
      if (!loggedIn) {
        await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ meta: { status: 400, errorCode: 'UNAUTHORIZED' } }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(watchData(loggedIn)) });
      return;
    }
    if (url.startsWith(`https://www.nicovideo.jp/watch/${VID}`)) {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(loggedIn) });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });
  return walkCalls;
}

/** @param {any} sw */
const readCard = (sw) => sw.evaluate(async () => (await chrome.storage.local.get('nls_nico_video_watch_card_v1')).nls_nico_video_watch_card_v1 || null);

/** 横の欄の見回りと同じ合図(見えている間だけ autoMore)を 1 回送る @param {any} sw */
const pulse = (sw) => sw.evaluate(async (vid) => {
  const [tab] = await chrome.tabs.query({ url: `https://www.nicovideo.jp/watch/${vid}*` });
  if (tab?.id != null) await chrome.tabs.sendMessage(tab.id, { type: 'NLS_VIDEO_WATCH_REREAD', key: vid, autoMore: true }).catch(() => {});
}, VID);

test.describe('ニコニコ動画の過去ログを最後まで読む', () => {
  test('ログイン済み: 見回りの合図ごとに読み足し、全件で「読み込み完了」になる', async ({ context }) => {
    const walkCalls = await serveNico(context, true);
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.nicovideo.jp/watch/${VID}`);
    await expect.poll(async () => (await readCard(sw))?.card?.readComments || 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(300);
    for (let i = 0; i < 12; i += 1) {
      await pulse(sw);
      await page.waitForTimeout(400);
      const c = (await readCard(sw))?.card;
      if (c?.commentFeed?.done) break;
    }
    await expect.poll(async () => (await readCard(sw))?.card?.commentFeed?.done === true, { timeout: 15_000 }).toBe(true);
    const card = (await readCard(sw)).card;
    expect(card.readComments).toBe(TOTAL);
    expect(card.commentFeed).toMatchObject({ done: true, loaded: TOTAL, total: TOTAL });
    // 1 回の合図で 1 回だけ。空の default スレッドは 1 回で終わる
    expect(walkCalls.length).toBeLessThanOrEqual(4);
    expect(walkCalls.every((b) => b.params.targets.length === 1)).toBe(true);
  });

  test('ログイン済み: 「全部読む」の合図 1 回で、空のスレッドや重なりで止まらず最後まで読む', async ({ context }) => {
    const walkCalls = await serveNico(context, true);
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.nicovideo.jp/watch/${VID}`);
    await expect.poll(async () => (await readCard(sw))?.card?.readComments || 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(300);
    // 会場の「全部読む」と同じ合図(最初の 1 回は空の default スレッド・次はページが読んだ分と重なる)
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('nls-vod-feed-request', { detail: 'all' })));
    await expect.poll(async () => (await readCard(sw))?.card?.commentFeed?.done === true, { timeout: 15_000 }).toBe(true);
    expect((await readCard(sw)).card.readComments).toBe(TOTAL);
    expect(walkCalls.length).toBeLessThanOrEqual(4);
  });

  test('途中で読めなくなったら、会場は「すべて表示しました」と言わず、押すと続きを読む', async ({ context }) => {
    const server = { down: true };
    await serveNico(context, true, server);
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.nicovideo.jp/watch/${VID}`);
    await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
    const end = page.locator('.nlsb-vgrid-more');
    // ページのコメントが入って「続きを見る」が出てから、人と同じように押す(入る前の合図は読む相手が無く、何も起きない)
    await expect(end).toHaveText(/続きを見る/, { timeout: 30_000 });
    await end.click();
    await expect(end).toHaveText('▼ 続きを読めませんでした。もう一度読む', { timeout: 30_000 });
    await expect.poll(async () => (await readCard(sw))?.card?.commentFeed, { timeout: 15_000 }).toMatchObject({ error: 'failed', hasMore: true });
    server.down = false;
    await end.click();
    await expect.poll(async () => (await readCard(sw))?.card?.commentFeed?.loaded || 0, { timeout: 15_000 }).toBeGreaterThan(300);
    await expect(end).not.toHaveText(/読めませんでした/);
  });

  test('ログインしていない: 読みに行かず、理由がカードに残る', async ({ context }) => {
    const walkCalls = await serveNico(context, false);
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.nicovideo.jp/watch/${VID}`);
    await expect.poll(async () => (await readCard(sw))?.card?.readComments || 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(300);
    await pulse(sw);
    await expect.poll(async () => (await readCard(sw))?.card?.commentFeed?.error || '', { timeout: 15_000 }).toBe('login');
    expect(walkCalls.length).toBe(0);
  });
});
