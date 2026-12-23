/**
 * 視聴ページの中の横の欄: 過去ログが届いても、前に書いた人に「+N件」札を付けない(2026-12-23)。
 *   視聴ページは記録を待たずに行を横の欄へ直送する(src/lib/instantCommentPush.js)。そのとき書いた時刻を送っていなかったため、
 *   本物のニコ生2配信で、直近60秒に書いた人が2〜3人なのに113〜206人へ札が付いた。
 *   pop-lane-pulse-truth.spec.js は記録から入れるので、この道を通らない。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';

const LV = 'lv888888888';

const startedAt = Date.now() - 3 * 3_600_000;
const row = (no, userId, at) => ({ commentNo: String(no), text: `コメント ${no}`, userId, vpos: Math.round((at - startedAt) / 10), capturedAt: at });

async function open(context) {
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.nlsb-toggle')).toBeVisible({ timeout: 30_000 });
  /**
   * 過去ログの読み取りと同じ知らせで、視聴ページに行を渡す。開いた直後のページは番組の ID がまだ決まっておらず
   * 行を受け取らない(ok:false)ので、本番の送り手と同じく受け取られるまで送り直す
   */
  const send = (rows) => expect.poll(() => sw.evaluate(async ({ rows, lid }) => {
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1:3456/*' });
    const reply = await chrome.tabs.sendMessage(tab.id, { type: 'nls_backfill_sw_rows', lid, rows }).catch((e) => ({ ok: false, reason: String(e) }));
    return reply.ok ? 'ok' : reply.reason;
  }, { rows, lid: LV }), { timeout: 20_000, message: '視聴ページが行を受け取らない' }).toBe('ok');
  return { page, send, base: sw.url().replace(/\/[^/]*$/, '') };
}

const badges = (frame) => frame.evaluate(() => [...document.querySelectorAll('.nl-story-userlane-cell')]
  .map((el) => ({ uid: (el.dataset.userKey || '').replace(/^u:/, ''), pulse: el.getAttribute('data-pulse') || '' })));

test('過去ログの行が視聴ページから直送されても、札はいま書いた人だけに付く', async ({ context }) => {
  test.setTimeout(120_000);
  const { page, send } = await open(context);
  const popFrame = () => page.frames().find((f) => f.url().includes('popup.html'));
  await expect.poll(() => Boolean(popFrame()), { timeout: 30_000 }).toBe(true);

  // 札は出てもすぐ消えることがあるので、過去ログが流れている間ずっと読み、一度でも付いた人を控える
  const wrong = new Set();
  let seats = 0;
  const now = Date.now();
  for (let batch = 0; batch < 8; batch += 1) {
    await send(Array.from({ length: 40 }, (_, i) => row(100 + batch * 40 + i, String(200000 + batch * 10 + (i % 10)), now - 2 * 3_600_000 + (batch * 40 + i) * 1_000)));
    for (let i = 0; i < 8; i += 1) {
      const tiles = await badges(popFrame());
      seats = Math.max(seats, tiles.length);
      for (const t of tiles) if (t.pulse) wrong.add(t.uid);
      await page.waitForTimeout(250);
    }
  }
  expect(seats, '過去ログの人の顔が出ていない').toBeGreaterThan(40);
  expect([...wrong], '2時間前に書いた人に札が付いた。原因の正本: src/lib/instantCommentPush.js・src/lib/laneHeatTracker.js').toEqual([]);

  await send([row(900, '300001', Date.now()), row(901, '300001', Date.now())]);
  await expect.poll(async () => (await badges(popFrame())).filter((t) => t.pulse), { timeout: 20_000 }).toEqual([{ uid: '300001', pulse: '+2件' }]);
});

// 49人からは見えている顔だけを描く形になる。少ない人数と多い人数の両方で確かめる
for (const people of [20, 200]) test(`横の欄(${people}人): 誰も書かない間も、札は1分で消える`, async ({ context }) => {
  test.setTimeout(240_000);
  const { page, send, base } = await open(context);
  const now = Date.now();
  await send(Array.from({ length: people }, (_, i) => row(100 + i, String(200000 + i), now - 2 * 3_600_000 + i * 1_000)));
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 520, height: 900 });
  await panel.goto(`${base}/sidepanel.html`);
  await expect.poll(() => panel.frames().some((f) => f.url().includes('popup.html')), { timeout: 30_000 }).toBe(true);
  const pop = panel.frames().find((f) => f.url().includes('popup.html'));
  await page.bringToFront();
  // 横の欄は開いた直後に中の画面を1回読み込み直すので、その間の読み取りの失敗は「まだ顔が無い」とみなす
  await expect.poll(async () => (await badges(pop).catch(() => [])).length, { timeout: 60_000 }).toBeGreaterThan(10);

  const uid = (await badges(pop))[2].uid; // いま見えている人
  const spokeAt = Date.now();
  await send([row(900, uid, spokeAt), row(901, uid, spokeAt)]);
  await expect.poll(async () => (await badges(pop)).filter((t) => t.pulse), { timeout: 30_000 }).toEqual([{ uid, pulse: '+2件' }]);
  let shownSec = 0;
  // 混んでいると、顔を描き直す一瞬だけ札の無い読み取りが1回混ざる(次の読み取りでは戻っている)。3回続けて無ければ消えたとみなす
  for (let missed = 0; shownSec < 150 && missed < 3;) {
    if ((await badges(pop)).some((t) => t.pulse)) {
      missed = 0;
      shownSec = (Date.now() - spokeAt) / 1_000;
    } else missed += 1;
    await panel.waitForTimeout(500);
  }
  expect(shownSec, '札が早く消えた').toBeGreaterThan(50);
  expect(shownSec, '1分を過ぎても札が残った。原因の正本: src/extension/story/renderStoryUserLaneDom.js の syncLaneTierStatsInPlace').toBeLessThan(68);
});
