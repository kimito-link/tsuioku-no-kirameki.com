import { readFile } from 'node:fs/promises';
/**
 * ニコ生の大きな配信: 保存が混み合っても、ギフトが何千件来ても、記録と数えた人数から抜けないことを見る。
 */
import { buildSwBackfillStagedWrite } from '../../src/lib/swBackfillStaging.js';
import { testOffline as test, expect } from './fixtures.js';
import { drawComments, extWorker, openWatch, postIntercept, routeWatchOnly, shownRows } from './nicoWatchMock.js';

const POLL = { timeout: 60_000 };

/** 視聴ページに入っている拡張の保存(chrome.storage.local.set)を、失敗させる・戻す。 */
const breakSaving = (sw, broken) => sw.evaluate(async (on) => {
  const [tab] = await chrome.tabs.query({ url: 'https://live.nicovideo.jp/watch/*' });
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [on],
    func: (stop) => {
      const area = chrome.storage.local;
      globalThis.nlsRealSet ??= area.set.bind(area);
      area.set = stop ? () => Promise.reject(new Error('保存が混み合っている')) : globalThis.nlsRealSet;
    }
  });
}, broken);

test('保存が失敗し続けている間に2000件を超えて届いても、戻ったときに全部記録へ入る', async ({ context }) => {
  test.setTimeout(240_000);
  const live = 'lv152900001';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 3600);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);

  await breakSaving(sw, true);
  const rows = (from, n) => Array.from({ length: n }, (_, i) => ({ commentNo: String(from + i), text: `コメント${from + i}`, userId: String(1000 + ((from + i) % 50)), vpos: (from + i) * 10 }));
  for (let from = 2; from < 2602; from += 100) {
    await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: rows(from, 100) });
    await page.waitForTimeout(400);
  }
  expect((await shownRows(sw, live)).length, '失敗している間は保存されていない').toBe(1);
  await breakSaving(sw, false);
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: rows(2602, 1) });
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(2602);
});

test('2100人が1回ずつ投げたギフトは、件数も人数も最初の人から残る', async ({ context }) => {
  test.setTimeout(240_000);
  const live = 'lv154100001';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 3600);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);
  for (let from = 0; from < 2100; from += 50) {
    await postIntercept(page, {
      type: 'NLS_INTERCEPT_GIFT_USERS',
      users: Array.from({ length: 50 }, (_, i) => ({ userId: String(500_000 + from + i), nickname: `応援${from + i}`, point: 10, messageId: `g${from + i}`, itemId: 'lobster', itemName: 'ロブスター', thrownAt: Date.now() }))
    });
    await page.waitForTimeout(300);
  }
  const ids = () => sw.evaluate(async (lv) => {
    const bag = await chrome.storage.local.get([`nls_gift_events_${lv}`, `nls_giftev_old_${lv}`]);
    return new Set(Object.values(bag).flat().map((g) => g.userId)).size;
  }, live);
  await expect.poll(ids, POLL).toBe(2100);

  const base = `chrome-extension://${new URL(sw.url()).host}`;
  const popup = await context.newPage();
  await popup.goto(`${base}/popup.html?inline=1&lv=${live}`);
  await expect(popup.locator('#giftQuickStatsMount')).toContainText('アイテムを投げた人 2100 人を記録中', POLL);

  const exporter = await context.newPage();
  const download = exporter.waitForEvent('download', { timeout: 120_000 });
  await exporter.goto(`${base}/marketing-export.html?lv=${live}`);
  const html = await readFile(await (await download).path(), 'utf8');
  expect(html).toContain('投げ 2,100 件 / 合計 21,000pt / 送り主 2,100 名');
  expect(html.match(/アイテムを投げた人<\/span>\s*<strong[^>]*>([^<]+)/)?.[1]).toBe('2,100人');
});

test('保存の読み込みが1回返ってこなくても、その間に届いたギフトは残る', async ({ context }) => {
  test.setTimeout(150_000);
  const live = 'lv152700001';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 3600);
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);
  // 次の「ギフトの記録の読み込み」1回だけ、返事を返さない
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://live.nicovideo.jp/watch/*' });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const area = chrome.storage.local;
        const real = area.get.bind(area);
        area.get = (...args) => {
          if (!JSON.stringify(args[0] ?? '').includes('nls_gift_events_')) return real(...args);
          area.get = real;
          document.documentElement.dataset.nlsHeld = '1';
          return new Promise(() => {});
        };
      }
    });
  });
  const gift = (n) => ({ userId: String(700 + n), nickname: `応援${n}`, point: 100, messageId: `h${n}`, itemId: 'lobster', itemName: 'ロブスター', thrownAt: Date.now() });
  for (const n of [1, 2, 3]) {
    await postIntercept(page, { type: 'NLS_INTERCEPT_GIFT_USERS', users: [gift(n)] });
    await page.waitForTimeout(500);
  }
  await expect.poll(() => sw.evaluate(async (key) => ((await chrome.storage.local.get(key))[key] || []).map((g) => g.userId).sort(), `nls_gift_events_${live}`), POLL).toEqual(['701', '702', '703']);
  expect(await page.evaluate(() => document.documentElement.dataset.nlsHeld)).toBe('1');
});

test('取り置いた過去ログが30,000行を超えていても、開き直すと全部が記録に入る', async ({ context }) => {
  test.setTimeout(240_000);
  const live = 'lv154100002';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 3600);
  const sw = await extWorker(context);
  const rows = Array.from({ length: 30_100 }, (_, i) => ({ commentNo: String(i + 1), text: `コメント${i + 1}`, userId: String(1000 + (i % 300)), vpos: i * 10 }));
  const now = Date.now();
  const first = buildSwBackfillStagedWrite({ lid: live, existingStaged: null, newRows: rows.slice(0, 30_000), stopReason: 'reached_start', now });
  const second = buildSwBackfillStagedWrite({ lid: live, existingStaged: first.payload, newRows: rows.slice(30_000), stopReason: 'reached_start', now: now + 1 });
  await sw.evaluate((bag) => chrome.storage.local.set(bag), second.items);
  expect((await shownRows(sw, live)).length, '開き直す前').toBe(30_100);
  await openWatch(context, live);
  const recorded = () => sw.evaluate(async (lv) => {
    const all = await chrome.storage.local.get(null);
    return Object.entries(all).filter(([k]) => k === `nls_comments_${lv}` || k.startsWith(`nls_cchunk_${lv}_`) || k === `nls_ctail_${lv}`).reduce((n, [, v]) => n + (Array.isArray(v) ? v.length : v?.rows?.length || 0), 0);
  }, live);
  await expect.poll(recorded, { timeout: 150_000 }).toBe(30_100);
  expect((await shownRows(sw, live)).length, '記録へ入れたあと').toBe(30_100);
});
