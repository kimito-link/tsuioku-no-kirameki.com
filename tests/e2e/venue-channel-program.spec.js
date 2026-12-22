/**
 * チャンネル放送のページ(watch/ch…)でも会場を開けて、その回の番組(lv…)の記録が出ることを確かめる(Issue #1377)。
 * URL に番組が無いので、会場は記録側が決めた番組の ID で読む。
 */
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.js';
import { openInlineVenue, readVenueState } from './venueProbe.js';

const CH = 'ch2646439';
const LV = 'lv348888877';
const URL_CH = `http://127.0.0.1:3456/watch/${CH}`;

/** 模擬ページに、番組とチャンネルが入った埋め込みデータを足す。 */
function channelPageHtml() {
  const html = readFileSync(new URL('./fixtures/watch/lv888888888/index.html', import.meta.url), 'utf8');
  const props = JSON.stringify({ socialGroup: { id: CH }, program: { nicoliveProgramId: LV, title: '模擬のチャンネル放送' } });
  return html.replace('</body>', `<script id="embedded-data" data-props='${props}'></script></body>`);
}

test('チャンネル放送のページで会場を開くと、番組の記録が増え、コメビュも同じ番組で開く', async ({ context }) => {
  const page = await context.newPage();
  await page.route(`${URL_CH}*`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: channelPageHtml() }));
  await page.goto(URL_CH, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect(page.locator('.nlsb-center-meta')).toHaveText(LV, { timeout: 30_000 });

  const records = async () => Number((await readVenueState(page)).strip?.stats.records);
  await expect.poll(records, { timeout: 30_000 }).toBeGreaterThanOrEqual(25);
  const before = await records();
  await page.evaluate(() => {
    const row = document.createElement('div');
    row.className = 'table-row';
    row.setAttribute('role', 'row');
    row.dataset.commentType = 'normal';
    row.innerHTML = '<span class="comment-number">26</span><div class="content-area"><span class="comment-text">チャンネル放送のコメント</span></div>';
    document.getElementById('mock-table')?.append(row);
  });
  await expect.poll(records, { timeout: 30_000 }).toBe(before + 1);

  // コメビュも同じ番組で開く(ボタンは「ほか N件」の中)
  const fold = page.locator('.nlsb-header-fold');
  if (((await fold.textContent()) || '').includes('▾')) await fold.click();
  const comeview = context.waitForEvent('page', { predicate: (p) => p.url().includes('comeview.html') });
  await page.getByTitle('読み上げ付きコメントビューア(別ウィンドウ)を開く').click();
  expect((await comeview).url()).toContain(`lv=${LV}`);
});
