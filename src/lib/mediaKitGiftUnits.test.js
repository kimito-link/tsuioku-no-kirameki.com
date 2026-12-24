/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parsePurchaseAmount } from './youtube/ytChatParse.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { buildMediaKitDocument } from './mediaKitExport.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { appendGiftEvents } from './giftEventStore.js';

// メディアキットの「ギフト（累計）」と「🎁 ギフト応援」の額を、そのサービスの単位で書く。
//   ニコ生以外のギフトの記録(nls_gift_events_<lv>)の point は、ytGiftToNico.js が Twitch は Bits の数・
//   YouTube は円にしたおよその額で入れる。以前はどのサービスでも「pt」と書いていた(Twitch の 300 Bits が「300 pt」)。
//   行は本物の形(Twitch は IRC の行を parseTwChatLine で読む・YouTube は「￥1,000」を parsePurchaseAmount で読む)から
//   ytGiftToNico.js の buildYtGiftBags で保存の形に直し、マーケ出力と同じ buildMediaKitDocument に通す。

const NOW = Date.parse('2026-12-22T14:00:00.000Z');
const MIN = 60_000;
const START = NOW - 2 * 24 * 60 * MIN;

/** popup が 60 秒ごとに書く記録の行(nls_broadcast_summary_v1)。 @param {string} liveId @param {number} at */
const summaryRow = (liveId, at) => ({
  liveId,
  capturedAt: at,
  recording: true,
  commentStorageCount: 0,
  viewerCommentCount: 2,
  uniqueKnownCommenters: 2,
  giftUserCount: 2,
  peakConcurrentEstimate: 10,
  officialCommentCount: 5,
  officialViewerCount: 10,
});

/** @param {string} lv @param {any[]} rows @param {string} platformId */
function kitTextFromRows(lv, rows, platformId) {
  return kitText(lv, buildYtGiftBags(rows, lv, { startedAt: START, now: NOW }).giftEvents, platformId);
}

/** @param {string} lv @param {any[]} giftEvents 保存の形(nls_gift_events_<lv>) @param {string} platformId */
async function kitText(lv, giftEvents, platformId) {
  /** @type {Record<string, unknown>} */
  const store = { [`nls_gift_events_${lv}`]: giftEvents };
  const summaries = [0, 1, 2].map((i) => summaryRow(lv, START + i * MIN));
  const { html } = await buildMediaKitDocument({
    nowMs: NOW,
    storageGet: async (/** @type {string[]} */ keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    readAllCommentsForLive: async () => [],
    withTimeout: async (/** @type {Promise<any>} */ p) => p,
    resolveProfileMap: async () => ({}),
    platformId,
    openDb: async () => /** @type {any} */ ({ close() {} }),
    listLiveIds: async () => [lv],
    listSummaryForLive: async () => summaries,
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const giftRow = [...doc.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th')?.textContent === 'ギフト（累計）');
  return {
    giftCell: giftRow?.querySelectorAll('td')[0]?.textContent || '',
    supporterValues: [...doc.querySelectorAll('.s-value')].map((n) => n.textContent),
  };
}

/** @param {string} id @param {number} bits @param {string} login @param {string} uid */
const cheer = (id, bits, login, uid) =>
  `@bits=${bits};display-name=${login};id=${id};login=${login};tmi-sent-ts=1;user-id=${uid} :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #c :Cheer${bits} がんばって`;

describe('メディアキットのギフトの額: そのサービスの単位で書く', () => {
  it('Twitch: Bits の数は「Bits」と書き、「pt」と書かない', async () => {
    const rows = [cheer('c1', 300, 'alice', '11'), cheer('c2', 100, 'bob', '12')].map((line, i) => {
      const item = parseTwChatLine(line);
      if (!item) throw new Error('parse failed');
      return exportCommentFromStoredRow({ ...item, recordedAt: START + (i + 1) * MIN, platform: 'twitch' }, i, 'tw-kit', {});
    });
    // 前提: Twitch の Cheer は Bits の数を金額の欄に持つ
    expect(rows[0]).toMatchObject({ ytKind: 'superchat', ytAmount: 300, ytCurrency: 'BITS', ytPlatform: 'twitch' });
    const kit = await kitTextFromRows('lv900000000101', rows, 'twitch');
    expect(kit.giftCell).toBe('400 Bits / 2 件');
    expect(kit.supporterValues).toEqual(['300 Bits・1 件', '100 Bits・1 件']);
  });

  it('YouTube: 円にしたおよその額は「円」と書き(マーケの章と同じ)、「pt」と書かない', async () => {
    const lv = computePseudoLvForVideoId('dQw4w9WgXcQ');
    const rows = ['￥1,000', '￥500'].map((label, i) => {
      const { amount, currency } = parsePurchaseAmount(label);
      return {
        id: `sc${i}`, userId: `UC00000000000000000000000${i}`, nickname: `@fan${i}`,
        capturedAt: START + (i + 1) * MIN, ytKind: 'superchat', ytAmount: amount, ytCurrency: currency,
      };
    });
    expect(rows[0]).toMatchObject({ ytAmount: 1000, ytCurrency: 'JPY' });
    const kit = await kitTextFromRows(lv, rows, 'youtube');
    expect(kit.giftCell).toBe('1,500円 / 2 件');
    expect(kit.supporterValues).toEqual(['1,000円・1 件', '500円・1 件']);
  });

  it('ニコ生は今までどおり「pt」', async () => {
    const users = [{ userId: '501', nickname: 'たろう', itemId: 'i1', itemName: 'ハート', point: 300, messageId: 'm1' }];
    const kit = await kitText('lv345000001', appendGiftEvents([], users, START + MIN).next, 'niconico');
    expect(kit.giftCell).toBe('300 pt / 1 件');
    expect(kit.supporterValues).toEqual(['300 pt・1 件']);
  });
});
