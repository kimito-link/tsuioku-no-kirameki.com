/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from './kick/kickChatParse.js';
import { parseTcEvent } from './twitcasting/tcParse.js';
import { parseWwComment } from './whowatch/wwParse.js';
import { abCommentRow, parseAbCommentBatch } from './abema/abParse.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { buildMediaKitDocument } from './mediaKitExport.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { appendGiftEvents } from './giftEventStore.js';

// メディアキット(「レポート」→ 詳しい分析 → メディアキット)の、ギフトの出し方を分析レポートとそろえる。
//   1) ABEMA にはギフトが無い。分析レポートはギフトの章を出さない(marketingViewFor の hideGift)のに、
//      メディアキットは「ギフト（累計）0pt / 0 件」の行と、中身の無い「🎁 ギフト応援」の欄を出していた。
//   2) 金額の出ない応援(Twitch・Kick のサブスク、YouTube のメンバー加入、ツイキャスの🍡の無いアイテム、
//      ふわっちの点の出ないアイテム)は、分析レポートでは「—」(giftAmountCell)なのに、
//      メディアキットは「0 Bits・1 件」「0円・1 件」「0 KICKs」「0 スコア」「0 点」と書いていた。
//   行は本物の形(各サービスの読み取り関数 → 保存の行 → exportCommentFromStoredRow → buildYtGiftBags)から作り、
//   マーケ出力と同じ buildMediaKitDocument に通す。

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
  giftUserCount: 0,
  peakConcurrentEstimate: 10,
  officialCommentCount: 5,
  officialViewerCount: 10,
});

/**
 * @param {string} lv
 * @param {{ giftEvents?: any[], comments?: any[], platformId: string }} input
 */
