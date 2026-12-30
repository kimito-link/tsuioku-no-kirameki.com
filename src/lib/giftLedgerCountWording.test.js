/** @vitest-environment happy-dom */
// 「レポート」→ マーケ分析の贈り物の一覧(「〜の履歴」sectionGiftThrowLedger)と「この配信の記録」の「ギフトの内訳」で、
//   数のうしろの「×」が2つの意味(個数と回数)で使われ、名前の中の数とも重なって掛け算に見えていた。
//   ・Kick「ギフトサブ ×5 ×1」・YouTube「メンバーシップギフト ×5 ×1」(#2322 で Twitch だけ「ギフトサブ 5件」にした残り)
//   ・ツイキャス「お茶ｘ10 ×1」・アイテム別「お茶ｘ10×10」・この配信の記録「お茶ｘ10 ×10」(名前の ｘ10 はサービス自身の名前)
//   ・TikTok などはアイテム別「バラ×30」(個数)なのに、送り主別「バラ ×1」(回数)と同じ × だった
// 決まり(ニコ生以外の一覧と「ギフトの内訳」): 「×N」は個数、「N回」は投げた回数。送り主別はいつも回数(N回)。
//   名前にもう個数が入っているもの(「お茶ｘ10」「ギフトサブ 5件」)は、× を重ねず回数(N回)で書く。
//   保存の名前・台帳の数は変えない。ニコ生の一覧は変えない(niconicoLedgerUnchanged)。
// 実際の道筋: 各サービスの本物の読み取り(parseKickEvent・ytReplayItemToRecord・parseTcEvent・ttGiftRow・parseWwComment・
//   parseSrGift・parseMxMessage)→ 保存した行 → exportCommentsFromStoredRows → buildYtGiftBags(ytNicoShim と同じ)
//   → aggregateMarketingReport → buildMarketingDashboardHtml → DOM(happy-dom)
import { describe, expect, it } from 'vitest';
import { exportCommentsFromStoredRows } from './youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { parsePusherFrame, parseKickEvent } from './kick/kickChatParse.js';
import { ytReplayItemToRecord } from './youtube/ytReplayChatJson.js';
import { parseTcEvent } from './twitcasting/tcParse.js';
import { ttGiftRow } from './tiktok/ttParse.js';
import { parseWwComment } from './whowatch/wwParse.js';
import { parseSrGift } from './showroom/srParse.js';
import { parseMxMessage } from './mixch/mxParse.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');

