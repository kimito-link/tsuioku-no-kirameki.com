// comment-milestone-celebration.spec.js — 記録の件数が節目を越えたら、視聴ページにお祝いが1回出るか(#1323)。
//
// 真因は2つ。節目の判定が「全件の配列がそろったとき」の if の中にあり、分割して保存する今の配信では動かなかった。
//   開いた直後の演出止め(3秒)も、描き直しのたびに延びて解けなかった。
import { test, expect, enableInlinePanelAutoshow } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

/** コメント欄を `to` 番まで増やす。 @param {import('@playwright/test').Page} page @param {number} to */
const growTo = (page, to) => page.evaluate((last) => {
  const table = document.getElementById('mock-table');
  for (let no = table.querySelectorAll('.table-row').length + 1; no <= last; no += 1) {
    const row = document.createElement('div');
    row.className = 'table-row';
    row.setAttribute('data-comment-type', 'normal');
    row.innerHTML = `<span class="comment-number">${no}</span><div class="content-area"><span class="comment-text">c ${no}</span></div>`;
    table.append(row);
  }
}, to);

test('節目を越えると1回だけお祝いが出て、過去の分をまとめて取り込んだときは出ない', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await enableInlinePanelAutoshow(context);
  await sw.evaluate((url) => chrome.storage.local.set({ nls_recording_enabled: true, nls_last_watch_url: url }), MOCK_WATCH);

  const page = await context.newPage();
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
  // 出たお祝いを全部ためる(数秒で消えるため)
  await page.evaluate(() => {
    window.__banners = new Set();
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('.nl-celebration-shower__banner')) window.__banners.add(el);
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
  const banners = () => page.evaluate(() => [...window.__banners].map((el) => el.textContent));
  const panel = page.frameLocator('#nls-inline-popup-host iframe');
  const shownCount = async () => Number((await panel.locator('#count').innerText()).replace(/\D/g, ''));

  await expect.poll(shownCount, { timeout: 40_000 }).toBe(25);
  await growTo(page, 40);
  await expect.poll(shownCount, { timeout: 20_000 }).toBe(40);
  await page.waitForTimeout(10_000); // 保存が済み、もとの件数を覚えるまで
  expect(await banners(), '開いた時点の件数は祝わない').toEqual([]);

  await growTo(page, 52);
  await expect.poll(banners, { timeout: 25_000 }).toEqual(['アプリ記録 50 件達成！']);

  await growTo(page, 700);
  await expect.poll(shownCount, { timeout: 40_000 }).toBeGreaterThan(690);
  await page.waitForTimeout(5_000);
  expect(await banners(), 'まとめて取り込んだ分は祝わない').toEqual(['アプリ記録 50 件達成！']);
});
