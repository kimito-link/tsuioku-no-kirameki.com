// #2529 再読込後の偽ページには、処理中だった3番を流し直さない。
import { testOffline as test, expect, waitExtensionStorageReady } from './fixtures.js';
import { drawComments, extWorker, openWatch, postIntercept, routeWatchOnly } from './nicoWatchMock.js';
import { savedRowsOf } from './savedRows.js';
import { readRecordRows } from './readRecordRows.js';
import { readStreamSummary } from './readStreamSummary.js';

const before = [1, 2];
const during = [3, 4];
const after = [4, 5, 6]; // 境目の4番はサイトからも再度届く
const all = [1, 2, 3, 4, 5, 6];
const texts = (numbers) => numbers.map((n) => `コメント${n}`);

test.beforeEach(async ({ context }) => {
  // Chromium は開発者モードがオフのままだと、入れ替え時に unpacked 拡張を無効にする。
  const settings = await context.newPage();
  await settings.goto('chrome://extensions/');
  await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  await settings.close();
});

async function duringReload(context, page, sw, trigger) {
  const [next] = await Promise.all([
    context.waitForEvent('serviceworker', { predicate: (w) => w !== sw && w.url() === sw.url(), timeout: 15000 }),
    page.waitForEvent('load', { timeout: 15000 }),
    trigger()
  ]);
  await waitExtensionStorageReady(next);
  return next;
}

test('ニコ生の書き込み中に拡張が入れ替わっても全件が1回ずつ残る', async ({ context }) => {
  const live = 'lv252900001';
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  const send = (numbers) => postIntercept(page, {
    type: 'NLS_INTERCEPT_CHAT_ROWS',
    rows: numbers.map((n) => ({ commentNo: String(n), text: `コメント${n}`, vpos: n * 100 }))
  });
  const saved = async (worker) => {
    const rows = savedRowsOf(await worker.evaluate(() => chrome.storage.local.get(null)), live);
    return rows.map((r) => [Number(r.commentNo), r.text]).sort();
  };
  const expected = (numbers) => numbers.map((n) => [n, `コメント${n}`]);
  await drawComments(page, expected(before));
  await expect.poll(() => saved(sw)).toEqual(expected(before));

  await send(during);
  const next = await duringReload(context, page, sw, () => sw.evaluate(() => chrome.runtime.reload()));
  await drawComments(page, expected(after));
  await expect.poll(() => saved(next)).toEqual(expected(all));
});

const videoId = 'abcdefghijk';
const watch = `<!doctype html><title>テスト配信 - YouTube</title><h1>テスト配信</h1><iframe id="chatframe" src="/live_chat?v=${videoId}"></iframe>`;
const chat = '<!doctype html><yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>';

for (const youtube of [true, false]) {
  const name = youtube ? 'YouTube' : 'ABEMA';
  const key = youtube ? videoId : 'ab.n-abema-news.program1';
  const url = youtube ? `https://www.youtube.com/watch?v=${key}` : 'https://abema.tv/now-on-air/abema-news';
  test(`${name} の受信中に拡張が入れ替わっても全件が1回ずつ残る`, async ({ context }) => {
    const sw = await extWorker(context);
    let messages = [];
    await context.route(/^https?:/, (route) => {
      const req = route.request();
      if (req.url().includes('/chats/program1/messages')) {
        return route.fulfill({ json: { messages, count: messages.length, pollingInterval: 5, isPolling: true }, headers: { 'access-control-allow-origin': '*' } });
      }
      if (req.resourceType() !== 'document') return route.fulfill({ status: 204 });
      const body = youtube ? (req.url().includes('/live_chat') ? chat : watch) : '<!doctype html><title>ABEMA NEWS | ABEMA</title><video></video>';
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
    });
    const page = await context.newPage();
    await page.goto(url);
    const send = async (numbers) => {
      if (!youtube) {
        messages = numbers.map((n) => ({ arin: 'ab-' + n, chatArin: 'abm1.chat.chat.program1', userId: 'user' + n, userName: 'ファン', kind: 1, body: `コメント${n}`, elapsedMs: n * 1000 }));
        return page.evaluate(async () => { await fetch('https://api.p-c3-e.abema-tv.com/v1/chats/program1/messages?since=0&until=0'); });
      }
      await page.frame({ url: /live_chat/ }).evaluate((ns) => {
        for (const n of ns) {
          const row = document.createElement('yt-live-chat-text-message-renderer');
          row.id = 'yt-' + n;
          row.innerHTML = '<span id="author-name">@ファン</span><span id="message">コメント' + n + '</span>';
          document.getElementById('items').append(row);
        }
      }, numbers);
    };
    // 共通の記録は本文が IndexedDB、配信別の件数が chrome.storage.local。
    const saved = async (worker) => (await readRecordRows(worker, key)).map((r) => r.text).sort();
    await send(before);
    await expect.poll(() => saved(sw)).toEqual(texts(before));
    await sw.evaluate((id) => {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg.type === 'YT_CHAT_ITEMS' && msg.payload.videoId === id && msg.payload.items.some((r) => r.text === 'コメント3')) {
          chrome.runtime.reload();
        }
      });
    }, key);
    const next = await duringReload(context, page, sw, () => send(during));
    await send(after);
    await expect.poll(() => saved(next)).toEqual(texts(all));
    await expect.poll(async () => (await readStreamSummary(next, key))?.itemCount).toBe(all.length);
  });
}
