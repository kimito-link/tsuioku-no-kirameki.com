// report-pseudo-lv-url.spec.js — 「レポート」のコメント記録の章の「概要」の URL(2026-12-29)。
//   Twitch・YouTube など疑似 lv の配信で、ニコ生の作り物の住所(https://live.nicovideo.jp/watch/lv9…)が出ていた。
//   マーケの書き出しと同じ道(保存層の行 → exportCommentsFromStoredRows → buildHtmlReportDocument・embedForMarketing)で作った章を
//   スマホ(390)と PC(1280)の幅で開き、画面に見える「URL」の欄を読む。ニコ生の配信は今までどおりニコ生の住所。
import { test, expect } from '@playwright/test';
import { pseudoLvForVideoId, ytSummaryToNicoSnapshot } from '../../extension-youtube/src/ytNicoShim.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';
import { buildHtmlReportDocument } from '../../src/extension/popup/report/htmlReportDocument.js';

const T0 = Date.parse('2026-12-28T12:00:00.000Z');

/** @param {string} platform */
function storedRows(platform) {
  return [
    { channelId: 'tw:1001', name: 'ファンA', text: 'わこつ', recordedAt: T0 + 60_000, postedAtMs: T0 + 60_000, ytPlatform: platform },
    { channelId: 'tw:1002', name: 'ファンB', text: 'こんばんは', recordedAt: T0 + 120_000, postedAtMs: T0 + 120_000, ytPlatform: platform }
  ];
}

/** HTML レポートは chrome.storage と fetch を読むので、この試験の間だけ空の代わりを置く @param {any[]} comments @param {any} snapshot @param {string} lv */
async function buildChapter(comments, snapshot, lv) {
  const saved = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => `chrome-extension://fake/${p}`, sendMessage: (_m, cb) => { if (typeof cb === 'function') cb(null); }, lastError: undefined },
    storage: { local: { get: async () => ({}), set: async () => {} } }
  });
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: false }));
  try {
    // マーケの書き出し(marketing-export-entry.js)と同じく、watch URL には疑似 lv から作ったニコ生の住所を渡す
    return await buildHtmlReportDocument(comments, snapshot, '', lv, `https://live.nicovideo.jp/watch/${lv}`, null, /** @type {any} */ ({
      readOfficialEventDomBundleFromStorage: async () => null,
      resolveBroadcasterProfileModel: async () => null,
      withTimeout: (p) => p,
      readAllCommentsForLive: async () => [],
      yieldToBrowserPaint: async () => {},
      getCachedAnonymousIdenticonDataUrl: () => '',
      watchMetaSnapshot: null,
      inlinePassive: false,
      watchSnapshotStorageKey: (id) => `nls_watch_snapshot_${id}`,
      embedForMarketing: true
    }));
  } finally {
    globalThis.chrome = saved.chrome;
    globalThis.fetch = saved.fetch;
  }
}

/** @param {string} key @param {string} platform @param {any} sum */
async function pseudoChapter(key, platform, sum) {
  const lv = pseudoLvForVideoId(key);
  const comments = await exportCommentsFromStoredRows(storedRows(platform), lv, () => {});
  return buildChapter(/** @type {any[]} */ (comments), ytSummaryToNicoSnapshot(sum, key, '', {}), lv);
}

/** @param {import('@playwright/test').Page} page @param {string} html @param {number} width */
async function open(page, html, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.route('**/*', (route) => route.abort()); // 合成データだけ。画像・外部通信は不要。
  await page.setContent(html);
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
}

/** @param {import('@playwright/test').Page} page */
function urlCell(page) {
  return page.locator('#sec-overview tr', { has: page.locator('th', { hasText: /^URL$/ }) }).locator('td');
}

for (const width of [390, 1280]) {
  test(`レポートのコメント記録/${width}: Twitch・YouTube の「URL」は本当の配信のページ(ニコ生の作り物の住所を出さない)`, async ({ page }) => {
    const cases = [
      [await pseudoChapter('tw.kimito_link.41234567890', 'twitch', { title: '雑談', broadcasterName: 'きみとりんく', broadcasterChannelId: 'tw:713936733', broadcasterHandle: 'kimito_link', updatedAt: 1 }), 'https://www.twitch.tv/kimito_link'],
      [await pseudoChapter('dQw4w9WgXcQ', '', { title: '歌枠', broadcasterName: 'りんく', updatedAt: 1 }), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ']
    ];
    for (const [html, want] of cases) {
      await open(page, html, width);
      const cell = urlCell(page);
      await cell.scrollIntoViewIfNeeded();
      await expect(cell).toBeVisible();
      await expect(cell).toHaveText(want);
      await expect(page.locator('#sec-overview')).not.toContainText('live.nicovideo.jp');
    }
  });

  test(`レポートのコメント記録/${width}: 本当のページが分からない疑似 lv は「URL」の行を出さない・ニコ生は今までどおり`, async ({ page }) => {
    const unknownLv = 'lv912345678901';
    const unknownRows = await exportCommentsFromStoredRows(storedRows('twitch'), unknownLv, () => {});
    await open(page, await buildChapter(/** @type {any[]} */ (unknownRows), { url: `https://live.nicovideo.jp/watch/${unknownLv}`, broadcastTitle: '雑談' }, unknownLv), width);
    await expect(page.locator('#sec-overview th', { hasText: '放送タイトル' })).toBeVisible();
    await expect(urlCell(page)).toHaveCount(0);
    await expect(page.locator('#sec-overview')).not.toContainText('live.nicovideo.jp');

    const nicoRows = [{ liveId: 'lv345678901', userId: '1001', text: 'わこつ', capturedAt: T0, commentNo: 1 }];
    await open(page, await buildChapter(nicoRows, { url: 'https://live.nicovideo.jp/watch/lv345678901', broadcastTitle: 'ニコ生' }, 'lv345678901'), width);
    await expect(urlCell(page)).toHaveText('https://live.nicovideo.jp/watch/lv345678901');
  });
}