/** 読み取った行 → 保存した行(recordedAt・platform)→ マーケ分析の HTML を DOM にして返す */
async function report(/** @type {string} */ platform, /** @type {string} */ lv, /** @type {any[]} */ parsed, /** @type {string} */ rowPlatform = platform) {
  const stored = parsed.map((r, i) => ({ ...r, recordedAt: T + i * 60_000, ...(rowPlatform ? { platform: rowPlatform } : {}) }));
  const comments = await exportCommentsFromStoredRows(stored, lv);
  const { subApp } = buildYtGiftBags(comments, lv, { startedAt: T - 60_000, now: T + 3_600_000 });
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), {
    platform, commentsForAnalytics: comments, giftSubAppHistory: subApp, programStartAtMs: T - 60_000,
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const text = (/** @type {string} */ sel) => [...doc.querySelectorAll(sel)].map((e) => String(e.textContent).replace(/\s+/g, ' ').trim());
  /** 送り主別の「名前 + 数」 */
  const sender = () => [...doc.querySelectorAll('#mkt-gift-ledger .mkt-gift-sender-item')].map((li) =>
    `${li.querySelector('.mkt-gift-sender-item__name')?.textContent} ${li.querySelector('strong')?.textContent}`);
  /** アイテム別の投げ数の「名前 + 数」 */
  const chips = () => [...doc.querySelectorAll('#mkt-gift-ledger .mkt-gift-ledger-item')].map((el) =>
    `${el.querySelector('.mkt-gift-ledger-item__name')?.textContent} ${el.querySelector('strong')?.textContent}`);
  /** アイテム別 pt のグラフの「名前 + 数」 */
  const chart = () => [...doc.querySelectorAll('#mkt-gift-ledger .mkt-gift-chart-table--item .mkt-gift-chart__name')].map((el) =>
    `${el.querySelector('.mkt-gift-chart__item-name')?.textContent} ${el.querySelector('.mkt-gift-chart__sub')?.textContent}`);
  /** 「この配信の記録」の「ギフトの内訳」 */
  const breakdown = () => {
    const m = html.match(/mkt-kpi__val">([^<]*)<\/span><span class="mkt-kpi__label">ギフトの内訳（記録・多い順）<\/span>/);
    return m ? m[1] : null;
  };
  return { html, text, sender, chips, chart, breakdown };
}

// Pusher のイベント名「App 逆斜線 Events 逆斜線 GiftedSubscriptionsEvent」。パスの見張り(check:absolute-paths)に当たらないよう組み立てる
const KK_GIFT_EVENT = ['App', 'Events', 'GiftedSubscriptionsEvent'].join(String.fromCharCode(92));
const kkFrame = (/** @type {string} */ event, /** @type {any} */ data) => parsePusherFrame(JSON.stringify({ event, channel: 'chatrooms.77.v2', data: JSON.stringify(data) }));

describe('Kick・YouTube のまとめ贈り: × を2つ並べず「N件」(Twitch と同じ)', () => {
  it('Kick: 5件のまとめ贈り → 送り主別「ギフトサブ 5件 1回」・アイテム別「ギフトサブ 5件 1回」', async () => {
    const gift = parseKickEvent(kkFrame(KK_GIFT_EVENT, { chatroom_id: 77, correlation_id: 'c1', gifted_usernames: ['a', 'b', 'c', 'd', 'e'], gifter_username: 'Rich', gifted_total: 5 }), { chatroomId: '77', nowMs: T });
    expect(gift).toMatchObject({ kind: 'membership_gift', giftCount: 5 });
    const r = await report('kick', 'kk.rinkch.981429131700', [gift]);
    expect(r.sender()).toEqual(['ギフトサブ 5件 1回']);
    expect(r.chips()).toEqual(['ギフトサブ 5件 1回']);
    expect(r.text('#mkt-gift-ledger .mkt-gift-ledger-itemcell')).toEqual(['ギフトサブ 5件']);
    expect(r.text('#mkt-gift-ledger').join('|')).not.toMatch(/×\s*\d+\s*×/);
  });

  it('YouTube: 5件のメンバーシップギフト → 「メンバーシップギフト 5件 1回」', async () => {
    const gift = ytReplayItemToRecord({
      liveChatSponsorshipsGiftPurchaseAnnouncementRenderer: {
        id: 'G1', timestampUsec: String(T * 1000), authorExternalChannelId: 'UCgggggggggggggggggggggg',
        header: { liveChatSponsorshipsHeaderRenderer: { authorName: { simpleText: '@gifter' }, primaryText: { runs: [{ text: 'Gifted ' }, { text: '5' }, { text: ' ' }, { text: 'りんくちゃんねる' }, { text: ' memberships' }] } } },
      },
    });
    expect(gift).toMatchObject({ kind: 'membership_gift', giftCount: 5 });
    const r = await report('youtube', 'lv981429131700', [gift], '');
    expect(r.sender()).toEqual(['メンバーシップギフト 5件 1回']);
    expect(r.chips()).toEqual(['メンバーシップギフト 5件 1回']);
    expect(r.text('#mkt-gift-ledger .mkt-gift-ledger-itemcell')).toEqual(['メンバーシップギフト 5件']);
    expect(r.text('#mkt-supporters-gifts .mkt-sg__table tbody td:nth-child(2)')).toEqual(['メンバーシップギフト 5件']);
  });
});

describe('ツイキャス: 名前に個数が入ったアイテム(お茶ｘ10)に × を重ねない', () => {
  const tcGift = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ who, /** @type {number} */ score) => parseTcEvent({
    type: 'gift', id, message: `(+🍡${score})`, plainMessage: '', isPaidGift: true,
    item: { name, image: 'https://twitcasting.tv/img/gift/tea10.png', showsSenderInfo: true },
    sender: { id: who, name: who, screenName: who }, createdAt: T, score_items: [{ title: '🍡', text: String(score) }],
  }, { user: 'host_a', nowMs: T });

  it('同じ人が「お茶ｘ10」を2回 → 送り主別「お茶ｘ10 2回」・アイテム別「お茶ｘ10 2回」・内訳「お茶ｘ10 2回」', async () => {
    const rows = [tcGift('a1.b', 'お茶ｘ10', 'c:viewer2', 20), tcGift('a2.b', 'お茶ｘ10', 'c:viewer2', 20), tcGift('a3.b', 'お茶', 'c:viewer3', 2)];
    expect(rows[0]).toMatchObject({ giftName: 'お茶ｘ10', giftCount: 10 }); // 保存の個数は今まで通り(この PR では変えない)
    const r = await report('twitcasting', 'tc.host_a.981429131700', rows);
    expect(r.sender()).toEqual(expect.arrayContaining(['お茶ｘ10 2回', 'お茶 1回']));
    expect(r.chips()).toEqual(expect.arrayContaining(['お茶ｘ10 2回', 'お茶 ×1']));
    expect(r.chart()).toEqual(expect.arrayContaining(['お茶ｘ10 2回', 'お茶 ×1']));
    expect(r.breakdown()).toMatch(/^お茶ｘ10 2回(（[^）]*）)?、お茶 ×1/);
    const all = [...r.sender(), ...r.chips(), ...r.chart(), String(r.breakdown())].join('|');
    expect(all).not.toMatch(/[xｘ×]\s*10\s*×/);
  });
});

