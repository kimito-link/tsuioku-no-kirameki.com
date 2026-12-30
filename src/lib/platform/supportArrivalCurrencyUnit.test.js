// 「レポート」ボタンで開く分析レポートの「応援が届いた瞬間」で、YouTube の同じ金額がほかの章と違う書き方になっていた。
//   ★2026-12-29 の点検: ¥500 と $5.00 のスーパーチャットが、
//     運営者向けの章(お礼の欄・ギフトの一覧)・時刻の章 … 「500円」「5 USD」
//     応援が届いた瞬間                                 … 「¥500」「USD 5」
//   と、同じレポートの中で2通りに書かれていた。応援が届いた瞬間も、ほかの章と同じ currencyUnit(marketingOperatorReport.js)で書く。
//   Bits・KICKs・コイン・スコア・pt・点 はそのサービスの単位のまま(この章の今までの文字と1文字も変えない)。
// 行は本物の返事の形(liveChatPaidMessageRenderer)を ytReplayItemToRecord で読み、
//   exportCommentsFromStoredRows → aggregateMarketingReport → buildMarketingDashboardHtml に通して happy-dom で読む。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { ytReplayItemToRecord } from '../youtube/ytReplayChatJson.js';
import { analyzeSupportArrivals } from './supportArrival.js';

const T0 = Date.parse('2026-12-20T11:00:00.000Z'); // 20:00 JST
const MIN = 60_000;
const LV = 'lv912345678901';
const TEXTS = ['こんばんは', 'わこつ', 'www', 'がんばれ', 'かわいい'];

/**
 * @param {string} id @param {number} who @param {string} amountText @param {number} atMs
 */
function paid(id, who, amountText, atMs) {
  return ytReplayItemToRecord({
    liveChatPaidMessageRenderer: {
      id,
      timestampUsec: String(atMs * 1000),
      authorName: { simpleText: `v${who}` },
      authorExternalChannelId: `UCaaaaaaaaaaaaaaaaaaaaa${who}`,
      message: { runs: [{ text: 'いつも応援' }] },
      purchaseAmountText: { simpleText: amountText },
    },
  });
}

function youtubeRows() {
  const rows = [];
  for (let i = 0; i < 40; i += 1) {
    rows.push(ytReplayItemToRecord({ liveChatTextMessageRenderer: { id: `y${i}`, timestampUsec: String((T0 + i * 25_000 + 5_000) * 1000), authorName: { simpleText: `v${i % 4}` }, authorExternalChannelId: `UCaaaaaaaaaaaaaaaaaaaaa${i % 4}`, message: { runs: [{ text: TEXTS[i % TEXTS.length] }] } } }));
  }
  rows.push(paid('sc1', 1, '¥500', T0 + 5 * MIN));
  rows.push(paid('sc2', 2, '$5.00', T0 + 8 * MIN));
  return rows;
}

async function report() {
  const stored = youtubeRows().map((r) => ({ ...r, recordedAt: r.postedAtMs, platform: 'youtube' }));
  const comments = await exportCommentsFromStoredRows(stored, LV);
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV, { contentKind: 'live', programBeginAtMs: T0 }), {
    platform: 'youtube', commentsForAnalytics: comments, programStartAtMs: T0,
  });
  const w = new Window();
  w.document.write(html);
  const text = (/** @type {string} */ id) => (w.document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
  const out = {
    arrival: text('mkt-support-arrival'),
    gifts: text('mkt-op-gifts'),
    moments: text('mkt-streamer-moments'),
  };
  await w.happyDOM.close();
  return out;
}

describe('応援が届いた瞬間: YouTube の金額をほかの章と同じ書き方にする', () => {
  it('前提: 本物の返事の形が JPY 500 と USD 5 の行になる', async () => {
    const comments = await exportCommentsFromStoredRows(youtubeRows().map((r) => ({ ...r, recordedAt: r.postedAtMs, platform: 'youtube' })), LV);
    const paidRows = comments.filter((c) => c.ytKind === 'superchat');
    expect(paidRows.map((c) => `${c.ytAmount} ${c.ytCurrency}`)).toEqual(['500 JPY', '5 USD']);
  });

  it('「500円」「5 USD」と書き、運営者向けの章・時刻の章と同じ文字になる', async () => {
    const { arrival, gifts, moments } = await report();
    // ほかの章(前からこの書き方)
    expect(gifts).toContain('500円');
    expect(gifts).toContain('5 USD');
    expect(moments).toContain('スーパーチャット 500円');
    expect(moments).toContain('スーパーチャット 5 USD');
    // 応援が届いた瞬間
    expect(arrival).toContain('20:05（開始から 5:00） · スーパーチャット · 500円 · v1');
    expect(arrival).toContain('20:08（開始から 8:00） · スーパーチャット · 5 USD · v2');
    expect(arrival).not.toContain('¥500');
    expect(arrival).not.toContain('USD 5');
  });

  it('端数のある金額・ほかの通貨も同じ形(数のあとに単位)', () => {
    const at = T0 + 10 * MIN;
    const rows = [
      { capturedAt: at - 30_000, text: 'わこつ', nickname: 'x' },
      { capturedAt: at, ytKind: 'superchat', ytAmount: 4.99, ytCurrency: 'USD', nickname: 'a' },
      { capturedAt: at + 1, ytKind: 'superchat', ytAmount: 1234, ytCurrency: 'JPY', nickname: 'b' },
      { capturedAt: at + 2, ytKind: 'superchat', ytAmount: 10, ytCurrency: 'EUR', nickname: 'c' },
      { capturedAt: at + 3, ytKind: 'superchat', ytAmount: 50_000, ytCurrency: 'VND', nickname: 'd' },
    ];
    expect(analyzeSupportArrivals({ platformId: 'youtube', comments: rows })?.rows.map((r) => r.amountText)).toEqual([
      '4.99 USD', '1,234円', '10 EUR', '50,000 VND',
    ]);
  });

  it.each([
    ['twitch', { ytKind: 'superchat', ytAmount: 1000, ytCurrency: 'BITS' }, '1,000 Bits'],
    ['kick', { ytKind: 'superchat', ytAmount: 100, ytCurrency: 'KICKS' }, '100 KICKs'],
    ['tiktok', { ytKind: 'superchat', ytAmount: 9, ytCurrency: 'TTCOIN' }, '9 コイン'],
    ['mixch', { ytKind: 'superchat', ytAmount: 300, ytCurrency: 'MXCOIN' }, '300 コイン'],
    ['whowatch', { ytKind: 'superchat', ytAmount: 2500, ytCurrency: 'WWPT' }, '2,500 点'],
    ['showroom', { ytKind: 'superchat', ytAmount: 30, ytCurrency: 'SRPT' }, '30pt'],
    ['twitcasting', { ytKind: 'superchat', ytAmount: 30, ytCurrency: 'TCSCORE' }, '30スコア'],
  ])('%s: そのサービスの単位はこの章の今までの文字のまま', (platformId, row, want) => {
    const at = T0 + 10 * MIN;
    const out = analyzeSupportArrivals({ platformId, comments: [{ capturedAt: at - 30_000, text: 'わこつ', nickname: 'x' }, { capturedAt: at, nickname: 'a', ...row }] });
    expect(out?.rows[0]?.amountText).toBe(want);
  });
});
