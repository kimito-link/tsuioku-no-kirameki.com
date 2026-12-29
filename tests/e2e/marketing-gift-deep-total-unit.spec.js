import { test, expect } from '@playwright/test';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../../src/lib/kick/kickChatParse.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// Twitch・Kick のマーケ分析「ギフト深掘り」を本物のブラウザに出し、「合計」カードの単位が一度だけ出るのを見る。
// 前は「600 Bits」のすぐ下にもう一度「Bits」とだけ出ていた。
const T0 = Date.parse('2026-12-16T11:00:00Z'); // 20:00 JST
const LV = { twitch: 'tw.rinkch.981429131600', kick: 'kk.rinkch.981429131600' };

/** @param {'twitch' | 'kick'} platform */
async function html(platform) {
  const p = platform === 'kick' ? 'kk' : 'tw';
  /** @type {any[]} */
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `${p}:${100 + (i % 3)}`, name: `v${i % 3}`, text: 'こんばんは', kind: 'text', platform, recordedAt: T0 + i * 20_000 });
  }
  const at = T0 + 12 * 60_000;
  const paid = platform === 'twitch'
    ? parseTwChatLine(`@badge-info=;badges=;bits=600;color=#1E90FF;display-name=Cheerer;emotes=;id=b1;mod=0;room-id=1;subscriber=0;tmi-sent-ts=${at};turbo=0;user-id=51;user-type= :cheerer!cheerer@cheerer.tmi.twitch.tv PRIVMSG #rinkch :Cheer600 がんばって`)
    : parseKickEvent(parsePusherFrame(JSON.stringify({ event: 'KicksGifted', channel: 'channel_55', data: JSON.stringify({ message: 'がんばれ', sender: { id: 9, username: 'Giver' }, gift: { gift_id: 'rage', name: 'Rage Quit', amount: 5000 } }) })), { chatroomId: '77', nowMs: at });
  rows.push({ id: 's0', name: 'g0', channelId: `${p}:900`, ...paid, platform, recordedAt: at });
  const comments = await exportCommentsFromStoredRows(rows, LV[platform]);
  const { giftEvents } = buildYtGiftBags(comments, LV[platform], { startedAt: T0, now: T0 + 60 * 60_000 });
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV[platform]), { platform, commentsForAnalytics: comments, giftEvents, programStartAtMs: T0 });
}

/** @type {Array<{ platform: 'twitch' | 'kick', value: string, unit: string }>} */
const CASES = [
  { platform: 'twitch', value: '600 Bits', unit: 'Bits' },
  { platform: 'kick', value: '5,000 KICKs', unit: 'KICKs' },
];

for (const width of [390, 1280]) {
  for (const c of CASES) {
    test(`${c.platform} のギフト深掘り: 「合計 ${c.value}」の下に単位をもう一度書かない (幅 ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
      await page.setContent(await html(c.platform));
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      // 畳んである章を、人が開いたときと同じに開く
      await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
      const card = page.locator('#mkt-gift-deep .mkt-gift-card', { has: page.locator('.mkt-gift-card__label', { hasText: /^合計$/ }) });
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeVisible();
      await expect(card.locator('.mkt-gift-card__value')).toHaveText(c.value);
      await expect(card.locator('.mkt-gift-card__hint')).toHaveText('このPCの記録に残った合計');
      await expect(card.locator('.mkt-gift-card__hint')).not.toHaveText(c.unit);
    });
  }
}
