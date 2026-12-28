// celebration-words-by-service.spec.js — YouTube の記録が節目を越えたお祝いに、ニコ生の言葉を流さない。
//   2026-12-28 会社PC(0.1.2682): YouTube の画面のお祝いに「いいニコ生」が流れていた。
import { testOffline as test, expect } from './fixtures.js';
import { PERSON_PAGES, blankOutsidePages, chatItemsOf } from './personPages.js';

const YT = /** @type {(typeof PERSON_PAGES)[number]} */ (PERSON_PAGES.find((s) => s.service === 'youtube'));

test('youtube: 200件のお祝いに「いいニコ生」を流さない', async ({ context }) => {
  test.setTimeout(120_000);
  await blankOutsidePages(context);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const base = sw.url().replace(/\/[^/]*$/, '');
  const sender = await context.newPage();
  await sender.goto(`${base}/status.html`);
  const [one] = chatItemsOf(YT);
  const send = (from, to) => sender.evaluate(([videoId, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items, claimActive: true } }), /** @type {const} */ ([YT.key, Array.from({ length: to - from }, (_, i) => ({ ...one, id: `m${from + i}`, text: `こんにちは${from + i}` }))]));
  await send(0, 195);

  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // 動きを減らす設定では、文字は流れない
  await page.goto(`${base}/yt-sidepanel.html`);
  await expect(page.locator('#count')).toHaveText(/195/, { timeout: 30_000 });
  await page.waitForTimeout(10_000); // もとの件数を覚えるまで
  await send(195, 205);
  const words = page.locator('.nl-celebration-flytext__line');
  await expect(words.first()).toBeAttached({ timeout: 30_000 });
  const said = await words.allTextContents();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('celebration.png') });
  expect(said).toContain('いいね！');
  expect(said.filter((t) => t.includes('ニコ生'))).toEqual([]);
});
