// recording-storage-stall.spec.js — service worker の chrome.storage / chrome.tabs が返ってこなくなっても、コメントの保存が続くか。
//   2026-12-25 に PC で配信を7本開いて実測: 保存の列が chrome.storage の返事を待ったまま止まり、届いたコメントが残らなかった。
//   本物の詰まりは起こし方が決まらないので、返ってこない関数に差し替えて同じ形を作る。
import { test, expect } from './fixtures.js';

const KEY = 'kk.stall.9100';

/** @param {import('@playwright/test').Page} page @param {number} from @param {number} n */
const save = (page, from, n) =>
  page.evaluate(
    ([key, f, count]) =>
      chrome.runtime.sendMessage({
        type: 'YT_CHAT_ITEMS',
        payload: {
          videoId: key,
          items: Array.from({ length: Number(count) }, (_, i) => ({ id: `stall-${Number(f) + i}`, name: 'ファン', channelId: 'kk:1', text: `コメント${Number(f) + i}`, kind: 'text' })),
        },
      }),
    [KEY, from, n],
  );

test('chrome.storage が返ってこなくなっても、届いたコメントを保存し続ける', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(sw.url()).host;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/yt-comeview.html`);
  expect((await save(page, 0, 3)).totalCount).toBe(3);

  await sw.evaluate(() => {
    const never = () => new Promise(() => {});
    Object.assign(chrome.storage.local, { get: never, set: never, remove: never });
    Object.assign(chrome.tabs, { query: never, sendMessage: never });
  });
  const startedAt = Date.now();
  for (let i = 1; i <= 5; i += 1) {
    const res = await save(page, i * 10, 10);
    expect(res).toMatchObject({ ok: true, addedCount: 10 });
  }
  expect(Date.now() - startedAt).toBeLessThan(10_000);
  const saved = await page.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_GET_STREAM_COMMENTS', videoId: key }), KEY);
  expect((saved.items || saved.comments || []).length).toBe(53);
});
