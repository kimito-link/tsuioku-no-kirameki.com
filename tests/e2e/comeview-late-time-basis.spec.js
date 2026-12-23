// 公式番組の昔の記録(配信開始に vpos を足して10分遅く保存した行)で、コメビュを開いた後に番組の情報が届いても、
// 描き終えた行の時刻が直ること。前は新着の行だけが直り、前の行と10分ずれて並んだまま直らなかった(#1589)。
import { test, expect, waitExtensionStorageReady } from './fixtures.js';

const LV = 'lv900000011';

test('コメビュ: 時刻の基準が後から届いたら、先に出ていた行の時刻も直る', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await waitExtensionStorageReady(sw);
  const base = `chrome-extension://${sw.url().split('/')[2]}`;
  const begin = Math.floor(Date.now() / 1000) * 1000 - 30 * 60_000 - 20_000;
  const row = (/** @type {number} */ no) => ({
    id: `k${no}`, commentNo: String(no), text: `あいさつ${no}`, liveId: LV, userId: String(100000 + no), nickname: `人${no}`,
    vpos: 60_000 + no * 6_000, capturedAt: begin + (60_000 + no * 6_000) * 10
  });
  /** @param {Record<string, unknown>} bag */
  const put = (bag) => sw.evaluate(async (b) => { await chrome.storage.local.set(b); }, bag);
  await put({ [`nls_comments_${LV}`]: [row(1), row(2)] });

  const page = await context.newPage();
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  const line = (/** @type {number} */ no) => page.locator('#cvList .nl-tl-row', { hasText: `あいさつ${no}` });
  await expect(line(1)).toContainText('19分前', { timeout: 20_000 });

  await put({ [`nls_watch_snapshot_${LV}`]: { liveId: LV, programStartAtMs: begin, vposBaseAtMs: begin - 600_000 } });
  await expect(line(1)).toContainText('29分前');
  await expect(line(2)).toContainText('28分前');

  await put({ [`nls_ctail_${LV}`]: [row(3)] });
  await expect(line(3)).toContainText('27分前');
  await expect(line(1)).toHaveCount(1);
});
