/**
 * 画面に出ている来場のお知らせが、一覧を読み直すたびに新しい行として記録されないことを確かめる。
 * 2026-12-23 実測: 公式3,887件の番組で、記録が4,752件に増えていた。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LIVE_ID = 'lv888888888';
const NOTICE = '「ゲーム」が好きな1人が来場しました';

/** 保存した行(チャンク+まだ畳んでいない分)を全部読む。 @param {import('@playwright/test').Worker} sw */
const savedRows = (sw) =>
  sw.evaluate(async (lv) => {
    const index = `nls_cchunk_index_${lv}`;
    const bag = await chrome.storage.local.get([index, `nls_comments_${lv}`, `nls_ctail_${lv}`]);
    const keys = (bag[index]?.seqs || []).map((/** @type {number} */ seq) => `nls_cchunk_${lv}_${seq}`);
    const chunks = keys.length ? await chrome.storage.local.get(keys) : { main: bag[`nls_comments_${lv}`] };
    return [...Object.values(chunks), bag[`nls_ctail_${lv}`]].flatMap((rows) => (Array.isArray(rows) ? rows : [])).map((r) => r.text);
  }, LIVE_ID);

test('画面に出続ける来場のお知らせは、1件だけ記録する', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  // 通信で届いた同じ文の来場が2件ある配信(以前はこのとき、画面の読み直しごとに行が増えた)。
  await sw.evaluate(
    async ({ lv, text }) => {
      const at = Date.now() - 600_000;
      await chrome.storage.local.set({
        nls_recording_enabled: true,
        [`nls_comments_${lv}`]: [0, 1].map((i) => ({
          id: `seed${i}`, liveId: lv, commentNo: '', text, userId: null, capturedAt: at + i * 60_000, arrivalCapture: 'ndgr', ndgrMessageId: `m${i}`
        }))
      });
    },
    { lv: LIVE_ID, text: NOTICE }
  );
  const page = await context.newPage();
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
  await page.evaluate((text) => {
    const row = document.createElement('div');
    row.className = 'table-row';
    row.setAttribute('role', 'row');
    row.dataset.commentType = 'generalSystemMessage';
    row.innerHTML = '<span class="comment-text"></span>';
    row.querySelector('.comment-text').textContent = text;
    document.getElementById('mock-table').append(row);
  }, NOTICE);
  const notices = async () => (await savedRows(sw)).filter((t) => t === NOTICE).length;
  await expect.poll(notices, { timeout: 60_000 }).toBe(3);
  await page.waitForTimeout(10_000);
  expect(await notices()).toBe(3);
});
