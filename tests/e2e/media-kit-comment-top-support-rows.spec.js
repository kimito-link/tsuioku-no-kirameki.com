import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { buildMediaKitSupporters } from '../../src/lib/mediaKitStats.js';
import { buildMediaKitHtml } from '../../src/lib/mediaKitHtml.js';

// 「レポート」に入るメディアキットの章(「詳しい分析（従来のグラフと表）」の中)を本物のブラウザに出し、「💬 コメント応援」の件数を見る。
// SHOWROOM でコメント7件・ギフト1回の人が「8 件」と出て、コメントだけ7件の人より上に並んでいた(ギフトの行もコメントに数えていた)。
const T0 = Date.parse('2026-12-27T11:00:00.000Z');
const LID = 'lv900000000123';

/** @param {string} name @param {number} from @param {number} n */
function chats(name, from, n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${name}-${i}`,
    liveId: LID,
    commentNo: String(from + i + 1),
    text: `こんばんは ${i}`,
    userId: `sr:${name}`,
    nickname: name,
    capturedAt: T0 + (from + i) * 60_000,
    ytKind: 'text',
    ytPlatform: 'showroom',
  }));
}

function html() {
  const comments = [
    ...chats('gifter', 0, 7),
    { id: 'gift-1', liveId: LID, commentNo: '100', text: 'ハート ×10', userId: 'sr:gifter', nickname: 'gifter', capturedAt: T0 + 8 * 60_000, ytKind: 'superchat', ytAmount: 100, ytCurrency: 'SRPT', ytGiftName: 'ハート', ytGiftCount: 10, ytPlatform: 'showroom' },
    ...chats('talker', 20, 7),
  ];
  const supporters = buildMediaKitSupporters({ commentRowsByLive: { [LID]: comments } });
  const mediaKitHtml = buildMediaKitHtml(/** @type {any} */ ({ windows: [], broadcaster: null, supporters }), { generatedAtMs: T0, platformId: 'showroom' });
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LID, {}), {
    platform: 'showroom',
    commentsForAnalytics: comments,
    sessionSummaryRows: [],
    mediaKitHtml,
  });
}

for (const width of [390, 1280]) {
  test(`メディアキットのコメント応援: ギフトの行をコメントに数えない (幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
    await page.setContent(html());
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    // メディアキットの章は「詳しい分析（従来のグラフと表）」の中にある。人と同じく見出しを押して開く
    await page.locator('#mkt-appendix > summary').click();
    await expect(page.locator('#mkt-appendix')).toHaveAttribute('open', '');
    const col = page.locator('#mkt-media-kit .s-col', { hasText: 'コメント応援' });
    await col.scrollIntoViewIfNeeded();
    await expect(col).toBeVisible();
    await expect(col.locator('.s-row', { hasText: 'gifter' }).locator('.s-value')).toHaveText('7 件・1 配信');
    await expect(col.locator('.s-row', { hasText: 'talker' }).locator('.s-value')).toHaveText('7 件・1 配信');
    await expect(col).not.toContainText('8 件');
  });
}
