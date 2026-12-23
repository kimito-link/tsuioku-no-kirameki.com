/**
 * 配信ページをブラウザで翻訳しても、会場と横の欄の文字は変わらない。書き換わったら状態ページのカードが赤くなる。
 * 2026-12-23 りんく(TikTok): 会場の「送信」が「応募」になっていた。
 * 正本: src/lib/noPageTranslate.js・計器 src/lib/pageTranslateProbe.js
 */
import { test, expect, enableInlinePanelAutoshow } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

/** Chrome のページ翻訳と同じ書き換え: 対象の文字を <font> 2枚で包んで差し替え、html に印を付ける */
function translateLikeChrome() {
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  let count = 0;
  for (const t of texts) {
    const parent = t.parentElement;
    if (!t.data.trim() || !parent?.translate || parent.closest('style, script, noscript, title, [id*="e2e-"], [class*="e2e-"]')) continue;
    const outer = document.createElement('font');
    outer.style.verticalAlign = 'inherit';
    const inner = outer.cloneNode();
    inner.textContent = `訳${t.data}`;
    outer.append(inner);
    t.replaceWith(outer);
    count += 1;
  }
  document.documentElement.classList.add('translated-ltr');
  return count;
}

test('ページを翻訳しても会場と横の欄の文字は変わらず、書き換わったら状態ページが赤くなる', async ({ context }) => {
  test.setTimeout(120_000);
  await enableInlinePanelAutoshow(context);
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const send = page.locator('.nlsb-compose-send');
  await expect(send).toHaveText('送信');

  let rewritten = 0;
  for (const frame of page.frames()) rewritten += await frame.evaluate(translateLikeChrome).catch(() => 0);
  expect(rewritten, 'ページ本文は翻訳されている').toBeGreaterThan(0);
  await expect(send).toHaveText('送信');
  await expect(page.locator('.nlsb-move-grip')).toHaveText('⋮⋮ 動かす');
  for (const frame of page.frames().filter((f) => f.url().startsWith('chrome-extension://'))) {
    expect(await frame.locator('font').count(), frame.url()).toBe(0);
  }

  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  const status = await context.newPage();
  await status.goto(`chrome-extension://${new URL(sw.url()).host}/status.html`);
  const card = status.locator('.hc[title^="文字の書き換わり"]');
  await expect(card).toContainText('ページ翻訳中でも0か所', { timeout: 30_000 });

  // 印が外れた部品があったことにして、翻訳に書き換えさせる
  await page.bringToFront();
  await send.evaluate((el) => {
    el.innerHTML = '<font style="vertical-align: inherit;"><font style="vertical-align: inherit;">応募</font></font>';
  });
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('nls_page_translate_diag_venue_v1')).nls_page_translate_diag_venue_v1?.rewritten),
    { timeout: 30_000 }).toBe(1);
  await status.bringToFront();
  await expect(card).toContainText('応募', { timeout: 30_000 });
  await card.screenshot({ path: test.info().outputPath('page-translate-card.png') });
  await send.evaluate((el) => { el.textContent = '送信'; });
});
