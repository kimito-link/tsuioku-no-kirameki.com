/**
 * 顔の画像が読めないとき、名前がある人は頭文字の丸、名前が分からない人はゆっくり顔が出る(正本 src/lib/faceOnError.js)。
 */
import { testOffline as test, expect } from './fixtures.js';
import { blankOutsidePages } from './personPages.js';
import { avatarFallbackFaceForUrl } from '../../src/lib/avatarFallbackFromUrl.js';
import { clearFaceNamesForTest, noteFaceName } from '../../src/lib/letterFace.js';
import { faceOnErrorAttr, faceOnErrorScriptHtml } from '../../src/lib/faceOnError.js';

const LV = 'lv348877002';
const FACE = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/123456.jpg';

test('コメビュの詳細とレポートの顔が、読めないとき頭文字の丸か、名前が無ければゆっくり顔になる', async ({ context }) => {
  await blankOutsidePages(context);
  await context.route(/usericon/, (route) => route.fulfill({ status: 404, body: '' }));
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const base = sw.url().replace(/\/[^/]*$/, '');
  const now = Date.now();
  const rows = [{ id: 'c0', no: 1, commentNo: 1, text: 'こんにちは', userId: '123456', nickname: 'あおい', avatarUrl: FACE, liveId: LV, capturedAt: now }];
  await sw.evaluate(([lv, r]) => chrome.storage.local.set({
    [`nls_comments_${lv}`]: r, [`nls_ctail_${lv}`]: r, nls_last_watch_url: `https://live.nicovideo.jp/watch/${lv}`
  }), /** @type {const} */ ([LV, rows]));
  const page = await context.newPage();
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  await page.locator('#cvList .nl-tl-row', { hasText: 'こんにちは' }).locator('.nl-tl-row__name').click();
  const face = page.locator('#cvPanel img.cv-detail-avatar');
  clearFaceNamesForTest();
  const drawn = { attr: faceOnErrorAttr(FACE), src: avatarFallbackFaceForUrl(FACE) };
  noteFaceName('123456', 'あおい');
  const letter = { attr: faceOnErrorAttr(FACE), src: avatarFallbackFaceForUrl(FACE) };
  expect(decodeURIComponent(letter.src)).toContain('>あ</text>');
  expect(decodeURIComponent(drawn.src)).not.toContain('<text');
  await expect(face).toHaveAttribute('src', letter.src);
  await expect.poll(() => face.evaluate((i) => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBeGreaterThan(0);

  // 書き出したレポートは普通のファイルとして開かれる。head のスクリプトがブラウザで本当に動くことを見る
  const report = await context.newPage();
  await report.setContent(`${faceOnErrorScriptHtml()}<img id="named" src="${FACE}" ${letter.attr}><img id="unnamed" src="${FACE}" ${drawn.attr}>`);
  for (const [id, want] of [['#named', letter.src], ['#unnamed', drawn.src]]) {
    await expect(report.locator(id)).toHaveAttribute('src', want);
    await expect.poll(() => report.locator(id).evaluate((i) => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBeGreaterThan(0);
  }
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});
