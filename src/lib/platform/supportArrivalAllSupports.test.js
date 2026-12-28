// 「レポート」ボタンで開く分析レポートの「応援が届いた瞬間」が、ほかの章で数えている応援を落としていないか。
//   ★2026-12-29 の点検: YouTube のスーパーステッカー・ジュエルのギフト、SHOWROOM の一覧に無いギフト、
//   ふわっちの点の出ないアイテム、ミクチャのコイン数の分からないギフト、TikTok のダイヤ 0 のギフトが、
//   「ギフトの件数（記録）」「Bits・サブスク／アイテムの記録」の表には入るのに、この章だけ抜けていた
//   (章の頭の「スーパーチャット 2件」と「スーパーチャット・ステッカーの件数（記録）3件」が食い違う)。
//   応援かどうかは、ほかの章と同じ isSupportEventRow(estimatedViewerSpend.js)で決める。
// 行は本物のパーサの出力を保存の形にし、exportCommentsFromStoredRows → aggregateMarketingReport → buildMarketingDashboardHtml に通す。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { ytReplayItemToRecord, ytReplayResponseToRecords } from '../youtube/ytReplayChatJson.js';
import { parseSrComment, parseSrGift, parseSrGiftList } from '../showroom/srParse.js';
import { parseWwComment } from '../whowatch/wwParse.js';
import { parseMxItems, parseMxMessage } from '../mixch/mxParse.js';
import { ttGiftRow } from '../tiktok/ttParse.js';
import { parseTwChatLine } from '../twitch/twIrcParse.js';

const T0 = Date.parse('2026-12-20T11:00:00.000Z'); // 20:00 JST
const MIN = 60_000;
const LV = 'lv912345678901';
const TEXTS = ['こんばんは', 'わこつ', 'www', 'がんばれ', 'かわいい'];

/** @param {string} platform @param {any[]} parsed */
async function reportOf(platform, parsed) {
  const stored = parsed.filter(Boolean).map((r) => ({ ...r, recordedAt: r.postedAtMs || T0, platform }));
  const comments = await exportCommentsFromStoredRows(stored, LV);
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV, { contentKind: 'live', programBeginAtMs: T0 }), {
    platform, commentsForAnalytics: comments, programStartAtMs: T0,
  });
  const w = new Window();
  w.document.write(html);
  const text = (/** @type {string} */ id) => (w.document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
  const out = { arrival: text('mkt-support-arrival'), dedicated: text('mkt-platform-dedicated') };
  await w.happyDOM.close();
  return out;
}

/** @param {number} i */
const at = (i) => T0 + i * 25_000 + 5_000;

function youtubeRows() {
  const rows = [];
  for (let i = 0; i < 40; i += 1) {
    rows.push(ytReplayItemToRecord({ liveChatTextMessageRenderer: { id: `y${i}`, timestampUsec: String(at(i) * 1000), authorName: { simpleText: `v${i % 4}` }, authorExternalChannelId: `UCaaaaaaaaaaaaaaaaaaaaa${i % 4}`, message: { runs: [{ text: TEXTS[i % TEXTS.length] }] } } }));
  }
  rows.push(ytReplayItemToRecord({ liveChatPaidMessageRenderer: { id: 'sc1', timestampUsec: String((T0 + 5 * MIN) * 1000), authorName: { simpleText: 'v1' }, authorExternalChannelId: 'UCaaaaaaaaaaaaaaaaaaaaa1', message: { runs: [{ text: 'いつも応援' }] }, purchaseAmountText: { simpleText: '¥500' } } }));
  rows.push(ytReplayItemToRecord({ liveChatPaidStickerRenderer: { id: 'st1', timestampUsec: String((T0 + 8 * MIN) * 1000), authorName: { simpleText: 'v2' }, authorExternalChannelId: 'UCaaaaaaaaaaaaaaaaaaaaa2', purchaseAmountText: { simpleText: '¥200' }, sticker: { accessibility: { accessibilityData: { label: 'ハート' } } } } }));
  // ジュエルのギフトは再生の返事の giftMessageViewModel(時刻は再生位置から・ytReplayAllChatContinuation.js と同じ足し方)
  const res = ytReplayResponseToRecords({ continuationContents: { liveChatContinuation: { actions: [{ replayChatItemAction: { videoOffsetTimeMsec: String(12 * MIN), actions: [{ addChatItemAction: { item: { giftMessageViewModel: { id: 'jw1', authorName: { content: 'v3' }, text: { content: 'ハイ を送信しました' } } } } }] } }] } } });
  for (const g of res.gifts) rows.push({ ...g.record, postedAtMs: T0 + g.offsetMs });
  return rows;
}

