import { test, expect } from '@playwright/test';
import { buildMediaKitDocument } from '../../src/lib/mediaKitExport.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';

// Twitch のメディアキットを本物のブラウザに出し、「ギフト（累計）」と「🎁 ギフト応援」の額の単位を見る。
// Bits の数を「400 pt」と書いていた(ニコ生の pt と同じ書き方)。
const NOW = Date.parse('2026-12-22T14:00:00.000Z');
const MIN = 60_000;
const START = NOW - 2 * 24 * 60 * MIN;
const LV = 'lv900000000101';
/** @param {string} id @param {number} bits @param {string} login @param {string} uid */
const cheer = (id, bits, login, uid) =>
  `@bits=${bits};display-name=${login};id=${id};login=${login};tmi-sent-ts=1;user-id=${uid} :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #c :Cheer${bits} がんばって`;
const rows = [cheer('c1', 300, 'alice', '11'), cheer('c2', 100, 'bob', '12')].map((line, i) => exportCommentFromStoredRow(
  { ...parseTwChatLine(line), recordedAt: START + (i + 1) * MIN, platform: 'twitch' }, i, 'tw-kit', {},
));
const store = { [`nls_gift_events_${LV}`]: buildYtGiftBags(rows, LV, { startedAt: START, now: NOW }).giftEvents };
const summaries = [0, 1, 2].map((i) => ({
  liveId: LV, capturedAt: START + i * MIN, recording: true, viewerCommentCount: 2, uniqueKnownCommenters: 2,
  giftUserCount: 2, peakConcurrentEstimate: 10, officialCommentCount: 5, officialViewerCount: 10,
}));

test('メディアキット: Twitch の Bits を「pt」と書かない(300 + 100 Bits → 400 Bits)', async ({ page }) => {
  const { html } = await buildMediaKitDocument({
    nowMs: NOW,
    storageGet: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    readAllCommentsForLive: async () => [],
    withTimeout: async (p) => p,
    resolveProfileMap: async () => ({}),
    platformId: 'twitch',
    openDb: async () => ({ close() {} }),
    listLiveIds: async () => [LV],
    listSummaryForLive: async () => summaries,
  });
  await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。
  await page.setContent(html);

  const giftRow = page.locator('tbody tr', { has: page.locator('th', { hasText: 'ギフト（累計）' }) });
  await giftRow.scrollIntoViewIfNeeded();
  await expect(giftRow.locator('td').first()).toHaveText('400 Bits / 2 件');
  await expect(page.locator('.supporters .s-value')).toHaveText(['300 Bits・1 件', '100 Bits・1 件']);
  await expect(page.locator('body')).not.toContainText('400 pt');
});
