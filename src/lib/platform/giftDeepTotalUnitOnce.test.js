/** @vitest-environment happy-dom */
// 「レポート」→ マーケ分析の「ギフト深掘り」のカードで、ニコ生以外のサービスは「合計」のカードに
//   「600 Bits」と出たすぐ下に、もう一度「Bits」とだけ出ていた(コイン・スコア・pt・点も同じ)。
//   単位は数のほうに付いているので、下の一言は「送り主」のカードと同じく、何を数えたかを書く。
// 実際の道筋: Twitch IRC の PRIVMSG(bits=) → parseTwChatLine / Kick の KicksGifted → parseKickEvent
//   → 保存した行 → exportCommentsFromStoredRows → buildYtGiftBags(nls_gift_events_<lv> の形)
//   → aggregateMarketingReport → buildMarketingDashboardHtml → DOM
import { describe, it, expect } from 'vitest';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../kick/kickChatParse.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T0 = Date.parse('2026-12-16T11:00:00Z'); // 20:00 JST
const LV = {
  twitch: 'tw.rinkch.981429131600',
  kick: 'kk.rinkch.981429131600',
  whowatch: 'ww.rinkch.981429131600',
  showroom: 'sr.rinkch.981429131600',
  mixch: 'mx.rinkch.981429131600',
  tiktok: 'tt.rinkch.981429131600',
  twitcasting: 'tc.rinkch.981429131600',
};
const HEAD = { twitch: 'tw', kick: 'kk', whowatch: 'ww', showroom: 'sr', mixch: 'mx', tiktok: 'tt', twitcasting: 'tc' };

/** Twitch の Cheer(bits=N)。配信の入口(tw-content-entry.js)が受け取る IRC の1行 */
function cheerLine(/** @type {string} */ id, /** @type {number} */ bits, /** @type {number} */ ts) {
  return `@badge-info=;badges=;bits=${bits};color=#1E90FF;display-name=Cheerer${id};emotes=;id=${id};mod=0;room-id=713936733;subscriber=0;tmi-sent-ts=${ts};turbo=0;user-id=5${id.length}${bits};user-type= :c${id}!c${id}@c${id}.tmi.twitch.tv PRIVMSG #rinkch :Cheer${bits} がんばって`;
}

/** Kick の KicksGifted(Pusher の1件) */
function kicksFrame(/** @type {number} */ senderId, /** @type {number} */ amount) {
  return parsePusherFrame(JSON.stringify({
    event: 'KicksGifted',
    channel: 'channel_55',
    data: JSON.stringify({ message: 'がんばれ', sender: { id: senderId, username: `Giver${senderId}` }, gift: { gift_id: 'rage', name: 'Rage Quit', amount } }),
  }));
}

/**
 * 会話の行 30 件 + 応援の行。応援は分(min)を指定して置く
 * @param {keyof typeof LV} platform
 * @param {Array<{ row: any, min: number }>} support
 */
function storedRows(platform, support) {
  const p = HEAD[platform];
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `${p}:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform, recordedAt: T0 + i * 20_000 });
  }
  support.forEach((s, j) => rows.push({ id: `s${j}`, name: `g${j}`, channelId: `${p}:${900 + j}`, ...s.row, platform, recordedAt: T0 + s.min * 60_000 }));
  return rows;
}

/** @param {keyof typeof LV} platform @param {any[]} rows */
async function giftDeepCards(platform, rows) {
  const lv = LV[platform];
  const comments = await exportCommentsFromStoredRows(rows, lv);
  const { giftEvents } = buildYtGiftBags(comments, lv, { startedAt: T0, now: T0 + 60 * 60_000 });
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), {
    platform,
    commentsForAnalytics: comments,
    giftEvents,
    programStartAtMs: T0,
  });
  document.body.innerHTML = html;
  return [...document.querySelectorAll('#mkt-gift-deep .mkt-gift-card')].map((card) => ({
    label: String(card.querySelector('.mkt-gift-card__label')?.textContent || ''),
    value: String(card.querySelector('.mkt-gift-card__value')?.textContent || ''),
    hint: String(card.querySelector('.mkt-gift-card__hint')?.textContent || ''),
  }));
}

describe('ギフト深掘りの「合計」カード: 単位は数のほうに一度だけ', () => {
  it('Twitch: Cheer500 + Cheer100 は「合計 600 Bits」で、下の一言に「Bits」をもう一度書かない', async () => {
    const a = parseTwChatLine(cheerLine('b1', 500, T0 + 12 * 60_000));
    const b = parseTwChatLine(cheerLine('b2', 100, T0 + 14 * 60_000));
    expect(a).toMatchObject({ kind: 'superchat', currency: 'BITS', amount: 500 });
    const cards = await giftDeepCards('twitch', storedRows('twitch', [{ row: a, min: 12 }, { row: b, min: 14 }]));
    const total = cards.find((c) => c.label === '合計');
    expect(total).toBeTruthy();
    expect(total?.value).toBe('600 Bits');
    expect(total?.hint).not.toBe('Bits');
    expect(total?.hint).toBe('このPCの記録に残った合計');
    // 隣の「送り主」カードと同じ言い方
    expect(cards.find((c) => c.label === '送り主')?.hint).toBe('このPCの記録に残った人数');
  });

  it('Kick: 5,000 KICKs は「合計 5,000 KICKs」で、下の一言に「KICKs」を書かない', async () => {
    const parsed = parseKickEvent(kicksFrame(9, 5000), { chatroomId: '77', nowMs: T0 + 15 * 60_000 });
    expect(parsed).toMatchObject({ kind: 'superchat', currency: 'KICKS', amount: 5000 });
    const cards = await giftDeepCards('kick', storedRows('kick', [{ row: parsed, min: 15 }]));
    const total = cards.find((c) => c.label === '合計');
    expect(total?.value).toBe('5,000 KICKs');
    expect(total?.hint).toBe('このPCの記録に残った合計');
  });

  it('pt・コイン・スコア・点のサービスも、単位は数のほうに一度だけ', async () => {
    /** @type {Array<[keyof typeof LV, string, string, string]>} */
    const cases = [
      ['showroom', 'SRPT', '12,000pt', 'pt'],
      // 数と単位のあいだは同じ章の表(giftAmountText)のまま
      ['mixch', 'MXCOIN', '12,000 コイン', 'コイン'],
      ['tiktok', 'TTCOIN', '12,000 コイン', 'コイン'],
      ['twitcasting', 'TCSCORE', '12,000 スコア', 'スコア'],
      ['whowatch', 'WWPT', '12,000 点', '点'],
    ];
    for (const [platform, currency, wantValue, unit] of cases) {
      const row = { kind: 'superchat', currency, amount: 12000, text: 'ギフト', badges: ['paid'] };
      const cards = await giftDeepCards(platform, storedRows(platform, [{ row, min: 12 }]));
      const total = cards.find((c) => c.label === '合計');
      expect(total?.value, platform).toBe(wantValue);
      expect(total?.hint, platform).not.toBe(unit);
      expect(total?.hint, platform).toBe('このPCの記録に残った合計');
    }
  });
});
