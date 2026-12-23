import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';

// Twitch のマーケ分析を本物のブラウザに出し、「声をかけてくれた人」の金額の札を見る。
// 42人でレイドしてきた人が 100 Bits も贈ると、人数が Bits に足されて「142 Bits」と出ていた。
const T = Date.parse('2026-12-20T12:00:00.000Z');
const LINES = [
  '@display-name=Raider;id=r1;login=raider;msg-id=raid;msg-param-viewerCount=42;system-msg=42\\sraiders;tmi-sent-ts=1;user-id=8 :tmi.twitch.tv USERNOTICE #c',
  '@bits=100;display-name=Raider;id=c1;login=raider;tmi-sent-ts=1;user-id=8 :raider!raider@raider.tmi.twitch.tv PRIVMSG #c :Cheer100 がんばって',
  '@display-name=Viewer;id=t1;login=viewer;tmi-sent-ts=1;user-id=11 :viewer!viewer@viewer.tmi.twitch.tv PRIVMSG #c :こんばんは',
];
const rows = LINES.map((line, i) => exportCommentFromStoredRow(
  { ...parseTwChatLine(line), recordedAt: T + i * 60_000, platform: 'twitch' }, i, 'tw-raid-bits', {},
));

test('マーケ分析: レイドの人数を Bits に足さない(42人 + 100 Bits → 100 Bits)', async ({ page }) => {
  await page.route('**/*', route => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'tw-raid-bits'), {
    platform: 'twitch', contentKind: 'live', commentsForAnalytics: rows,
  }));
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));

  const thanks = page.locator('#mkt-op-thanks');
  const tag = thanks.locator('.mkt-op-tag--gold', { hasText: 'Bits' });
  await tag.first().scrollIntoViewIfNeeded();
  await expect(tag).toHaveCount(1);
  await expect(tag).toHaveText('Bits・サブスク 100 Bits');
  await expect(thanks).not.toContainText('142 Bits');
});
