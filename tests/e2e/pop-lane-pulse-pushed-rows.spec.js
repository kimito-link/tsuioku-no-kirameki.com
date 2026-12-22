/**
 * 視聴ページの中の横の欄: 過去ログが届いても、前に書いた人に「+N件」札を付けない(2026-12-23)。
 *   視聴ページは記録を待たずに行を横の欄へ直送する(src/lib/instantCommentPush.js)。そのとき書いた時刻を送っていなかったため、
 *   本物のニコ生2配信で、直近60秒に書いた人が2〜3人なのに113〜206人へ札が付いた。
 *   pop-lane-pulse-truth.spec.js は記録から入れるので、この道を通らない。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';

const LV = 'lv888888888';

test('過去ログの行が視聴ページから直送されても、札はいま書いた人だけに付く', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  const popFrame = () => page.frames().find((f) => f.url().includes('popup.html'));
  await expect.poll(() => Boolean(popFrame()), { timeout: 30_000 }).toBe(true);

  const startedAt = Date.now() - 3 * 3_600_000;
  const send = (rows) => sw.evaluate(async ({ rows, lid }) => {
    for (const tab of await chrome.tabs.query({ url: 'http://127.0.0.1:3456/*' })) {
      await chrome.tabs.sendMessage(tab.id, { type: 'nls_backfill_sw_rows', lid, rows }).catch(() => {});
    }
  }, { rows, lid: LV });
  const row = (no, userId, at) => ({ commentNo: String(no), text: `コメント ${no}`, userId, vpos: Math.round((at - startedAt) / 10), capturedAt: at });
  const badges = () => popFrame().evaluate(() => [...document.querySelectorAll('.nl-story-userlane-cell')]
    .map((el) => ({ uid: (el.dataset.userKey || '').replace(/^u:/, ''), pulse: el.getAttribute('data-pulse') || '' })));

  // 札は出てもすぐ消えることがあるので、過去ログが流れている間ずっと読み、一度でも付いた人を控える
  const wrong = new Set();
  let seats = 0;
  const now = Date.now();
  for (let batch = 0; batch < 8; batch += 1) {
    await send(Array.from({ length: 40 }, (_, i) => row(100 + batch * 40 + i, String(200000 + batch * 10 + (i % 10)), now - 2 * 3_600_000 + (batch * 40 + i) * 1_000)));
    for (let i = 0; i < 8; i += 1) {
      const tiles = await badges();
      seats = Math.max(seats, tiles.length);
      for (const t of tiles) if (t.pulse) wrong.add(t.uid);
      await page.waitForTimeout(250);
    }
  }
  expect(seats, '過去ログの人の顔が出ていない').toBeGreaterThan(40);
  expect([...wrong], '2時間前に書いた人に札が付いた。原因の正本: src/lib/instantCommentPush.js・src/lib/laneHeatTracker.js').toEqual([]);

  await send([row(900, '300001', Date.now()), row(901, '300001', Date.now())]);
  await expect.poll(async () => (await badges()).filter((t) => t.pulse), { timeout: 20_000 }).toEqual([{ uid: '300001', pulse: '+2件' }]);
});
