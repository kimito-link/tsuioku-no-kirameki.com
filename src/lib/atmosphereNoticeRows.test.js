// 他サービスの知らせ(TikTok のフォロー・Twitch のレイド/連続視聴の記念)を「場の空気」のコメントに数えない。
//   ニコ生の来場のお知らせは帯から外していた(人の言葉ではない)のに、他サービスの知らせは
//   「フォローしました」「42人でレイドしてきました」が本文のあるコメントとして気持ちの分類・話題・人の広がりに入っていた。
//   行の形は本物の入口(parseTtSocialFollow の 2026-12-05 PC 実測の形・parseTwChatLine の USERNOTICE)から作る。
import { describe, expect, it } from 'vitest';
import { computeAtmosphereBalance, normalizeAtmosphereComments, recentAtmosphereRows } from './atmosphereBalance.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { parseTtSocialFollow } from './tiktok/ttParse.js';
import { parseTwChatLine } from './twitch/twIrcParse.js';

const enc = new TextEncoder();
/** @param {bigint|number} v */
function varint(v) {
  let x = BigInt(v);
  const out = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
}
const fv = (/** @type {number} */ no, /** @type {bigint|number} */ v) => [...varint((no << 3) | 0), ...varint(v)];
const fb = (/** @type {number} */ no, /** @type {number[]|string} */ b) => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : [...b];
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
};

const NOW = 1766500000000;
const LV = 'tt:host';
const ttFollow = parseTtSocialFollow(new Uint8Array([
  ...fb(1, [...fb(1, 'WebcastSocialMessage'), ...fv(4, NOW), ...fb(8, [...fb(1, 'pm_main_follow_message_viewer_2'), ...fb(2, '{0:user} followed the LIVE creator')])]),
  ...fb(2, [...fv(1, 7048648055964419073n), ...fb(3, 'あきら'), ...fb(38, 'akira.i8600')]),
  ...fv(4, 1),
]), { msgId: '7571000000000000007', uniqueId: 'host', nowMs: NOW });
const twRaid = parseTwChatLine('@display-name=Raider;id=r1;login=raider;msg-id=raid;msg-param-viewerCount=42;system-msg=42\\sraiders;tmi-sent-ts=1;user-id=8 :tmi.twitch.tv USERNOTICE #c');
const twMilestone = parseTwChatLine('@display-name=Fan;id=m1;login=fan;msg-id=viewermilestone;msg-param-category=watch-streak;msg-param-value=5;tmi-sent-ts=1;user-id=9 :tmi.twitch.tv USERNOTICE #c');

/** 記録の行 → 画面・レポートに渡す形(本物の書き出しの部品) */
const shown = (/** @type {any} */ r, /** @type {number} */ i) => ({ ...exportCommentFromStoredRow({ ...r, recordedAt: NOW + i * 1000 }, i, LV), ...(r.isSystem ? { isSystem: true } : {}), ...(r.commentType ? { commentType: r.commentType } : {}) });
const talk = (/** @type {string} */ text, /** @type {string} */ uid, /** @type {number} */ i) => shown({ id: `c${i}`, channelId: uid, name: uid, text, kind: 'text' }, i);

const rows = [
  talk('こんばんは', 'tt:1', 0),
  shown(ttFollow, 1),
  talk('今日もかわいい', 'tt:2', 2),
  shown(twRaid, 3),
  shown(twMilestone, 4),
];

describe('他サービスの知らせは場の空気のコメントに数えない(ニコ生の来場のお知らせと同じ決まり)', () => {
  it('本物の入口の形', () => {
    expect(ttFollow).toMatchObject({ kind: 'follow', text: 'フォローしました', isSystem: true });
    expect(twRaid).toMatchObject({ kind: 'tw_raid', text: '42人でレイドしてきました' });
    expect(twMilestone).toMatchObject({ kind: 'tw_milestone', text: '5回連続で見に来ました' });
  });

  it('横の欄・会場の帯の行(recentAtmosphereRows)に知らせの行を入れない', () => {
    expect(recentAtmosphereRows(rows).map((r) => r.text)).toEqual(['こんばんは', '今日もかわいい']);
  });

  it('帯の「本文のあるコメント N 件」と人の広がりは、人のコメントだけ', () => {
    const bal = computeAtmosphereBalance(rows);
    expect(bal.classified).toBe(2);
    expect(bal.total).toBe(2);
    expect(bal.uniquePeople).toBe(2);
  });

  it('会場の行(normalizeAtmosphereComments)も同じ', () => {
    expect(normalizeAtmosphereComments(rows).map((r) => r.text)).toEqual(['こんばんは', '今日もかわいい']);
  });

  it('ニコ生の来場のお知らせは今までどおり外す・ふつうのコメントとギフトは残す', () => {
    const nico = [
      { text: '「ゲーム」が好きな1人が来場しました', commentNo: '', capturedAt: NOW },
      { text: 'わこつ', userId: '5', nickname: 'a', capturedAt: NOW + 1 },
      { text: 'ギフト いつもありがとう', userId: '6', nickname: 'b', ytKind: 'superchat', ytPlatform: 'showroom', ytGiftName: 'ギフト', capturedAt: NOW + 2 },
    ];
    expect(recentAtmosphereRows(nico).map((r) => r.text)).toEqual(['わこつ', 'ギフト いつもありがとう']);
  });
});
