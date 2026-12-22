/**
 * 終わった番組を開き直したとき、保存済みの件数がそのまま出ることを確かめる。
 * 2026-12-23 実測: 3,003件・7,013件を記録した番組を開き直すと「記録 0 件」「記録の停止を検知」と出た。
 * 終わった番組には新しいコメントが来ないので、ページのコメント行を空にして開く。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LV = 'lv888888888';
const SUMMARY = `nls_panel_summary_${LV}`;

test('新しいコメントが来ない番組を開き直しても、記録の件数は保存済みの件数のまま', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await sw.evaluate(async ({ lv }) => {
    const at = Date.now() - 86_400_000;
    const rows = Array.from({ length: 3003 }, (_, i) => ({
      id: `r${i}`, liveId: lv, commentNo: String(i + 1), text: `コメント${i}`, userId: `a:u${i % 40}`, capturedAt: at + i * 1000
    }));
    /** @type {Record<string, unknown>} */
    const writes = {
      nls_recording_enabled: true,
      [`nls_cchunk_migrated_${lv}`]: true,
      [`nls_ctail_${lv}`]: rows.slice(3000)
    };
    const seqs = [0, 1, 2, 3, 4, 5];
    for (const seq of seqs) writes[`nls_cchunk_${lv}_${seq}`] = rows.slice(seq * 500, (seq + 1) * 500);
    writes[`nls_cchunk_index_${lv}`] = { v: 1, liveId: lv, seqs, total: 3000, maxPerChunk: 500 };
    await chrome.storage.local.set(writes);
  }, { lv: LV });

  const page = await context.newPage();
  await page.route(MOCK_WATCH, async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace(/(<[^>]*id="mock-table"[^>]*>)[\s\S]*?(<\/body>)/, '$1</div>$2');
    await route.fulfill({ response: res, body: html });
  });
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

  const recordedCount = () => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k]?.recordedCount ?? null, SUMMARY);
  await expect.poll(recordedCount, { timeout: 60_000 }).not.toBeNull();
  expect(await recordedCount()).toBe(3003);
  await page.waitForTimeout(12_000);
  expect(await recordedCount()).toBe(3003);
});
