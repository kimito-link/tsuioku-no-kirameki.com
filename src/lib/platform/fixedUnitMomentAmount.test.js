/** @vitest-environment happy-dom */
// 「レポート」→ マーケ分析の時刻の章(Twitch「Bits・サブスク・レイドの時刻」・Kick「KICKs とサブスクの時刻」ほか)で、
//   大きな金額が桁区切りなしで単位が前の「20:12 に Bits 10000」と出ていた。
//   同じレポートの「この配信で届いた応援」(運営者向けの章)は同じ Bits を「10,000 Bits」と書く
//   (marketingOperatorReport.js の currencyUnit)。YouTube のスパチャは #2335 で「10,000円」にそろえた。
//   円ではない単位(Bits・KICKs・pt・コイン・スコア・点)も同じ書き方「10,000 Bits」「1,500pt」にそろえる。
// 実際の道筋: Twitch IRC の PRIVMSG(bits=) → parseTwChatLine / Kick の KicksGifted → parseKickEvent
//   → 保存した行 → exportCommentsFromStoredRows → aggregateMarketingReport → buildMarketingDashboardHtml → DOM
import { describe, it, expect } from 'vitest';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../kick/kickChatParse.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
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
async function momentLines(platform, rows) {
  const comments = await exportCommentsFromStoredRows(rows, LV[platform]);
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV[platform]), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
  document.body.innerHTML = html;
  return {
    moments: [...document.querySelectorAll('#mkt-streamer-moments li')].map((li) => String(li.textContent || '').trim()),
    title: String(document.querySelector('#mkt-streamer-moments h2')?.textContent || ''),
    op: String(document.querySelector('#mkt-op-thanks')?.textContent || ''),
  };
}

describe('時刻の章: 円ではない単位の金額を「10,000 Bits」の形で書く', () => {
  it('Twitch: Cheer10000 は「20:12 に 10,000 Bits（この分の記録）」(運営者向けの章と同じ書き方)', async () => {
    const parsed = parseTwChatLine(cheerLine('b1', 10000, T0 + 12 * 60_000));
    expect(parsed).toMatchObject({ kind: 'superchat', currency: 'BITS', amount: 10000 });
    const { moments, title, op } = await momentLines('twitch', storedRows('twitch', [{ row: parsed, min: 12 }]));
    expect(title).toBe('Bits・サブスク・レイドの時刻');
    expect(moments).toContain('20:12 に 10,000 Bits（この分の記録）');
    expect(moments.join('\n')).not.toContain('Bits 10000');
    expect(op).toContain('10,000 Bits');
  });

  it('Twitch: 同じ分の Cheer1500 と Cheer100 は合計の「1,600 Bits」', async () => {
    const a = parseTwChatLine(cheerLine('b1', 1500, T0 + 12 * 60_000));
    const b = parseTwChatLine(cheerLine('b2', 100, T0 + 12 * 60_000 + 5_000));
    const { moments } = await momentLines('twitch', storedRows('twitch', [{ row: a, min: 12 }, { row: b, min: 12 }]));
    expect(moments).toContain('20:12 に 1,600 Bits（この分の記録）');
  });

  it('Kick: 5,000 KICKs は「20:15 に 5,000 KICKs（この分の記録）」', async () => {
    const parsed = parseKickEvent(kicksFrame(9, 5000), { chatroomId: '77', nowMs: T0 + 15 * 60_000 });
    expect(parsed).toMatchObject({ kind: 'superchat', currency: 'KICKS', amount: 5000 });
    const { moments, title, op } = await momentLines('kick', storedRows('kick', [{ row: parsed, min: 15 }]));
    expect(title).toBe('KICKs とサブスクの時刻');
    expect(moments).toContain('20:15 に 5,000 KICKs（この分の記録）');
    expect(moments.join('\n')).not.toContain('KICKs 5000');
    expect(op).toContain('5,000 KICKs');
  });

  it('ほかの円ではない単位も同じ形(pt・コイン・スコア・点は数のすぐあと)', async () => {
    /** @type {Array<[keyof typeof LV, string, string]>} */
    const cases = [
      ['showroom', 'SRPT', '20:12 に 12,000pt（この分の記録）'],
      ['mixch', 'MXCOIN', '20:12 に 12,000コイン（この分の記録）'],
      ['tiktok', 'TTCOIN', '20:12 に 12,000コイン（この分の記録）'],
      ['twitcasting', 'TCSCORE', '20:12 に 12,000スコア（この分の記録）'],
      ['whowatch', 'WWPT', '20:12 に 12,000点（この分の記録）'],
    ];
    for (const [platform, currency, want] of cases) {
      const row = { kind: 'superchat', currency, amount: 12000, text: 'ギフト', badges: ['paid'] };
      const { moments } = await momentLines(platform, storedRows(platform, [{ row, min: 12 }]));
      expect(moments, platform).toContain(want);
    }
  });

  it('金額の無い行は今まで通り件数「Bits 1件（金額は記録にありません）」', async () => {
    const row = { kind: 'superchat', currency: 'BITS', amount: 0, text: 'Cheer', badges: ['paid'] };
    const { moments } = await momentLines('twitch', storedRows('twitch', [{ row, min: 12 }]));
    expect(moments.some((l) => /^20:12 に Bits 1件（金額は記録にありません）/.test(l))).toBe(true);
  });
});