describe('応援が届いた瞬間: ほかの章で数える応援を落とさない', () => {
  it('前提: 本物のパーサの形(ステッカー・ジュエルのギフト)が書き出しの行になる', async () => {
    const comments = await exportCommentsFromStoredRows(youtubeRows().map((r) => ({ ...r, recordedAt: r.postedAtMs, platform: '' })), LV);
    expect(comments.find((c) => c.ytKind === 'sticker')).toMatchObject({ ytAmount: 200, ytCurrency: 'JPY' });
    expect(comments.find((c) => c.ytKind === 'yt_gift')).toMatchObject({ ytGiftName: 'ハイ' });
  });

  it('YouTube: スーパーステッカーとジュエルのギフトも並べ、章の頭の件数が「この配信の記録」とそろう', async () => {
    const { arrival, dedicated } = await reportOf('youtube', youtubeRows());
    // ほかの章の数(前から出ている)
    expect(dedicated).toContain('2件スーパーチャット・ステッカーの件数（記録）');
    expect(dedicated).toContain('1件ギフトの件数（記録）');
    expect(arrival).toContain('スーパーチャット 1件、スーパーステッカー 1件、ギフト 1件');
    expect(arrival).toContain('20:08（開始から 8:00） · スーパーステッカー · ¥200 · v2');
    expect(arrival).toContain('20:12（開始から 12:00） · ギフト（ハイ） · v3');
  });

  it.each([
    ['showroom', 'ギフト 2件', 'ギフト（ギフト99999） · kei'],
    ['whowatch', 'アイテム 2件', 'アイテム（ほし） · kei'],
    ['mixch', 'アイテム 2件', 'アイテム（ギフト） · kei'],
    ['tiktok', 'ギフト 2件', 'ギフト（ハート） · kei'],
  ])('%s: 値段の分からない名前つきのギフトも、金額なしで並べる', async (platform, head, row) => {
    const { arrival, dedicated } = await reportOf(platform, namedGiftRows(platform));
    expect(dedicated).toContain('2件');
    expect(arrival).toContain(head);
    expect(arrival).toContain(row);
  });

  it('Twitch はふつうのコメントを応援に数えない(今までどおり)', async () => {
    const rows = [];
    for (let i = 0; i < 30; i += 1) rows.push(parseTwChatLine(`@badges=;color=;display-name=v${i % 3};id=m${i};room-id=9;tmi-sent-ts=${at(i)};user-id=${42 + (i % 3)} :u!u@u.tmi.twitch.tv PRIVMSG #chan :${TEXTS[i % TEXTS.length]}`));
    rows.push(parseTwChatLine(`@badges=;bits=100;color=;display-name=v1;id=b1;room-id=9;tmi-sent-ts=${T0 + 5 * MIN};user-id=43 :u!u@u.tmi.twitch.tv PRIVMSG #chan :Cheer100`));
    const { arrival } = await reportOf('twitch', rows);
    expect(arrival).toContain('応援が届いた瞬間 Bits 1件 5分');
  });
});