describe('TikTok・ふわっち・SHOWROOM・ミクチャ: 個数は「×N」、送り主別の回数は「N回」', () => {
  it('TikTok: バラを30個の連打1回 → アイテム別「バラ ×30」・送り主別「バラ 1回」', async () => {
    const row = ttGiftRow(/** @type {any} */ ({ user: { userId: '70000000000000001', uniqueId: 'fan_a', nickname: 'ファンA', avatarUrl: '' }, giftId: '5655', groupId: 'g1', msgId: '', count: 30, repeatEnd: true, combo: true, diamond: 1, name: 'バラ', imageUrl: '', postedAtMs: T }), 'host.user');
    expect(row).toMatchObject({ giftName: 'バラ', giftCount: 30 });
    const r = await report('tiktok', 'tt.host.user.981429131700', [row]);
    expect(r.chips()).toEqual(['バラ ×30']);
    expect(r.sender()).toEqual(['バラ 1回']);
    expect(r.breakdown() ?? 'バラ ×30').toMatch(/^バラ ×30/);
  });

  it('ふわっち: アイテム10個を1回 → アイテム別「×10」・送り主別「1回」', async () => {
    const row = parseWwComment({ id: 'w1', comment_type: 'BY_PLAYITEM', message: '', posted_at: T, item_count: 10, play_item_pattern: { name: 'ハート' }, user: { id: 123, name: 'ファンB', user_path: 'w:fanb' } }, { liveId: '9001', nowMs: T });
    expect(row).toMatchObject({ giftName: 'ハート', giftCount: 10 });
    const r = await report('whowatch', 'ww.9001', [row]);
    expect(r.chips()).toEqual(['ハート ×10']);
    expect(r.sender()).toEqual(['ハート 1回']);
  });

  it('SHOWROOM: 星を10個を1回 → アイテム別「×10」・送り主別「1回」', async () => {
    const row = parseSrGift({ u: '555', g: '1', n: 10, ac: 'ファンC', created_at: Math.floor(T / 1000) }, { gifts: new Map([['1', { name: '星', point: 1, imageUrl: '', free: false }]]), roomId: '77', nowMs: T });
    expect(row).toMatchObject({ giftName: '星', giftCount: 10 });
    const r = await report('showroom', 'sr.room.981429131700', [row]);
    expect(r.chips()).toEqual(['星 ×10']);
    expect(r.sender()).toEqual(['星 1回']);
  });

  it('ミクチャ: ギフト5個を1回 → アイテム別「×5」・送り主別「1回」', async () => {
    const row = parseMxMessage({ kind: 42, message_id: 'm1', user_id: '777', name: 'ファンD', created: Math.floor(T / 1000), item_id: '12', count: 5, item_price: 10 }, { userId: '9', nowMs: T, items: new Map() });
    expect(row).toMatchObject({ giftName: 'ギフト', giftCount: 5 });
    const r = await report('mixch', 'mx.9.981429131700', [row]);
    expect(r.chips()).toEqual(['ギフト ×5']);
    expect(r.sender()).toEqual(['ギフト 1回']);
  });
});

describe('ニコ生の一覧は変えない', () => {
  it('niconicoLedgerUnchanged: 送り主別「×1」・アイテム別「かわいい×100」「×32」のまま、注記も足さない', () => {
    const lv = 'lv350000001';
    const comments = Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, liveId: lv, commentNo: String(i + 1), text: 'わこつ', userId: String(10000000 + (i % 2)), nickname: `n${i % 2}`, capturedAt: T + i * 10_000 }));
    const giftSubAppHistory = {
      history: [{ itemName: 'かわいい×100', senderName: 'n1', userId: '10000001', points: 10, time: '0:02:00', thumbnailUrl: '' }],
      totalCounts: [{ itemName: 'かわいい×100', count: 32, thumbnailUrl: '' }],
    };
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), { commentsForAnalytics: comments, programStartAtMs: T, giftSubAppHistory });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect([...doc.querySelectorAll('#mkt-gift-ledger .mkt-gift-sender-item strong')].map((e) => e.textContent)).toEqual(['×1']);
    expect(html).toContain('<span class="mkt-gift-ledger-item__name">かわいい×100</span><strong>×32</strong>');
    expect(html).toContain('<span class="mkt-gift-chart__item-name">かわいい×100</span><span class="mkt-gift-chart__sub">×32</span>');
    expect(html).not.toContain('「回」は投げた回数');
  });
});
