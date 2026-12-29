// report-all-comments-csv.spec.js — コメントが 2,500 件を超える配信でも、レポートの「コメント記録」の章の
//   「CSV をダウンロード」で全件を取り出せるか(2026-12-29)。以前はボタンが消え、もう無い「拡張パネルから JSON/マーケ分析の CSV」を案内していた。
//   本物の buildHtmlReportDocument(マーケの1章として作るのと同じ embedForMarketing)を buildMarketingDashboardHtml に入れ、
//   スマホ(390)と PC(1280)の幅で開いてボタンを押し、落ちてきた CSV の行数・中身を読む。
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { buildHtmlReportDocument } from '../../src/extension/popup/report/htmlReportDocument.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { buildReportCommentsCsv } from '../../src/lib/reportCommentsCsv.js';

const N = 6_000; // 2,500 件を超え、全件の CSV を作る小分け(5,000 行)が2回以上になる数
const T0 = Date.parse('2026-12-28T12:00:00.000Z');
const ROWS = Array.from({ length: N }, (_, i) => ({
  liveId: 'lv1',
  commentNo: String(i + 1),
  userId: i % 11 === 0 ? null : String(10_000 + (i % 300)),
  nickname: `なまえ${i % 300}`,
  text: i % 13 === 0 ? `"引用", と改行\nを含む ${i}` : `コメント${i}`,
  vpos: i * 100,
  capturedAt: T0 + i * 500
}));
const SNAPSHOT = {
  url: 'https://live.nicovideo.jp/watch/lv1', title: '全件 CSV', broadcastTitle: '全件 CSV', broadcasterName: '配信者',
  broadcasterUserId: '999', tags: [], metas: [], noopenerLinks: [], links: [], scripts: []
};

/** HTML レポートは chrome.storage と fetch を読むので、この試験の間だけ空の代わりを置く */
async function buildDashboardHtml() {
  const saved = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => `chrome-extension://fake/${p}`, sendMessage: (_m, cb) => { if (typeof cb === 'function') cb(null); }, lastError: undefined },
    storage: { local: { get: async () => ({}), set: async () => {} } }
  });
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: false }));
  try {
    const htmlReportHtml = await buildHtmlReportDocument(ROWS, SNAPSHOT, '', 'lv1', 'https://live.nicovideo.jp/watch/lv1', null, {
      readOfficialEventDomBundleFromStorage: async () => null,
      resolveBroadcasterProfileModel: async () => null,
      withTimeout: (p) => p,
      readAllCommentsForLive: async () => [],
      yieldToBrowserPaint: async () => {},
      getCachedAnonymousIdenticonDataUrl: () => '',
      watchMetaSnapshot: null,
      inlinePassive: false,
      embedForMarketing: true,
      watchSnapshotStorageKey: (lid) => `watch_snapshot_${lid}`
    });
    const report = aggregateMarketingReport(ROWS, 'lv1', { broadcasterUserId: '999' });
    return buildMarketingDashboardHtml(report, { commentsForAnalytics: ROWS, htmlReportHtml, slimForHeavyExport: true });
  } finally {
    globalThis.chrome = saved.chrome;
    globalThis.fetch = saved.fetch;
  }
}

for (const width of [390, 1280]) {
  test(`レポート/${width}: ${N} 件の配信でも「CSV をダウンロード」が見えて押せ、全件が落ちる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。画像・外部通信は不要。
    await page.setContent(await buildDashboardHtml());
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));

    const section = page.locator('#mkt-html-report #sec-all-comments');
    await expect(section.locator('.nl-report-comments-heavy-note')).toHaveText(
      `コメントが ${N} 件あるため、表は先頭 80 件だけにしています。全 ${N} 件は「CSV をダウンロード」で取り出せます。`
    );
    await expect(section).not.toContainText('JSON/マーケ分析の CSV');

    const btn = section.locator('#nlReportCsvDownloadBtn');
    await expect(btn).toHaveText('CSV をダウンロード');
    await expect(btn).toBeVisible();
    // 見える所に出して真ん中を押すとボタン自身に当たる(ほかの物に隠れていない・はみ出して切れていない)
    const hitsItself = await btn.evaluate((el) => {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 0 && r.height > 0 && r.right <= window.innerWidth && !!hit && (hit === el || el.contains(hit));
    });
    expect(hitsItself).toBe(true);

    const [download] = await Promise.all([page.waitForEvent('download'), btn.click()]);
    expect(download.suggestedFilename()).toBe('tsuioku-comments-lv1.csv');
    const raw = await readFile(await download.path(), 'utf8');
    expect(raw.startsWith('\ufeff')).toBe(true);
    // 2,500 件以下のときと同じ組み立て・同じ列で、全件が入っている。
    //   CSV は HTML の <pre> の文字から取るので、ブラウザが HTML を読むときに改行(CRLF・CR)を LF にそろえる(HTML の決まり)。
    //   2,500 件以下の CSV も同じ <pre> から取るので同じ(この PR では変えていない)。そろえた後の字で比べる。
    const body = raw.slice(1);
    expect(body).toBe(buildReportCommentsCsv(ROWS).replace(/\r\n?/g, '\n'));
    expect(body.split('\n').filter((line) => /^\d+,/.test(line))).toHaveLength(N);
  });
}
