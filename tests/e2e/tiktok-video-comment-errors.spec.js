// tiktok-video-comment-errors.spec.js — TikTok の動画のコメントが読めなかったとき、会場が「コメントは無い・最後まで読んだ」と言わず、もう一度読めるか。
//   断られ方は2つ: 中身が0バイトの HTTP 200(2026-12-28 会社PC の本物で見た形)と、番号が 0 でなく空の一覧が付く返事(本物では未確認・公開の資料にある形)。
//   本物の TikTok には繋がない。
import { test, expect } from './fixtures.js';

const ID = '7106594312292453675';
const row = (n) => ({ cid: `c${n}`, text: `すてき${n}`, create_time: 1_798_000_000 - n, user: { uid: `u${n}`, unique_id: `hito${n}`, nickname: `ひと${n}` } });
const REFUSALS = [
  ['中身が空の返事', { status: 200, contentType: 'application/json', body: '' }],
  ['番号が 0 でない返事', { json: { status_code: 2101, status_msg: 'busy', comments: [], has_more: 0, cursor: 0, total: 0 } }],
];

for (const [name, refusal] of REFUSALS) {
  for (const at of ['最初', '途中']) {
    test(`TikTok 動画: ${at}の一覧が${name}でも、読み終わりと言わず、読み直すと続きが出る`, async ({ context }) => {
      test.setTimeout(90_000);
      let refuse = true;
      await context.route(/^https:\/\/(?!127)/, (r) => {
        const u = new URL(r.request().url());
        if (u.pathname === '/api/comment/list/') {
          const from = Number(u.searchParams.get('cursor')) || 0;
          if (refuse && (at === '最初' || from > 0)) return r.fulfill(refusal);
          const n = from ? 5 : 20;
          return r.fulfill({ json: { status_code: 0, total: 25, has_more: from ? 0 : 1, cursor: from + n, comments: Array.from({ length: n }, (_, i) => row(from + i)) } });
        }
        return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>動画 | TikTok</title><main>動画のページ</main>' }) : r.abort();
      });
      const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
      await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
      const page = await context.newPage();
      await page.goto(`https://www.tiktok.com/@hito/video/${ID}`);
      await page.locator('.nlsb-toggle').click();
      const seats = page.locator('.nlsb-vgrid-unit');
      if (at === '途中') {
        await expect(seats).toHaveCount(20, { timeout: 20_000 });
        await page.locator('.nlsb-seats').hover();
        await page.mouse.wheel(0, 9000);
      }
      const again = page.getByText('もう一度読む').first();
      await expect(again).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: test.info().outputPath('refused.png') });
      await expect(page.locator('.nlsb-seats')).not.toContainText(/すべて表示しました|コメントは最後まで|コメントはまだありません|まだ読めません|待っていると/);
      await expect(seats).toHaveCount(at === '途中' ? 20 : 0);
      if (at === '最初') {
        const panel = await context.newPage();
        await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
        await page.bringToFront();
        const inner = panel.frameLocator('iframe[data-nl-src]');
        await expect(inner.locator('body')).toContainText('コメントを読めませんでした', { timeout: 30_000 });
        await expect(inner.locator('body')).not.toContainText(/まだ読めません/);
        await panel.screenshot({ path: test.info().outputPath('panel.png') });
      }
      refuse = false;
      await page.waitForTimeout(10_500); // 断られたあと、次に読み直すまでの決まった間
      if (at === '途中') await again.click(); // 最初の一覧は、間をあけて自分で1回だけ読み直す(押さなくてよい)
      await expect.poll(async () => { await page.locator('.nlsb-seats').hover(); await page.mouse.wheel(0, 9000); return seats.count(); }, { timeout: 30_000 }).toBe(25);
    });
  }
}

test('TikTok 動画の会場: 人の ID は @ハンドルで出し、中の印「tt:」を出さない', async ({ context }) => {
  test.setTimeout(60_000);
  await context.route(/^https:\/\/(?!127)/, (r) => {
    if (new URL(r.request().url()).pathname === '/api/comment/list/') {
      return r.fulfill({ json: { status_code: 0, total: 5, has_more: 0, cursor: 5, comments: Array.from({ length: 5 }, (_, i) => row(i)) } });
    }
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>動画 | TikTok</title><main>動画のページ</main>' }) : r.abort();
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
  const page = await context.newPage();
  await page.goto(`https://www.tiktok.com/@hito/video/${ID}`);
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-vgrid-unit')).toHaveCount(5, { timeout: 20_000 });
  const seen = () => page.locator('#nlsb-venue-root').evaluate((root) => `${/** @type {HTMLElement} */ (root).innerText}\n${[...root.querySelectorAll('[title]')].map((e) => e.getAttribute('title')).join('\n')}`);
  await expect.poll(seen, { timeout: 10_000 }).toContain('@hito3');
  await page.screenshot({ path: test.info().outputPath('handles.png') });
  expect(await seen()).not.toContain('tt:');

  // 横の欄も同じ
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const body = panel.frameLocator('iframe[data-nl-src]').locator('body');
  await expect(body).toContainText('すてき3', { timeout: 30_000 });
  expect(await body.evaluate((b) => `${b.innerText}\n${[...b.querySelectorAll('[title]')].map((e) => e.getAttribute('title')).join('\n')}`)).not.toContain('tt:');
  await panel.screenshot({ path: test.info().outputPath('handles-panel.png') });
});
