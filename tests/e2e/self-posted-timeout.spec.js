// 送信が時間切れになったときの「自分のコメント」(#1418・#1420)。
//   視聴ページをデバッガーで一時停止して、手でやる確認(Sources の F8)と同じ時間切れを作る。
//   届かなかった分: 仮の行は2分で消え、あとで他の人が書いた同じ短文に印が付かない。届いた分: 今までどおり印が付き、2分を過ぎても残る。
import { test, expect, dismissExtensionUsageTermsGate, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';
import { extWorker, shownRows } from './nicoWatchMock.js';

const LV = 'lv888888888';
const LOST = '8888';
const LANDED = 'おくれて届く文';

test('時間切れの送信: 届かなかった仮の行は2分で消えて他人の同じ文に印が付かず、届いた文には印が残る', async ({ context }) => {
  test.setTimeout(300_000);
  const sw = await extWorker(context);
  const url = `${MOCK_WATCH}?echoMs=250`;
  await sw.evaluate((u) => chrome.storage.local.set({ nls_last_watch_url: u, nls_recording_enabled: true }), url);
  const watch = await context.newPage();
  await watch.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await expect.poll(async () => (await shownRows(sw, LV)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(25);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await focusMockWatchThenReloadPopup(watch, popup);
  await dismissExtensionUsageTermsGate(popup);
  await popup.evaluate(() => { /** @type {HTMLDetailsElement} */ (document.getElementById('supportTimelineDetails')).open = true; });

  const cdp = await context.newCDPSession(watch);
  await cdp.send('Debugger.enable');
  /** 視聴ページを止めたまま横の欄から送り、時間切れの文言が出るまで待つ。 @param {string} text */
  const sendWhilePaused = async (text) => {
    const paused = new Promise((resolve) => { cdp.once('Debugger.paused', resolve); });
    await cdp.send('Debugger.pause');
    await popup.locator('#commentInput').fill(text);
    await popup.locator('#postCommentBtn').click();
    await expect(popup.locator('#postStatus')).toContainText('届いている可能性がある', { timeout: 15_000 });
    await paused;
  };
  const note = async (/** @type {string} */ text) => sw.evaluate(async (t) => {
    const items = (await chrome.storage.local.get('nls_self_posted_recents')).nls_self_posted_recents?.items || [];
    return items.filter((/** @type {any} */ it) => it.textNorm === t).map((/** @type {any} */ it) => ({ at: it.at, unconfirmed: it.unconfirmed === true }));
  }, text);
  const marks = async (/** @type {string} */ text) => (await shownRows(sw, LV)).filter((r) => r.text === text).map((r) => r.selfPosted === true);
  const ownRow = (/** @type {string} */ text) => popup.locator('#supportTimelineBody .nl-tl-row--self').filter({ hasText: text });

  // 仮の行は、最近のコメントの顔の並びに出る。詳細は「自分のコメント（送信中）」
  const pendingFace = (/** @type {string} */ text) => popup.locator(`.nl-story-growth-cell__media img:is([title*="${text}"], [aria-label*="${text}"], [alt*="${text}"])`);

  // 届かない時間切れ: 止めたまま再読み込みする
  await sendWhilePaused(LOST);
  await expect.poll(async () => (await note(LOST)).map((n) => n.unconfirmed)).toEqual([true]);
  const [{ at }] = await note(LOST);
  await expect(pendingFace(LOST)).toHaveCount(1);
  await sw.evaluate(async (u) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
    await chrome.tabs.reload(Number(tab.id));
  }, url);
  await expect.poll(() => watch.evaluate(() => document.readyState).catch(() => ''), { timeout: 30_000 }).toBe('complete');

  // 届く時間切れ: 文言が出たらすぐ再開する
  await sendWhilePaused(LANDED);
  await cdp.send('Debugger.resume');
  await expect.poll(() => marks(LANDED), { timeout: 30_000 }).toEqual([true]);
  await expect(ownRow(LANDED)).toHaveCount(1, { timeout: 20_000 });

  // 送ってから2分までは仮の行が残り、過ぎたらすぐ消える
  expect(await marks(LOST), '止めたまま再読み込みした文は届いていない').toEqual([]);
  await popup.waitForTimeout(Math.max(0, at + 110_000 - Date.now()));
  expect(Date.now() - at, 'ここまでの準備が遅すぎて、2分になる前の姿を見られない').toBeLessThan(118_000);
  await expect(pendingFace(LOST)).toHaveCount(1);
  await popup.waitForTimeout(Math.max(0, at + 120_000 - Date.now()));
  await expect(pendingFace(LOST)).toHaveCount(0, { timeout: 5_000 });

  // あとで他の人が同じ短文を書く
  await watch.evaluate((text) => {
    const table = /** @type {HTMLElement} */ (document.getElementById('mock-table'));
    table.insertAdjacentHTML('beforeend', `<div class="table-row" role="row" data-comment-type="normal"><span class="comment-number">${table.children.length + 1}</span><div class="content-area"><span class="comment-text">${text}</span></div></div>`);
  }, LOST);
  await expect.poll(() => marks(LOST), { timeout: 30_000 }).toEqual([false]);
  await popup.reload({ waitUntil: 'domcontentloaded' });
  await popup.evaluate(() => { /** @type {HTMLDetailsElement} */ (document.getElementById('supportTimelineDetails')).open = true; });
  await expect(ownRow(LANDED)).toHaveCount(1, { timeout: 30_000 });
  await expect(ownRow(LOST)).toHaveCount(0);
  expect(await marks(LANDED)).toEqual([true]);
});
