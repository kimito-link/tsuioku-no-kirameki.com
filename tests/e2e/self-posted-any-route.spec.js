// 自分のコメントの印は、どこから送っても・返事が遅くても付く(2026-12-25)。
//   横の欄: 公式の欄が空くのが遅いと「確認できませんでした」になり、届いているのに控えを消していた。
//   会場・スマホ: 公式の欄へ送る口が同じ(NLS_POST_COMMENT / postCommentFromContentAsync)で、控えを足していなかった。
import { test, expect, dismissExtensionUsageTermsGate, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_ORIGIN_PATTERN, E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';
import { extWorker, shownRows } from './nicoWatchMock.js';

const LV = 'lv888888888';
const POLL = { timeout: 30_000 };

/** 送ったコメントが250ms で流れ、公式の欄は 1.5 秒残る視聴ページを開いて、記録が始まるのを待つ。 */
async function openSlowWatch(context) {
  const sw = await extWorker(context);
  const url = `${MOCK_WATCH}?echoMs=250&commentClearDelayMs=1500`;
  await sw.evaluate((u) => chrome.storage.local.set({ nls_last_watch_url: u, nls_recording_enabled: true }), url);
  const watch = await context.newPage();
  await watch.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await expect.poll(async () => (await shownRows(sw, LV)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(25);
  const marks = async (text) => (await shownRows(sw, LV)).filter((r) => r.text === text).map((r) => r.selfPosted === true);
  return { sw, watch, marks };
}

test('横の欄: 公式の欄が空くのが遅くて確認できなくても、届いたコメントに印が付く', async ({ context }) => {
  test.setTimeout(120_000);
  const { sw, watch, marks } = await openSlowWatch(context);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await focusMockWatchThenReloadPopup(watch, popup);
  await dismissExtensionUsageTermsGate(popup);
  await popup.locator('#commentInput').fill('返事が遅い送信');
  await popup.locator('#postCommentBtn').click();
  await expect(popup.locator('#postStatus')).toContainText('確認できませんでした', { timeout: 15_000 });
  await expect.poll(() => marks('返事が遅い送信'), POLL).toEqual([true]);
});

test('会場・スマホの口: 横の欄を通らずに送っても、届いたコメントに印が付く', async ({ context }) => {
  test.setTimeout(120_000);
  const { sw, marks } = await openSlowWatch(context);
  const result = await sw.evaluate(async (pattern) => {
    const [tab] = await chrome.tabs.query({ url: pattern });
    return chrome.tabs.sendMessage(tab.id, { type: 'NLS_POST_COMMENT', text: 'スマホから🎉', fastSubmit: true }, { frameId: 0 });
  }, E2E_MOCK_ORIGIN_PATTERN);
  expect(result).toMatchObject({ ok: false, pressed: true });
  await expect.poll(() => marks('スマホから🎉'), POLL).toEqual([true]);
});