async function kitDoc(lv, { giftEvents = [], comments = [], platformId }) {
  /** @type {Record<string, unknown>} */
  const store = { [`nls_gift_events_${lv}`]: giftEvents };
  const summaries = [0, 1, 2].map((i) => summaryRow(lv, START + i * MIN));
  const { html } = await buildMediaKitDocument({
    nowMs: NOW,
    storageGet: async (/** @type {string[]} */ keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    readAllCommentsForLive: async () => comments,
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
    html,
    hasGiftRow: Boolean(giftRow),
    giftCell: giftRow?.querySelectorAll('td')[0]?.textContent || '',
    headings: [...doc.querySelectorAll('.supporters h3')].map((n) => n.textContent),
    supporterValues: [...doc.querySelectorAll('.s-value')].map((n) => n.textContent),
    sourcesText: doc.querySelector('.sources')?.textContent || '',
  };
}

/** 保存の行 → 書き出しの行 @param {any[]} stored @param {string} lv @param {string} platform */
const exportRows = (stored, lv, platform) =>
  stored.map((item, i) => exportCommentFromStoredRow({ ...item, recordedAt: START + (i + 1) * MIN, platform }, i, lv, {}));

/** @param {string} lv @param {any[]} rows @param {string} platformId */
const kitFromRows = (lv, rows, platformId) =>
  kitDoc(lv, { giftEvents: buildYtGiftBags(rows, lv, { startedAt: START, now: NOW }).giftEvents, comments: rows, platformId });

describe('メディアキット: ABEMA はギフトの行と欄を出さない(分析レポートと同じ)', () => {
  it('ABEMA のコメントだけの配信: 「ギフト（累計）」の行・「🎁 ギフト応援」の欄・ギフトの出所の文が無い', async () => {
    const batch = parseAbCommentBatch({
      comments: [
        { id: 'abm1.chat.a1', message: 'こんばんは', createdAtMs: START + MIN, userId: 'A2AmVn58ed3nrb' },
        { id: 'abm1.chat.a2', message: 'おもしろい', createdAtMs: START + 2 * MIN, userId: 'B3BnWo69fe4osc' },
      ],
    });
    const stored = (batch?.messages || []).map((m) => abCommentRow(m, { pageLogin: 'n-abema-news', nowMs: START + 3 * MIN }));
    expect(stored.every(Boolean)).toBe(true);
    const lv = 'lv900000000301';
    const kit = await kitDoc(lv, { comments: exportRows(stored, lv, 'abema'), platformId: 'abema' });
    // 前提: コメント応援の欄は出ている(応援者の表彰そのものは出す)
    expect(kit.headings).toContain('💬 コメント応援');
    expect(kit.hasGiftRow).toBe(false);
    expect(kit.headings).not.toContain('🎁 ギフト応援');
    expect(kit.sourcesText).not.toContain('ギフトはこのPCに保存されたギフトイベント');
  });

  it('ニコ生はギフトの行と欄を今までどおり出す', async () => {
    const users = [{ userId: '501', nickname: 'たろう', itemId: 'i1', itemName: 'ハート', point: 300, messageId: 'm1' }];
    const kit = await kitDoc('lv345000001', { giftEvents: appendGiftEvents([], users, START + MIN).next, platformId: 'niconico' });
    expect(kit.giftCell).toBe('300 pt / 1 件');
    expect(kit.headings).toContain('🎁 ギフト応援');
    expect(kit.sourcesText).toContain('ギフトはこのPCに保存されたギフトイベント');
  });
});

describe('メディアキット: 金額の出ない応援は「—」(分析レポートの giftAmountCell と同じ)', () => {
  it('Twitch のサブスクだけ: 「0 Bits」と書かず「—」', async () => {
    const line =
      '@badge-info=subscriber/1;display-name=carol;id=s1;login=carol;msg-id=sub;msg-param-cumulative-months=1;msg-param-sub-plan=1000;tmi-sent-ts=1;user-id=13 :tmi.twitch.tv USERNOTICE #c :よろしく';
    const item = parseTwChatLine(line);
    expect(item).toMatchObject({ kind: 'membership' });
    const rows = exportRows([item], 'tw-kit', 'twitch');
    const kit = await kitFromRows('lv900000000201', rows, 'twitch');
    expect(kit.giftCell).toBe('— / 1 件');
    expect(kit.supporterValues).toContain('—・1 件');
    expect(kit.html).not.toContain('0 Bits');
  });

  it('Twitch の Bits とサブスクが混ざると、合計は Bits のまま・サブスクの人だけ「—」', async () => {
    const cheer = '@bits=300;display-name=alice;id=c1;login=alice;tmi-sent-ts=1;user-id=11 :alice!alice@alice.tmi.twitch.tv PRIVMSG #c :Cheer300 がんばって';
    const sub =
      '@badge-info=subscriber/1;display-name=carol;id=s1;login=carol;msg-id=sub;msg-param-cumulative-months=1;msg-param-sub-plan=1000;tmi-sent-ts=1;user-id=13 :tmi.twitch.tv USERNOTICE #c :よろしく';
    const rows = exportRows([parseTwChatLine(cheer), parseTwChatLine(sub)], 'tw-kit', 'twitch');
    const kit = await kitFromRows('lv900000000202', rows, 'twitch');
    expect(kit.giftCell).toBe('300 Bits / 2 件');
    expect(kit.supporterValues.filter((v) => !v.includes('配信'))).toEqual(['300 Bits・1 件', '—・1 件']);
  });

  it('YouTube のメンバー加入だけ: 「0円」と書かず「—」', async () => {
    const lv = computePseudoLvForVideoId('dQw4w9WgXcQ');
    const rows = [{ id: 'm1', userId: 'UC000000000000000000000001', nickname: '@fan1', capturedAt: START + MIN, ytKind: 'membership', ytAmount: 0, ytCurrency: '' }];
    const kit = await kitFromRows(lv, rows, 'youtube');
    expect(kit.giftCell).toBe('— / 1 件');
    expect(kit.supporterValues).toContain('—・1 件');
    expect(kit.html).not.toContain('0円');
  });

  it('Kick のサブスクだけ: 「0 KICKs」と書かず「—」', async () => {
    const EV = (/** @type {string} */ name) => ['App', 'Events', name].join('\\');
    const frame = JSON.stringify({ event: EV('SubscriptionEvent'), channel: 'chatrooms.77.v2', data: JSON.stringify({ chatroom_id: 77, username: 'New_Sub', months: 1 }) });
    const item = parseKickEvent(/** @type {any} */ (parsePusherFrame(frame)), { chatroomId: '77', nowMs: START + MIN, who: () => ({ id: '1007', slug: 'new_sub' }) });
    expect(item).toMatchObject({ kind: 'membership' });
    const rows = exportRows([item], 'kk.rinkch.981429131600', 'kick');
    const kit = await kitFromRows('lv900000000203', rows, 'kick');
    expect(kit.giftCell).toBe('— / 1 件');
    expect(kit.supporterValues).toContain('—・1 件');
    expect(kit.html).not.toContain('0 KICKs');
  });

  it('ツイキャスの🍡の無いアイテムだけ: 「0 スコア」と書かず「—」', async () => {
    const item = parseTcEvent(
      { type: 'gift', id: 'g1', createdAt: Math.floor((START + MIN) / 1000), item: { name: 'お茶', image: '' }, sender: { id: 'fan_a', screenName: 'fan_a', name: 'ファンA' }, message: '' },
      { user: 'caster', nowMs: START + MIN },
    );
    expect(item).toMatchObject({ kind: 'superchat', amount: 0, currency: 'TCSCORE' });
    const rows = exportRows([item], 'tc.caster.1', 'twitcasting');
    const kit = await kitFromRows('lv900000000204', rows, 'twitcasting');
    expect(kit.giftCell).toBe('— / 1 件');
    expect(kit.supporterValues).toContain('—・1 件');
    expect(kit.html).not.toContain('0 スコア');
  });

  it('ふわっちの点の無いアイテムだけ: 「0 点」と書かず「—」', async () => {
    const item = parseWwComment(
      { id: 'w1', comment_type: 'BY_PLAYITEM', message: '表彰状', posted_at: START + MIN, user: { id: 77, name: 'ふわファン', user_path: 'w:fan' }, play_item_pattern: { id: 1, name: '表彰状', image_url: '' } },
      { liveId: '123', nowMs: START + MIN },
    );
    expect(item).toMatchObject({ kind: 'text', amount: 0 });
    const rows = exportRows([item], 'ww.123.0', 'whowatch');
    const kit = await kitFromRows('lv900000000205', rows, 'whowatch');
    expect(kit.giftCell).toBe('— / 1 件');
    expect(kit.supporterValues).toContain('—・1 件');
    expect(kit.html).not.toContain('0 点');
  });
});
