import { test, expect } from '@playwright/test';
import { buildMediaKitDocument } from '../../src/lib/mediaKitExport.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { parseTwChatLine } from '../../src/lib/twitch/twIrcParse.js';
import { abCommentRow, parseAbCommentBatch } from '../../src/lib/abema/abParse.js';
import { exportCommentFromStoredRow } from '../../src/lib/youtube/exportStoredComments.js';

// メディアキットを本物のブラウザに出し、ギフトの出し方が分析レポートとそろっているかを見る。
//   ABEMA: ギフトが無いのに「ギフト（累計）0pt / 0 件」の行と、中身の無い「🎁 ギフト応援」の欄が出ていた。
//   Twitch: 金額の出ないサブスクが「0 Bits・1 件」と出ていた(分析レポートは「—」)。
const NOW = Date.parse('2026-12-22T14:00:00.000Z');
const MIN = 60_000;
const START = NOW - 2 * 24 * 60 * MIN;

/** @param {string} lv @param {{ giftEvents?: any[], comments?: any[], platformId: string }} input */
async function kitHtml(lv, { giftEvents = [], comments = [], platformId }) {
  const store = { [`nls_gift_events_${lv}`]: giftEvents };
  const summaries = [0, 1, 2].map((i) => ({
    liveId: lv, capturedAt: START + i * MIN, recording: true, viewerCommentCount: 2, uniqueKnownCommenters: 2,
    giftUserCount: 0, peakConcurrentEstimate: 10, officialCommentCount: 5, officialViewerCount: 10,
  }));
  const { html } = await buildMediaKitDocument({
    nowMs: NOW,
    storageGet: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    readAllCommentsForLive: async () => comments,
    withTimeout: async (p) => p,
    resolveProfileMap: async () => ({}),
    platformId,
    openDb: async () => ({ close() {} }),
    listLiveIds: async () => [lv],
    listSummaryForLive: async () => summaries,
  });
  return html;
}

/** @param {any[]} stored @param {string} lv @param {string} platform */
const exportRows = (stored, lv, platform) =>
  stored.map((item, i) => exportCommentFromStoredRow({ ...item, recordedAt: START + (i + 1) * MIN, platform }, i, lv, {}));

async function abemaHtml() {
  const batch = parseAbCommentBatch({
    comments: [
      { id: 'abm1.chat.a1', message: 'こんばんは', createdAtMs: START + MIN, userId: 'A2AmVn58ed3nrb' },
      { id: 'abm1.chat.a2', message: 'おもしろい', createdAtMs: START + 2 * MIN, userId: 'B3BnWo69fe4osc' },
    ],
  });
  const stored = (batch?.messages || []).map((m) => abCommentRow(m, { pageLogin: 'n-abema-news', nowMs: START + 3 * MIN }));
  const lv = 'lv900000000301';
  return kitHtml(lv, { comments: exportRows(stored, lv, 'abema'), platformId: 'abema' });
}

async function twitchSubHtml() {
  const cheer = '@bits=300;display-name=alice;id=c1;login=alice;tmi-sent-ts=1;user-id=11 :alice!alice@alice.tmi.twitch.tv PRIVMSG #c :Cheer300 がんばって';
  const sub =
    '@badge-info=subscriber/1;display-name=carol;id=s1;login=carol;msg-id=sub;msg-param-cumulative-months=1;msg-param-sub-plan=1000;tmi-sent-ts=1;user-id=13 :tmi.twitch.tv USERNOTICE #c :よろしく';
  const lv = 'lv900000000202';
  const rows = exportRows([parseTwChatLine(cheer), parseTwChatLine(sub)], 'tw-kit', 'twitch');
  return kitHtml(lv, { giftEvents: buildYtGiftBags(rows, lv, { startedAt: START, now: NOW }).giftEvents, comments: rows, platformId: 'twitch' });
}

for (const width of [390, 1280]) {
  test(`メディアキット: ABEMA はギフトの行と欄を出さない・Twitch のサブスクは「—」(幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', (route) => route.abort()); // 合成データだけ。外部通信は不要。

    await page.setContent(await abemaHtml());
    await expect(page.locator('tbody th', { hasText: 'コメント数（累計）' })).toBeVisible();
    await expect(page.locator('tbody th', { hasText: 'ギフト（累計）' })).toHaveCount(0);
    const abSupporters = page.locator('.supporters');
    await abSupporters.scrollIntoViewIfNeeded();
    await expect(abSupporters.locator('h3', { hasText: '💬 コメント応援' })).toBeVisible();
    await expect(abSupporters.locator('h3', { hasText: '🎁 ギフト応援' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('0pt / 0 件');

    await page.setContent(await twitchSubHtml());
    const giftRow = page.locator('tbody tr', { has: page.locator('th', { hasText: 'ギフト（累計）' }) });
    await expect(giftRow.locator('td').first()).toHaveText('300 Bits / 2 件');
    const giftCol = page.locator('.s-col', { has: page.locator('h3', { hasText: '🎁 ギフト応援' }) });
    await giftCol.scrollIntoViewIfNeeded();
    await expect(giftCol.locator('.s-value')).toHaveText(['300 Bits・1 件', '—・1 件']);
    await expect(page.locator('body')).not.toContainText(/(?:^|[^0-9,])0 Bits/); // 「300 Bits」の中の「0 Bits」は数えない
  });
}
