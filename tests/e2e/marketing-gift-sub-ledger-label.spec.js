import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';

// Twitch のマーケ分析を本物のブラウザに出し、「Bits・サブスクの履歴」のまとめ贈りのギフトサブを見る。
// 5件まとめて贈った人が、送り主別「ギフトサブ ×5 ×1」・アイテム別「ギフトサブ ×5×1」と × が2つ並んで出ていた。
const T = Date.parse('2026-12-20T12:00:00.000Z');
const LV = 'tw-gift-sub-ledger';
const LINES = [
  '@badges=;display-name=Minmin;id=m1;login=minmin;msg-id=submysterygift;msg-param-mass-gift-count=5;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=1;user-id=42 :tmi.twitch.tv USERNOTICE #c',
  '@badges=;display-name=Pair;id=p1;login=pair;msg-id=subgift;msg-param-recipient-display-name=solo;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=2;user-id=7 :tmi.twitch.tv USERNOTICE #c',
];
const rows = LINES.map((line, i) => exportCommentFromStoredRow(
  { ...parseTwChatLine(line), recordedAt: T + i * 60_000, platform: 'twitch' }, i, LV, {},
));
const { subApp } = buildYtGiftBags(rows, LV, { startedAt: T - 60_000, now: T + 3_600_000 });

for (const width of [390, 1280]) {
  test(`マーケ分析: まとめ贈りのギフトサブは「ギフトサブ 5件 ×1」(× を2つ並べない・幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
    await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(rows, LV), {
      platform: 'twitch', contentKind: 'live', commentsForAnalytics: rows, giftSubAppHistory: subApp,
    }));
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

    const ledger = page.locator('#mkt-gift-ledger');
    await ledger.scrollIntoViewIfNeeded();
    await expect(ledger.locator('h2')).toHaveText('Bits・サブスクの履歴');
    const senderItems = ledger.locator('.mkt-gift-sender-item');
    await senderItems.first().scrollIntoViewIfNeeded();
    await expect(senderItems.filter({ hasText: '5件' })).toHaveText(/^ギフトサブ 5件 ×1\s*—$/);
    await expect(senderItems.filter({ hasNotText: '5件' })).toHaveText(/^ギフトサブ ×1\s*—$/); // 1件ずつは今まで通り
    await expect(ledger.locator('.mkt-gift-ledger-item__name')).toContainText(['ギフトサブ 5件']);
    await expect(ledger).not.toContainText('ギフトサブ ×5');
    await expect(page.locator('#mkt-supporters-gifts')).toContainText('ギフトサブ 5件');
  });
}
