import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { parseTcEvent } from '../../src/lib/twitcasting/tcParse.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';

// Twitch のマーケ分析を本物のブラウザに出し、「Bits・サブスクの履歴」のまとめ贈りのギフトサブを見る。
// 5件まとめて贈った人が、送り主別「ギフトサブ ×5 ×1」・アイテム別「ギフトサブ ×5×1」と × が2つ並んで出ていた。
// 数の書き方: 送り主別は回数「N回」、アイテム別は個数「×N」(名前に個数が入っていれば回数「N回」)。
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
  test(`マーケ分析: まとめ贈りのギフトサブは「ギフトサブ 5件 1回」(× を2つ並べない・幅 ${width})`, async ({ page }) => {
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
    await expect(senderItems.filter({ hasText: '5件' })).toHaveText(/^ギフトサブ 5件 1回\s*—$/);
    await expect(senderItems.filter({ hasNotText: '5件' })).toHaveText(/^ギフトサブ 1回\s*—$/); // 1件ずつも回数
    await expect(ledger.locator('.mkt-gift-ledger-item__name')).toContainText(['ギフトサブ 5件']);
    await expect(ledger).not.toContainText('ギフトサブ ×5');
    await expect(page.locator('#mkt-supporters-gifts')).toContainText('ギフトサブ 5件');
  });
}

// ツイキャス: サービス自身の名前「お茶ｘ10」のうしろに、送り主別「×2」(回数)・アイテム別「×20」(個数)が付き、
//   「お茶ｘ10 ×2」「お茶ｘ10×20」と掛け算に見えていた。名前に個数が入っているので、どちらも回数「2回」で書く。
const tcGift = (/** @type {string} */ id, /** @type {string} */ name) => parseTcEvent({
  type: 'gift', id, message: '(+🍡20)', plainMessage: '', isPaidGift: true,
  item: { name, image: 'https://twitcasting.tv/img/gift/tea10.png', showsSenderInfo: true },
  sender: { id: 'c:viewer2', name: '視聴者2', screenName: 'c:viewer2' }, createdAt: T, score_items: [{ title: '🍡', text: '20' }],
}, { user: 'host_a', nowMs: T });

for (const width of [390, 1280]) {
  test(`マーケ分析: ツイキャスの「お茶ｘ10」を2回は「お茶ｘ10 2回」(× を重ねない・幅 ${width})`, async ({ page }) => {
    const lv = 'tc.host_a.981429131700';
    const stored = [tcGift('a1.b', 'お茶ｘ10'), tcGift('a2.b', 'お茶ｘ10')].map((r, i) => ({ ...r, recordedAt: T + i * 60_000, platform: 'twitcasting' }));
    const comments = await exportCommentsFromStoredRows(stored, lv);
    const bags = buildYtGiftBags(comments, lv, { startedAt: T - 60_000, now: T + 3_600_000 });
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
    await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), {
      platform: 'twitcasting', contentKind: 'live', commentsForAnalytics: comments, giftSubAppHistory: bags.subApp,
    }));
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

    const ledger = page.locator('#mkt-gift-ledger');
    await ledger.scrollIntoViewIfNeeded();
    await expect(ledger.locator('.mkt-gift-sender-item')).toHaveText([/^お茶ｘ10 2回\s/]);
    await expect(ledger.locator('.mkt-gift-ledger-item')).toHaveText([/^お茶ｘ10 2回/]);
    await expect(ledger).toContainText('「回」は投げた回数');
    await expect(ledger).not.toContainText(/ｘ10\s*×/);
  });
}
