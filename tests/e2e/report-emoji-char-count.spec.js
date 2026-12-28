// report-emoji-char-count.spec.js — レポートの字数で絵文字を見た目どおり1字と数えるか(2026-12-28)。
//   UTF-16 の .length で数えていたので「草🌱」が3字、「がんばれ👍🏻」が8字と出ていた。
//   本物の buildHtmlReportDocument(HTML レポート)と buildMarketingDashboardHtml(マーケ分析)の出力を
//   スマホ(390)と PC(1280)の幅で開き、画面に見える字数のセルを読む。
import { test, expect } from '@playwright/test';
import { buildHtmlReportDocument } from '../../src/extension/popup/report/htmlReportDocument.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

const T0 = Date.parse('2026-12-28T12:00:00.000Z');
const TEXTS = [
  ['1001', 'こんばんは'], ['1002', 'わこつ🎉'], ['1003', '草🌱'], ['a:h1', '初見です！よろしくお願いします🙇‍♀️'],
  ['1001', 'がんばれ👍🏻'], ['1004', '🇯🇵代表応援してます'], ['1002', 'かわいい❤️'], ['1005', 'wwwww'],
  ['1003', '👨‍👩‍👧家族で見てます'], ['1006', '８８８８８'], ['1001', '神回すぎる😭😭😭'], ['a:h2', '🍣']
];
const ROWS = TEXTS.map(([userId, text], i) => ({ liveId: 'lv1', userId, text, capturedAt: T0 + i * 60_000, commentNo: i + 1 }));
// 見た目の字数: 5,4,2,16,5,9,5,5,8,5,8,1 → 合計 73・平均 6.08・中央 5・最大 16(.length だと 97・8.08・5.5・20)
const SNAPSHOT = {
  url: 'https://live.nicovideo.jp/watch/lv1', title: '字数の確かめ', broadcastTitle: '字数の確かめ', broadcasterName: '配信者',
  broadcasterUserId: '999', tags: [], metas: [], noopenerLinks: [], links: [], scripts: []
};

/** HTML レポートは chrome.storage と fetch を読むので、この試験の間だけ空の代わりを置く */
async function buildReportHtml() {
  const saved = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => `chrome-extension://fake/${p}`, sendMessage: (_m, cb) => { if (typeof cb === 'function') cb(null); }, lastError: undefined },
    storage: { local: { get: async () => ({}), set: async () => {} } }
  });
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: false }));
  try {
    return await buildHtmlReportDocument(ROWS, SNAPSHOT, '', 'lv1', 'https://live.nicovideo.jp/watch/lv1', null, {
      readOfficialEventDomBundleFromStorage: async () => null,
      resolveBroadcasterProfileModel: async () => null,
      withTimeout: (p) => p,
      readAllCommentsForLive: async () => [],
      yieldToBrowserPaint: async () => {},
      getCachedAnonymousIdenticonDataUrl: () => '',
      watchMetaSnapshot: null,
      inlinePassive: false
    });
  } finally {
    globalThis.chrome = saved.chrome;
    globalThis.fetch = saved.fetch;
  }
}

/** @param {import('@playwright/test').Page} page @param {string} html @param {number} width */
async function open(page, html, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.route('**/*', (route) => route.abort()); // 合成データだけ。画像・外部通信は不要。
  await page.setContent(html);
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
}

/** 見える所に出して、その真ん中を押すとそのセル自身に当たる(ほかの物に隠れていない・はみ出して切れていない) @param {import('@playwright/test').Locator} cell */
async function expectReadable(cell) {
  await expect(cell).toBeVisible();
  const hitsItself = await cell.evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.width > 0 && r.height > 0 && !!hit && (hit === el || el.contains(hit));
  });
  expect(hitsItself).toBe(true);
}

for (const width of [390, 1280]) {
  test(`HTML レポート/${width}: 本文の平均・中央値・最大字数と累計字数で絵文字を1字と数える`, async ({ page }) => {
    await open(page, await buildReportHtml(), width);
    for (const [label, value] of [['本文の平均字数', '6.08'], ['本文の中央値字数', '5'], ['本文の最大字数', '16']]) {
      const cell = page.locator('tr', { has: page.locator('th', { hasText: new RegExp(`^${label}$`) }) }).locator('td');
      await expect(cell).toHaveText(value);
      await expectReadable(cell);
    }
    // 「草🌱」と「👨‍👩‍👧家族で見てます」の人は 2 + 8 = 10 字(.length だと 3 + 15 = 18)
    await expect(page.getByRole('cell', { name: '10（平均 5）', exact: true })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: '18（平均 9）', exact: true })).toHaveCount(0);
  });

  test(`マーケ分析/${width}: 平均文字数（trim）と中央値文字数で絵文字を1字と数える`, async ({ page }) => {
    const report = aggregateMarketingReport(ROWS, 'lv1', { broadcasterUserId: '999' });
    await open(page, buildMarketingDashboardHtml(report, { commentsForAnalytics: ROWS }), width);
    for (const [label, value] of [['平均文字数（trim）', '6.1'], ['中央値文字数', '5']]) {
      const kpi = page.locator('.mkt-kpi', { has: page.locator('.mkt-kpi__label', { hasText: label }) });
      const val = kpi.locator('.mkt-kpi__val');
      await expect(val).toHaveText(value);
      await expectReadable(val);
    }
    await expect(page.getByText('平均 6.1字 / 中央 5字', { exact: true })).toHaveCount(1);
  });
}
