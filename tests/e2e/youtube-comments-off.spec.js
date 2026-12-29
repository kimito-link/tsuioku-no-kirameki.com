// youtube-comments-off.spec.js — 投稿した人がコメントをオフにした YouTube の動画で、会場と横の欄がオフだと言うか。
//   以前は「コメントを読み込んでいます…」「▼ 続きを見る」のままだった(2026-12-29 本物のページ XqZsoesa55w)。ページは作りもの。
import { test, expect } from './fixtures.js';

const SHOTS = process.env.VENUE_TOP_SHOTS || '';
const VID = 'abcdefghijk';
const comments = { itemSectionRenderer: { sectionIdentifier: 'comment-item-section', contents: [{ messageRenderer: { text: { runs: [{ text: 'コメントはオフになっています。' }, { text: '詳細', navigationEndpoint: { urlEndpoint: { url: 'https://support.google.com/youtube/answer/9706180?hl=ja' } } }] } } }] } };
const initial = { currentVideoEndpoint: { watchEndpoint: { videoId: VID } }, contents: { twoColumnWatchNextResults: { results: { results: { contents: [comments] } } } } };
const player = { videoDetails: { videoId: VID, title: 'テスト動画', isLive: false, isLiveContent: false, viewCount: '100', lengthSeconds: '754' } };
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>テスト動画 - YouTube</title></head><body><h1>テスト動画</h1><ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy><script>var ytInitialData = ${JSON.stringify(initial)}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><div id="comments"></div></body></html>`;

test('コメントをオフにした YouTube の動画では、会場も横の欄もオフだと言い、読み込み中のままにしない', async ({ context }) => {
  test.setTimeout(90_000);
  await context.route(/^https:\/\/(?!127)/, (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort()));
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.locator('#nlsb-venue-root .nlsb-toggle').click();
  const venue = page.locator('#nlsb-venue-root');
  await expect(venue).toContainText('コメントはオフになっています', { timeout: 30_000 });
  await expect(venue.locator('.nlsb-loading-center')).toBeHidden({ timeout: 5000 });
  expect(await venue.evaluate((el) => /** @type {HTMLElement} */ (el).innerText)).not.toMatch(/読み込んでいます|続きを見る|待っていると/);
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/yt-off-venue-1280.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/yt-off-venue-390.png` });
  }
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 390, height: 900 });
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const pop = panel.frameLocator('iframe[data-nl-src]').locator('body');
  await expect(pop).toContainText('コメントはオフになっています', { timeout: 30_000 });
  await expect(pop).toContainText('この動画のデータ');
  expect(await pop.evaluate((el) => el.innerText)).not.toMatch(/待っていると|全部読む/);
  if (SHOTS) await panel.waitForTimeout(4000);
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/yt-off-pop.png` });
});
