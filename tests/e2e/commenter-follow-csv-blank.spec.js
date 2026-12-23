import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { buildCommenterFollowCsvText } from '../../src/lib/commenterFollowAnalytics.js';
import { MARKETING_EMBED_NUMERIC_COMMENTERS_CAP } from '../../src/lib/marketingReportEmbed.js';

// マーケ分析の応援者の「CSV をダウンロード」を本物のブラウザで押し、落ちてきた CSV を読む。
// 集計(aggregateMarketingReport)はフォロワー数などを取れた人にしか付けないので、
// 取れていない人の列が 0 ではなく空欄になっていることを確かめる。
const comments = Array.from({ length: 40 }, (_, i) => ({
  id: `c-${i}`, liveId: 'lv123', commentNo: String(i + 1), text: 'すごい',
  userId: String(1001 + (i % 4)), nickname: `応援${i % 4}`,
  capturedAt: 1700000000000 + i * 10000, vpos: i * 1000, is184: false,
}));

test('応援者 CSV: フォロワー数を取っていない人は空欄、取れた人は数のまま', async ({ page }) => {
  const report = aggregateMarketingReport(comments, 'lv123');
  report.allNumericCommenters[0] = { ...report.allNumericCommenters[0], followerCount: 200, followeeCount: 0, userLevel: 20 };
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(buildMarketingDashboardHtml(report, { platform: 'niconico', contentKind: 'live', commentsForAnalytics: comments }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));
  const btn = page.locator('#mkt-commenter-follow-csv');
  await expect(btn).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), btn.click()]);
  expect(download.suggestedFilename()).toBe('commenter-follow-lv123.csv');
  const csv = (await readFile(await download.path(), 'utf8')).replace(/^\ufeff/, '');
  const [head, ...lines] = csv.split('\r\n');
  const cols = head.split(',');
  const rows = Object.fromEntries(lines.map(line => {
    const cells = line.split(',');
    return [cells[0], Object.fromEntries(cols.map((c, i) => [c, cells[i]]))];
  }));
  const fetched = report.allNumericCommenters[0].userId;
  expect(rows[fetched]).toMatchObject({ followerCount: '200', followeeCount: '0', userLevel: '20' });
  const others = Object.keys(rows).filter(id => id !== fetched);
  expect(others).toHaveLength(3);
  for (const id of others) {
    expect(rows[id]).toMatchObject({ followerCount: '', followeeCount: '', userLevel: '', followFetchedAt: '', commentCount: '10' });
  }
});

test('応援者 CSV: 配信者本人は入れず、コメント数の多い順に並ぶ(lib の CSV と同じ)', async ({ page }) => {
  // 1001 を配信者にする。コメント数は 1004 が一番多く、1001 は入れない
  const skewed = comments.map((c, i) => (i < 4 ? { ...c, userId: '1004', nickname: '応援3' } : c));
  const report = aggregateMarketingReport(skewed, 'lv123');
  await page.route('**/*', route => route.abort());
  await page.setContent(buildMarketingDashboardHtml(report, { platform: 'niconico', contentKind: 'live', commentsForAnalytics: skewed, broadcasterUserId: '1001' }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#mkt-commenter-follow-csv').click()]);
  const csv = (await readFile(await download.path(), 'utf8')).replace(/^\ufeff/, '');
  const ids = csv.split('\r\n').slice(1).map(line => line.split(',')[0]);
  expect(ids).not.toContain('1001');
  expect(ids).toEqual(['1004', '1002', '1003']);
  const lib = buildCommenterFollowCsvText(report.allNumericCommenters, { commenterFollowDataset: report.commenterFollowDataset, excludeUserId: '1001', includeBom: false });
  expect(csv).toBe(lib);
});

test('応援者 CSV: コメントの多い配信(heavy)でも「数値IDコメンター N名」の N 人ぶん全員が入る', async ({ page }) => {
  // 埋め込み JSON の allNumericCommenters が上位だけに縮む人数にする
  const people = MARKETING_EMBED_NUMERIC_COMMENTERS_CAP + 50;
  const many = Array.from({ length: people }, (_, i) => ({
    id: `m-${i}`, liveId: 'lv123', commentNo: String(i + 1), text: 'すごい',
    userId: String(2000 + i), nickname: `応援${i}`,
    capturedAt: 1700000000000 + i * 1000, vpos: i * 100, is184: false,
  }));
  const report = aggregateMarketingReport(many, 'lv123');
  await page.route('**/*', route => route.abort());
  await page.setContent(buildMarketingDashboardHtml(report, { platform: 'niconico', contentKind: 'live', commentsForAnalytics: many, broadcasterUserId: '2000', slimForHeavyExport: true }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));
  const label = await page.locator('#mkt-commenter-follow-analytics .mkt-cfa-stat', { hasText: '数値IDコメンター' }).locator('strong').textContent();
  const n = Number(String(label).replace(/[^0-9]/g, ''));
  expect(n).toBe(people - 1);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#mkt-commenter-follow-csv').click()]);
  const csv = (await readFile(await download.path(), 'utf8')).replace(/^\ufeff/, '');
  expect(csv.split('\r\n').slice(1)).toHaveLength(n);
  const lib = buildCommenterFollowCsvText(report.allNumericCommenters, { commenterFollowDataset: report.commenterFollowDataset, excludeUserId: '2000', includeBom: false });
  expect(csv).toBe(lib);
});
