// unread-video-venue.spec.js — コメントを読む仕組みがまだ無いサービスの動画で、会場が「読み込み中」と言わず、読めないことを席の場所に出すか。
//   2026-12-27 ミクチャの動画で「会場参加者 0人・コメントを読み込み中」のまま変わらなかった。本物のサイトへは出ない。
import { test, expect } from './fixtures.js';

for (const [name, url] of [
  ['ミクチャの配信アーカイブ', 'https://mixch.tv/official/archive/2723'],
  ['SHOWROOM', 'https://www.showroom-live.com/premium_live/abc/123'],
  ['ABEMA', 'https://abema.tv/video/episode/1-2_s1_p1'],
]) {
  test(`${name}: 動画の会場は、読めない理由をすぐ出す`, async ({ context }) => {
    await context.route(/^https:\/\/(?!127)/, (r) => (r.request().resourceType() === 'document'
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>動画</title><main>動画のページ</main>' })
      : r.abort()));
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
    const page = await context.newPage();
    await page.goto(url);
    await page.locator('.nlsb-toggle').click();
    await expect(page.locator('.nlsb-seats').getByText('この動画のコメントは、まだ読めません。')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.nlsb-loading-center')).toBeHidden();
  });
}
