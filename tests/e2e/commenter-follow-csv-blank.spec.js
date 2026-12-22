import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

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
