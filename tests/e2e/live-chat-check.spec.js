import { test, expect } from './fixtures.js';

/**
 * 実際のニコニコ生放送ページでコメントが記録されるか確かめる。
 * トップから「いま放送中」の番組を選び、コメビュに出る件数を見る(保存の置き場所には触れない)。
 *
 * 実行: npx playwright test tests/e2e/live-chat-check.spec.js --headed
 */
const MAX_TRIES = 12;

test.describe('実ニコ生コメント取得チェック', () => {
  test.skip(
    () => process.env.CI === 'true',
    '外部サービス（live.nicovideo.jp）依存のためCIではスキップ'
  );
  test.setTimeout(240_000);

  test('放送中のニコ生を開くと、コメントが記録されてコメビュに出る', async ({ context }) => {
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    const base = sw.url().replace(/\/[^/]*$/, '');
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true, nls_recording_consent_v1: 'agreed' }));

    const page = await context.newPage();
    await page.goto('https://live.nicovideo.jp/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const links = page.locator('a[href*="/watch/lv"]');
    await links.first().waitFor({ state: 'attached', timeout: 30_000 });
    const ids = [...new Set(await links.evaluateAll((as) => as.map((a) => (/lv\d+/.exec(a.getAttribute('href') || '') || [''])[0])))].filter(Boolean);

    let liveId = '';
    for (const id of ids.slice(0, MAX_TRIES)) {
      await page.goto(`https://live.nicovideo.jp/watch/${id}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      const program = await page.evaluate(() => {
        const props = document.getElementById('embedded-data')?.getAttribute('data-props');
        return props ? JSON.parse(props).program : null;
      });
      // コメントが1件も無い番組では、記録できたかを見分けられない
      if (program?.status === 'ON_AIR' && Number(program.statistics?.commentCount) > 0) {
        liveId = id;
        break;
      }
    }
    expect(liveId, `トップの ${ids.length} 件から、放送中でコメントのある番組`).not.toBe('');

    const comeview = await context.newPage();
    await comeview.goto(`${base}/comeview.html?lv=${liveId}`);
    await expect
      .poll(async () => Number.parseInt((await comeview.locator('#cvCount').textContent()) || '0', 10), {
        timeout: 90_000,
        message: `${liveId} のコメントがコメビュに出る`
      })
      .toBeGreaterThan(0);
  });
});
