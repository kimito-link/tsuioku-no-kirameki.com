// 横の欄を開いている間に足された行が、横の欄の書き戻しで消えない(チャンクに分ける前の古い記録)
import { test, expect } from './fixtures.js';

const LV = 'lv888888801';
const WATCH = `https://live.nicovideo.jp/watch/${LV}`;
const PROPS = JSON.stringify({ program: { nicoliveProgramId: LV, status: 'ENDED', title: '検証', beginTime: 1700000000, endTime: 1700003600, statistics: { watchCount: 100, commentCount: 20 } } });
const PAGE = `<!doctype html><title>検証</title><script id="embedded-data" data-props='${PROPS}'></script><h1>検証</h1><div class="body" role="rowgroup"><div class="table"></div></div>`;
const KEY = `nls_comments_${LV}`;

test('横の欄を開いたまま記録が増えても、保存した行が減らない', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await context.route(WATCH, (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));
  const line = (no) => ({ liveId: LV, commentNo: String(no), userId: `11111${no % 3}`, nickname: `人${no % 3}`, text: `${no}行目`, vpos: no * 100 });
  const rows = Array.from({ length: 8 }, (_, i) => line(i + 1));
  const save = (value) => sw.evaluate(([key, v]) => chrome.storage.local.set({ [key]: v }), [KEY, value]);
  const savedCount = () => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key].length, KEY);
  await sw.evaluate((url) => chrome.storage.local.set({ nls_recording_enabled: true, nls_last_watch_url: url }), WATCH);
  await save(rows);

  await (await context.newPage()).goto(WATCH);
  const panel = await context.newPage();
  await panel.goto(new URL(`popup.html?inline=1&dock=sidepanel&lv=${LV}`, sw.url()).href);
  await expect(panel.locator('body')).toContainText('8行目', { timeout: 30_000 });
  for (let no = 9; no <= 20; no += 1) {
    rows.push(line(no));
    await save(rows);
    await panel.waitForTimeout(500);
    expect(await savedCount()).toBe(no);
  }
  for (const width of [390, 1280]) {
    await panel.setViewportSize({ width, height: 844 });
    await panel.reload();
    await expect(panel.locator('body')).toContainText('20行目', { timeout: 30_000 });
    await panel.screenshot({ path: `.artifacts/panel-keeps-saved-${width}.png` });
  }
  expect(await savedCount()).toBe(20);
});
