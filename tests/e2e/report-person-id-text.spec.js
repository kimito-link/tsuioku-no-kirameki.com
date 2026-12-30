// report-person-id-text.spec.js — レポートに出る人の ID に、内部の印(mx: など)を出さない(2026-12-30)。
//   ミクチャの本物のレポートで「mx:数字」が約870か所、文字で出ていた。マーケ分析とコメント記録の章を本物のブラウザで開いて見る。
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { buildHtmlReportDocument } from '../../src/extension/popup/report/htmlReportDocument.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');
const LV = 'mx.123.456';

async function mixchReports() {
  const stored = Array.from({ length: 300 }, (_, i) => ({
    id: `c${i}`,
    channelId: i % 9 === 0 ? 'mx:n:匿名' : `mx:${16943400 + (i % 30)}`,
    name: i % 9 === 0 ? '匿名' : `ファン${i % 30}`,
    text: `わこつ${i}`,
    recordedAt: T + i * 1000,
    postedAtMs: T + i * 1000,
    platform: 'mixch',
    ...(i % 4 === 0 ? { kind: 'superchat', giftName: 'ハート', amount: 10, currency: 'MXCOIN' } : {})
  }));
  const comments = /** @type {any[]} */ (await exportCommentsFromStoredRows(stored, LV));
  const bags = buildYtGiftBags(comments, LV, { startedAt: T - 60_000, now: T + 3_600_000 });
  const marketing = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), {
    platform: 'mixch', contentKind: 'live', commentsForAnalytics: comments, giftSubAppHistory: bags.subApp
  });
  const saved = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => `chrome-extension://fake/${p}`, sendMessage: (_m, cb) => { if (typeof cb === 'function') cb(null); } },
    storage: { local: { get: async () => ({}), set: async () => {} } }
  });
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: false }));
  try {
    const record = await buildHtmlReportDocument(comments, { broadcastTitle: '雑談' }, '', LV, '', null, /** @type {any} */ ({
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
    return { marketing, record };
  } finally {
    globalThis.chrome = saved.chrome;
    globalThis.fetch = saved.fetch;
  }
}

for (const width of [390, 1280]) {
  test(`レポート/${width}: ミクチャの人の ID に内部の印が出ない・番号は残る`, async ({ page }) => {
    const { marketing, record } = await mixchReports();
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。

    await page.setContent(marketing);
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { x.open = true; }));
    await expect(page.locator('#mkt-gift-ledger')).toContainText('16943404');
    expect(await page.locator('body').innerText()).not.toMatch(/\bmx:/);

    await page.setContent(record);
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { x.open = true; }));
    const table = page.locator('#nl-report-comments-tbody');
    await expect(table).toContainText('ファン1（16943401）');
    await page.locator('#nl-report-comments-more-btn').click();
    await expect(table.locator('tr')).toHaveCount(300);
    expect(await table.innerText()).not.toMatch(/\bmx:/);
    expect(await page.locator('#sec-user-summary').innerText()).not.toMatch(/\bmx:/);
  });
}
