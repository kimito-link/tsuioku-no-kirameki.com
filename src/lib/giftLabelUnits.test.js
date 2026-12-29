import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parsePurchaseAmount } from './youtube/ytChatParse.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

// 「声をかけてくれた人」の金額の欄(giftLabel)で、単位の違う数を足さない。
//   Twitch のレイドは連れてきた人数(お金ではない)。同じ人の Bits に足すと 42人 + 100 Bits が「142 Bits」になっていた。
//   行は IRC の本物の形(twIrcParse.test.js と同じ書き方)を parseTwChatLine で読み、
//   保存した行 → マーケ出力の行(exportCommentFromStoredRow)に通してから使う。

const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} line @param {number} i */
function twRow(line, i) {
  const item = parseTwChatLine(line);
  if (!item) throw new Error('parse failed');
  return exportCommentFromStoredRow({ ...item, recordedAt: T + i * 60_000, platform: 'twitch' }, i, 'tw-raid-bits', {});
}

const RAID_42 =
  '@display-name=Raider;id=r1;login=raider;msg-id=raid;msg-param-viewerCount=42;system-msg=42\\sraiders;tmi-sent-ts=1;user-id=8 :tmi.twitch.tv USERNOTICE #c';
const RAID_500 =
  '@display-name=BigRaider;id=r2;login=bigraider;msg-id=raid;msg-param-viewerCount=500;system-msg=500\\sraiders;tmi-sent-ts=1;user-id=9 :tmi.twitch.tv USERNOTICE #c';
/** @param {string} id @param {number} bits @param {string} login @param {string} uid */
const cheer = (id, bits, login, uid) =>
  `@bits=${bits};display-name=${login};id=${id};login=${login};tmi-sent-ts=1;user-id=${uid} :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #c :Cheer${bits} がんばって`;

/** @param {any[]} comments @param {string} platformId */
function giftItems(comments, platformId) {
  const model = buildOperatorReportModel({ liveId: 'tw-raid-bits', platformId, contentKind: 'live', comments });
  const thanks = model.sections.find((s) => s.key === 'thanks');
  return (thanks?.data?.items || []).filter((/** @type {any} */ x) => x.kind === 'gift');
}

describe('お礼の欄の金額: 単位の違う数を足さない', () => {
  it('Twitch: レイドの人数は Bits に足さない(42人でレイド + 100 Bits → 100 Bits)', () => {
    const rows = [twRow(RAID_42, 0), twRow(cheer('c1', 100, 'raider', '8'), 1)];
    // 前提: レイドは人数を金額の欄に持つ・通貨は無い
    expect(rows[0]).toMatchObject({ ytKind: 'tw_raid', ytAmount: 42, ytCurrency: '' });
    expect(rows[1]).toMatchObject({ ytKind: 'superchat', ytAmount: 100, ytCurrency: 'BITS' });
    const [raider] = giftItems(rows, 'twitch');
    expect(raider.giftLabel).toBe('Bits・サブスク 100 Bits');
  });

  it('Twitch: レイドだけの人は「レイド 42人」。Bits・サブスクとは呼ばない', () => {
    const [raider] = giftItems([twRow(RAID_42, 0)], 'twitch');
    expect(raider.giftLabel).toBe('レイド 42人');
  });

  it.each(['tw_milestone', 'tw_reward', 'tw_prediction', 'tw_hype', 'kk_reward', 'mx_fan', 'follow'])('%s だけの人は、贈ってくれた人に入れない', (kind) => {
    const row = { ...twRow(RAID_42, 0), ytKind: kind };
    expect(giftItems([row], 'twitch')).toEqual([]);
    const model = buildOperatorReportModel({ comments: [row], liveId: 'lv900000000001', platformId: 'twitch' });
    expect(model.kpis.some((k) => k.key === 'gifts')).toBe(false);
    expect(model.sections.some((s) => s.key === 'gifts')).toBe(false);
  });

  it('Twitch: 大きなレイドが Bits を贈った人より上に来ない', () => {
    const rows = [twRow(RAID_500, 0), twRow(cheer('c2', 300, 'cheerer', '10'), 1)];
    const items = giftItems(rows, 'twitch');
    expect(items.map((x) => x.name)).toEqual(['cheerer', 'BigRaider']);
  });

  it('YouTube: ¥1,000 と $5 を足して「1,005 USD」にしない。違う通貨は円のめやすで出す', () => {
    /** @param {string} text @param {number} i */
    const paid = (text, i) => {
      const { amount, currency } = parsePurchaseAmount(text);
      return {
        id: `sc${i}`, liveId: 'yt-mixed', commentNo: String(i + 1), text: '応援です',
        userId: 'UC0000000000000000000001', nickname: '@mixed', capturedAt: T + i * 60_000,
        ytPlatform: 'youtube', ytKind: 'superchat', ytAmount: amount, ytCurrency: currency,
      };
    };
    const rows = [paid('￥1,000', 0), paid('$5.00', 1)];
    expect(rows[1]).toMatchObject({ ytAmount: 5, ytCurrency: 'USD' });
    const [person] = giftItems(rows, 'youtube');
    expect(person.giftLabel).not.toContain('USD');
    expect(person.giftLabel).toMatch(/^スーパーチャット・メンバー 約[\d,]+円$/);
    const yen = Number(person.giftLabel.replace(/^.*約/, '').replace(/[,円]/g, ''));
    expect(yen).toBeGreaterThan(1_000);
    expect(yen).toBeLessThan(3_000);
  });

  it('YouTube: 通貨が1つなら今まで通り(¥1,000 + ¥500 → 1,500円)', () => {
    const rows = [
      { capturedAt: T, userId: 'UC0000000000000000000002', nickname: '@yen', ytKind: 'superchat', ytAmount: 1000, ytCurrency: 'JPY', text: 'a' },
      { capturedAt: T + 1, userId: 'UC0000000000000000000002', nickname: '@yen', ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY', text: 'b' },
    ];
    const [person] = giftItems(rows, 'youtube');
    expect(person.giftLabel).toBe('スーパーチャット・メンバー 1,500円');
  });
});
