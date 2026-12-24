// yt-chat-recording.spec.js — YouTube のチャット欄に出た行が、記録に抜けなく1件ずつ入るか。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');
const VID = 'abcdefghijk';

const WATCH = `<!doctype html><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト配信 - YouTube</title><h1>テスト配信</h1><iframe id="chatframe" src="/live_chat?v=${VID}"></iframe>`;

// 本物と同じく、決まった行数を超えたら古い行を上から外す
const CHAT = `<!doctype html><meta charset="utf-8"><title>チャット</title>
<yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>
<script>
  const items = document.getElementById('items');
  window.addRow = (id, name, text, keep = 10) => {
    const row = document.createElement('yt-live-chat-text-message-renderer');
    row.id = id;
    row.innerHTML = '<span id="author-name"></span><span id="message"></span>';
    row.querySelector('#author-name').textContent = name;
    row.querySelector('#message').textContent = text;
    items.append(row);
    while (items.children.length > keep) items.firstElementChild.remove();
  };
</script>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  }
});

/** @param {import('@playwright/test').BrowserContext} context */
async function openChat(context) {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await context.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() !== 'document' || url.hostname !== 'www.youtube.com') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: url.pathname === '/live_chat' ? CHAT : WATCH });
  });
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  const chat = page.frame({ url: /live_chat/ });
  await chat.evaluate(() => window.addRow('first', '@さくら', 'こんばんは'));
  /** @returns {Promise<string[]>} 記録の行の id(並びは問わない) */
  const saved = () =>
    sw.evaluate(async (videoId) => {
      if (!(await indexedDB.databases()).some((d) => d.name === 'yt_kirameki_db')) return [];
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('yt_kirameki_db');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const store = [...db.objectStoreNames].find((name) => name.includes('comments'));
      const rows = await new Promise((resolve, reject) => {
        const req = db.transaction(store).objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return rows.filter((row) => row.videoId === videoId).map((row) => String(row.id)).sort();
    }, VID);
  await expect.poll(saved, { timeout: 30_000 }).toEqual(['first']);
  return { page, chat, saved };
}

test('流れの速いチャットで同じ人が続けて書いた同じ文は、2回とも記録に残る', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => window.addRow('a1', '@こはる', '888'));
  await expect.poll(saved).toContain('a1');
  await chat.evaluate(() => {
    for (let i = 0; i < 12; i += 1) window.addRow(`x${i}`, `@人${i}`, `コメント${i}`);
    window.addRow('a2', '@こはる', '888');
  });
  await expect.poll(async () => (await saved()).filter((id) => id.startsWith('a')), { timeout: 15_000 }).toEqual(['a1', 'a2']);
});

test('自分の送信の仮の行が本物の行に替わっても、記録は1件', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => window.addRow('temp', '@わたし', 'はじめまして'));
  await expect.poll(saved).toContain('temp');
  await chat.evaluate(() => {
    document.getElementById('temp').remove();
    window.addRow('real', '@わたし', 'はじめまして');
    window.addRow('last', '@さくら', 'またね');
  });
  await expect.poll(saved, { timeout: 15_000 }).toContain('last');
  expect(await saved()).toEqual(['first', 'last', 'temp']);
});

test('ページを閉じる直前に出た行も記録に入る', async ({ context }) => {
  const { page, chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    window.addRow('closing', '@さくら', 'おつかれさま');
    window.top.location.href = 'about:blank';
  });
  await page.waitForURL('about:blank');
  await expect.poll(saved, { timeout: 15_000 }).toContain('closing');
});

test('横の欄のギフトの履歴は、スーパーチャットの額を pt でなく円で出す', async ({ context }) => {
  const { page, chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    const row = document.createElement('yt-live-chat-paid-message-renderer');
    row.id = 'paid';
    row.innerHTML = '<span id="author-name">@こはる</span><span id="purchase-amount">¥1,000</span><span id="message">おめでとう</span>';
    document.getElementById('items').append(row);
  });
  await expect.poll(saved).toContain('paid');
  const panel = await context.newPage();
  const sw = context.serviceWorkers().find((w) => w.url().includes('/background'));
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  const history = panel.locator('#giftSubAppHistoryMount');
  await expect(history).toContainText(/1,?000円/, { timeout: 30_000 });
  await expect(history).not.toContainText(/\d\s*pt/);
});
