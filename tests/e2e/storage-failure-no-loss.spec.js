// storage-failure-no-loss.spec.js — 保存が失敗し続けている間に届いたコメントが、保存が戻ったあと全部記録に入るか(#1529)。
//
// 真因: 1回に500件以上たまった束はテールを通さず直接書く。その書き込みが失敗すると、束の新着がどこにも残らず抜けた
//   (3,045件流して450件の抜け)。ここでは content script の storage.set をわざと失敗させ、番号の抜けが無いことを見る。
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LV = 'lv888888888';
const ROUNDS = 25;
const ROWS_PER_ROUND = 30;

/**
 * 保存済み(チャンク・本体・テール)のコメント番号。
 * @param {import('@playwright/test').Worker} sw
 * @returns {Promise<number[]>}
 */
function savedNumbers(sw) {
  return sw.evaluate(async (lv) => {
    const all = await chrome.storage.local.get(null);
    const nos = new Set();
    for (const [key, rows] of Object.entries(all)) {
      const isRecord = key.startsWith(`nls_cchunk_${lv}_`) || key === `nls_comments_${lv}` || key === `nls_ctail_${lv}`;
      if (isRecord && Array.isArray(rows)) for (const r of rows) nos.add(Number(r.commentNo));
    }
    return [...nos];
  }, LV);
}

test('保存が失敗し続けても、戻ったあとにコメントの抜けが無い', async ({ context }) => {
  test.setTimeout(150_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const extensionId = new URL(sw.url()).hostname;
  await sw.evaluate(async (url) => {
    await chrome.storage.local.set({ nls_recording_enabled: true, nls_last_watch_url: url });
  }, MOCK_WATCH);

  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  /** @type {{ id: number, origin: string, auxData?: { type?: string } }[]} */
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
  await expect.poll(async () => (await savedNumbers(sw)).length, { timeout: 60_000 }).toBe(25);

  /** 拡張の content script の世界で評価する(消えた古い世界は飛ばす)。 @param {string} expression */
  const inContentScript = async (expression) => {
    let ran = 0;
    for (const w of worlds) {
      if (w.auxData?.type !== 'isolated' || !w.origin.includes(extensionId)) continue;
      ran += await cdp.send('Runtime.evaluate', { expression, contextId: w.id }).then(() => 1, () => 0);
    }
    expect(ran, 'content script の世界で実行できた').toBeGreaterThan(0);
  };
  await inContentScript(`(() => {
    const area = chrome.storage.local;
    const original = area.set.bind(area);
    globalThis.__failRecordWrites = true;
    area.set = (bag, cb) => {
      const isRecord = Object.keys(bag).some((k) => /^nls_(cchunk|ctail|comments)_/.test(k));
      if (globalThis.__failRecordWrites && isRecord) return Promise.reject(new Error('QUOTA (test)'));
      return cb ? original(bag, cb) : original(bag);
    };
  })()`);

  let last = 25;
  const addRows = async (/** @type {number} */ count) => {
    await page.evaluate(([from, n]) => {
      const table = document.getElementById('mock-table');
      for (let no = from + 1; no <= from + n; no += 1) {
        const row = document.createElement('div');
        row.className = 'table-row';
        row.setAttribute('data-comment-type', 'normal');
        row.setAttribute('role', 'row');
        row.innerHTML = `<span class="comment-number">${no}</span><div class="content-area"><span class="comment-text">c ${no}</span></div>`;
        table.appendChild(row);
      }
      while (table.children.length > 150) table.firstChild.remove();
    }, [last, count]);
    last += count;
  };
  for (let i = 0; i < ROUNDS; i += 1) {
    await addRows(ROWS_PER_ROUND);
    await page.waitForTimeout(700);
  }
  expect(await savedNumbers(sw), '失敗中は保存できていない').toHaveLength(25);

  await inContentScript('globalThis.__failRecordWrites = false');
  await addRows(5);
  await expect
    .poll(async () => {
      const saved = new Set(await savedNumbers(sw));
      return Array.from({ length: last }, (_, i) => i + 1).filter((no) => !saved.has(no));
    }, { timeout: 40_000, message: '抜けているコメント番号' })
    .toEqual([]);
});
