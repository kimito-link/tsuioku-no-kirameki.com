import { test, expect } from '@playwright/test';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../../src/lib/kick/kickChatParse.js';
import { exportCommentsFromStoredRows } from '../../src/lib/youtube/exportStoredComments.js';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

// Twitch・Kick のマーケ分析の時刻の章を本物のブラウザに出し、Bits・KICKs の金額の書き方を見る。
// 前は「20:12 に Bits 10000」と桁区切りなしで単位が前だった(同じレポートの応援の章は「10,000 Bits」)。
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
    ? parseTwChatLine(`@badge-info=;badges=;bits=10000;color=#1E90FF;display-name=Cheerer;emotes=;id=b1;mod=0;room-id=1;subscriber=0;tmi-sent-ts=${at};turbo=0;user-id=51;user-type= :cheerer!cheerer@cheerer.tmi.twitch.tv PRIVMSG #rinkch :Cheer10000 がんばって`)
    : parseKickEvent(parsePusherFrame(JSON.stringify({ event: 'KicksGifted', channel: 'channel_55', data: JSON.stringify({ message: 'がんばれ', sender: { id: 9, username: 'Giver' }, gift: { gift_id: 'rage', name: 'Rage Quit', amount: 5000 } }) })), { chatroomId: '77', nowMs: at });
  rows.push({ id: 's0', name: 'g0', channelId: `${p}:900`, ...paid, platform, recordedAt: at });
  const comments = await exportCommentsFromStoredRows(rows, LV[platform]);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV[platform]), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
}

/** @type {Array<{ platform: 'twitch' | 'kick', title: string, want: string, old: string }>} */
const CASES = [
  { platform: 'twitch', title: 'Bits・サブスク・レイドの時刻', want: '20:12 に 10,000 Bits（この分の記録）', old: 'Bits 10000' },
  { platform: 'kick', title: 'KICKs とサブスクの時刻', want: '20:12 に 5,000 KICKs（この分の記録）', old: 'KICKs 5000' },
];

for (const width of [390, 1280]) {
  for (const c of CASES) {
    test(`${c.platform} の時刻の章: 金額は「${c.want.split(' に ')[1].replace('（この分の記録）', '')}」で書く (幅 ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
      await page.setContent(await html(c.platform));
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      // 畳んである章を、人が開いたときと同じに開く
      await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { /** @type {HTMLDetailsElement} */ (x).open = true; }));
      const sec = page.locator('#mkt-streamer-moments');
      await sec.scrollIntoViewIfNeeded();
      await expect(sec).toBeVisible();
      await expect(sec.locator('h2')).toHaveText(c.title);
      await expect(sec.locator('li', { hasText: c.want })).toBeVisible();
      await expect(sec).not.toContainText(c.old);
    });
  }
}
