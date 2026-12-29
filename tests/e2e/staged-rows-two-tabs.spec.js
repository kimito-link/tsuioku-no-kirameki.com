/**
 * 前の配信のコメントの取り置き(nls_swbf_staged_<lv>)を2つのタブが同時に足しても、どちらも残る。
 * 書くのは Service Worker の1本だけ(src/extension/backfill-sw-entry.js)。
 */
import { test, expect } from './fixtures.js';

test('2つのタブが同時に渡したコメントが、どちらも取り置きに残る', async ({ context }) => {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const origin = `chrome-extension://${new URL(sw.url()).host}`;
  const lid = 'lv777000111';
  const key = `nls_swbf_staged_${lid}`;
  const pages = [await context.newPage(), await context.newPage()];
  for (const p of pages) await p.goto(`${origin}/status.html`, { waitUntil: 'domcontentloaded' });

  const replies = await Promise.all(pages.map((p, tab) => p.evaluate(({ lid: id, storageKey, tab: t }) => Promise.all(
    Array.from({ length: 20 }, (_, i) => chrome.runtime.sendMessage({
      type: 'nls_backfill_sw_park_rows', lid: id, storageKey, now: Date.now(),
      rows: [{ commentNo: String(t * 100 + i + 1), text: `タブ${t}の${i}` }]
    }))
  ), { lid, storageKey: key, tab })));
  expect(replies.flat().every((r) => r?.ok)).toBe(true);
  const nos = await sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k].rows.map((r) => Number(r.commentNo)), key);
  expect(nos.sort((a, b) => a - b)).toEqual([...Array(20).keys()].flatMap((i) => [i + 1]).concat([...Array(20).keys()].map((i) => 101 + i)));

  const left = await pages[0].evaluate(({ lid: id, storageKey }) => chrome.runtime.sendMessage({
    type: 'nls_backfill_sw_fold_rows', op: 'fold', lid: id, storageKey, foldedIdentities: [], goneSpills: []
  }), { lid, storageKey: key });
  expect(left).toMatchObject({ ok: true, outcome: 'remainder', remaining: 40 });
});