/** 会話の行 + 値段の分かるギフト1件 + 値段の分からない名前つきのギフト1件(kei) @param {string} platform */
function namedGiftRows(platform) {
  const people = ['さくら', 'たろう', 'ぽんず', 'kei'];
  const rows = [];
  if (platform === 'showroom') {
    const gifts = parseSrGiftList({ normal: [{ gift_id: 1601, gift_name: 'ハート', point: 10, free: false, image: '' }] });
    for (let i = 0; i < 40; i += 1) rows.push(parseSrComment({ t: 1, u: 700 + (i % 4), ac: people[i % 4], cm: TEXTS[i % TEXTS.length], av: 1, created_at: Math.floor(at(i) / 1000) }, { roomId: '99' }));
    rows.push(parseSrGift({ t: 2, u: 701, ac: people[1], g: 1601, n: 3, av: 1, created_at: Math.floor((T0 + 5 * MIN) / 1000) }, { roomId: '99', gifts }));
    rows.push(parseSrGift({ t: 2, u: 703, ac: people[3], g: 99999, n: 1, av: 1, created_at: Math.floor((T0 + 12 * MIN) / 1000) }, { roomId: '99', gifts }));
  } else if (platform === 'whowatch') {
    for (let i = 0; i < 40; i += 1) rows.push(parseWwComment({ id: 100 + i, comment_type: 'BY_PUBLIC', user: { id: 900 + (i % 4), name: people[i % 4], user_path: `w:p${i % 4}` }, message: TEXTS[i % TEXTS.length], posted_at: at(i) }, { liveId: '555' }));
    rows.push(parseWwComment({ id: 3, comment_type: 'BY_PLAYITEM', user: { id: 901, name: people[1] }, message: 'ハートを3個プレゼントしました (75点)', item_count: 3, posted_at: T0 + 5 * MIN, play_item_pattern: { id: 5, name: 'ハート', image_url: '', quantity: 1 } }, { liveId: '555' }));
    rows.push(parseWwComment({ id: 4, comment_type: 'BY_PLAYITEM', user: { id: 903, name: people[3] }, message: 'ほしを1個プレゼントしました', item_count: 1, posted_at: T0 + 12 * MIN, play_item_pattern: { id: 6, name: 'ほし', image_url: '', quantity: 1 } }, { liveId: '555' }));
  } else if (platform === 'mixch') {
    const items = parseMxItems({ items: [{ id: 501, price: 100, resource_id: 376 }] });
    for (let i = 0; i < 40; i += 1) rows.push(parseMxMessage({ kind: 0, message_id: `a-${i}`, user_id: 10 + (i % 4), name: people[i % 4], body: TEXTS[i % TEXTS.length], created: Math.floor(at(i) / 1000) }, { userId: '5' }));
    rows.push(parseMxMessage({ kind: 42, message_id: 'g-1', user_id: 11, name: people[1], item_id: 501, count: 3, created: Math.floor((T0 + 5 * MIN) / 1000) }, { userId: '5', items }));
    rows.push(parseMxMessage({ kind: 45, message_id: 'g-3', user_id: 13, name: people[3], item_id: 9, created: Math.floor((T0 + 12 * MIN) / 1000) }, { userId: '5', items }));
  } else {
    const user = (/** @type {number} */ u) => ({ userId: `70000000000000000${u}`, uniqueId: `user${u}`, nickname: people[u], iconUrl: '' });
    for (let i = 0; i < 40; i += 1) {
      const u = i % 4;
      // parseTtChat(protobuf)の出す形そのまま(ttParse.js の baseRow)
      rows.push({ id: `tt-7571000000000${String(i).padStart(5, '0')}`, channelId: `tt:${user(u).userId}`, name: people[u], login: `user${u}`, iconUrl: '', badges: [], ts: '', postedAtMs: at(i), channel: 'host', color: '', text: TEXTS[i % TEXTS.length], kind: 'text', amount: 0, currency: '' });
    }
    rows.push(ttGiftRow(/** @type {any} */ ({ user: user(1), giftId: '5655', groupId: '1', count: 30, diamond: 1, name: 'バラ', imageUrl: '', postedAtMs: T0 + 5 * MIN, combo: true }), 'host'));
    // ダイヤ数の分からないギフト(一覧に無い・field 12 が 0)は kind=text のまま名前だけ残る
    rows.push(ttGiftRow(/** @type {any} */ ({ user: user(3), giftId: '9999', groupId: '', msgId: '1', count: 1, diamond: 0, name: 'ハート', imageUrl: '', postedAtMs: T0 + 12 * MIN, combo: false }), 'host'));
  }
  return rows;
}
