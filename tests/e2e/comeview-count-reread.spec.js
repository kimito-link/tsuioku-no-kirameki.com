// ニコ生で、記録の本体へ移ったコメントが画面からもう一度読まれてテールに入っても、コメビュの件数と一覧が増えないこと。
// 前は直前のテールとだけ比べていたので、次の読み直し(1分ごと)まで横の欄より多く出ていた。
import { test, expect, waitExtensionStorageReady } from './fixtures.js';

const LV = 'lv900000012';

test('コメビュ: 記録済みのコメントが読み直されても件数は増えず、新しいコメントの分だけ増える', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await waitExtensionStorageReady(sw);
  const base = `chrome-extension://${sw.url().split('/')[2]}`;
  const now = Date.now();
  const row = (/** @type {number} */ n, /** @type {Record<string, unknown>} */ over = {}) => ({
    id: `k${n}`, commentNo: '', text: `あいさつ${n}`, liveId: LV, userId: String(100000 + n), nickname: `人${n}`,
    capturedAt: now - 60_000 + n * 1000, ...over
  });
  /** @param {Record<string, unknown>} bag */
  const put = (bag) => sw.evaluate(async (b) => { await chrome.storage.local.set(b); }, bag);
  await put({ [`nls_comments_${LV}`]: [row(1), row(2), row(3)], [`nls_ctail_${LV}`]: [] });

  const page = await context.newPage();
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  const count = page.locator('#cvCount');
  await expect(count).toHaveText('3 件', { timeout: 20_000 });

  const reread = [1, 2, 3].map((n) => row(n, { id: `r${n}`, capturedAt: now + n }));
  await put({ [`nls_ctail_${LV}`]: [...reread, row(4)] });
  await expect(page.locator('#cvList .nl-tl-row', { hasText: 'あいさつ4' })).toHaveCount(1);
  await expect(count).toHaveText('4 件');
  await expect(page.locator('#cvList .nl-tl-row')).toHaveCount(4);
});

test('コメビュ: 開いたあとに過去のコメントがまとめて記録されたら、1分待たずに件数がそろう', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await waitExtensionStorageReady(sw);
  const base = `chrome-extension://${sw.url().split('/')[2]}`;
  const lv = 'lv900000013';
  const rows = Array.from({ length: 600 }, (_, i) => ({
    id: `p${i}`, commentNo: String(i + 1), text: `過去${i}`, liveId: lv, userId: String(200000 + i), capturedAt: Date.now() - 600_000 + i * 100
  }));
  // 本体は書き直さず、後ろに小分けを足していく(commentChunkStore.js)
  const append = (/** @type {number} */ seq, /** @type {typeof rows} */ part, /** @type {number} */ total) =>
    sw.evaluate(async (o) => {
      await chrome.storage.local.set({
        [`nls_cchunk_${o.lv}_${o.seq}`]: o.part,
        [`nls_cchunk_index_${o.lv}`]: { v: 1, liveId: o.lv, seqs: Array.from({ length: o.seq + 1 }, (_, i) => i), total: o.total, maxPerChunk: 1000 }
      });
    }, { lv, seq, part, total });
  await append(0, rows.slice(0, 4), 4);

  const page = await context.newPage();
  await page.goto(`${base}/comeview.html?lv=${lv}`);
  const count = page.locator('#cvCount');
  await expect(count).toHaveText('4 件', { timeout: 20_000 });
  await append(1, rows.slice(4), rows.length);
  await expect(count).toHaveText('600 件', { timeout: 15_000 });
});
