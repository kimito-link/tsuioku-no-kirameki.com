// マーケHTML「声をかけてくれた人」(配信)の並べ順で、まとめて贈ったギフトサブを 1 件として比べない。
//   Twitch のまとめ贈り(submysterygift・msg-param-mass-gift-count=10)と Kick の GiftedSubscriptionsEvent(gifted_total)は
//   1 行に贈った件数(ytGiftCount)を持つ。欄の文字は「Bits・サブスク 10件」と件数を出すのに、並べ順(giftSortKey)は
//   金額の無い行を 1 行 = 1 として足していたため、1 件ずつ 2 回贈った人(2件)の下に 10 件の人が並んでいた。
//   配信中の応援者の並び(ytSupportRanking.js)は件数(ytMembershipGiftUnits)で比べ、10 件の人が上に来る。同じ数え方にそろえる。
//   行は本物の形(Twitch IRC の USERNOTICE・Kick の Pusher の 1 件)を入口の読み手で読み、
//   保存した行 → マーケ出力の行(exportCommentFromStoredRow)に通してから使う。
import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from './kick/kickChatParse.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { aggregateYtSupportRanking } from './youtube/ytSupportRanking.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');

/** 配信の入口(tw-content-entry.js)と同じく、まとめの内訳(giftPartOf)は記録しない */
function twLiveRows(/** @type {string[]} */ lines) {
  return lines.map((l) => parseTwChatLine(l)).filter((r) => r && !r.giftPartOf);
}

/** 保存した行 → マーケ出力の行 */
function exported(/** @type {any[]} */ rows, /** @type {string} */ platform, /** @type {string} */ liveId) {
  return rows.map((r, i) => exportCommentFromStoredRow({ ...r, recordedAt: T + i * 60_000, platform }, i, liveId, {}));
}

/** @param {any[]} comments @param {string} platformId @param {string} liveId */
function giftItems(comments, platformId, liveId) {
  const model = buildOperatorReportModel({ liveId, platformId, contentKind: 'live', comments });
  const thanks = model.sections.find((s) => s.key === 'thanks');
  return (thanks?.data?.items || []).filter((/** @type {any} */ x) => x.kind === 'gift');
}

/** 1 件ずつのギフトサブ(まとめでない subgift) */
const twSingleGift = (/** @type {string} */ id, /** @type {string} */ to, /** @type {number} */ ts) =>
  `@badges=;display-name=Pair;id=${id};login=pair_fan;msg-id=subgift;msg-param-recipient-display-name=${to};msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=${ts};user-id=7 :tmi.twitch.tv USERNOTICE #kenki521`;

/** 1 件ずつ 2 回贈った人が先、あとにまとめて 10 件贈った人(+ 受け取った人ごとの行 10 行) */
function twitchLines() {
  const lines = [twSingleGift('p1', 'r1', 1), twSingleGift('p2', 'r2', 2)];
  lines.push('@badges=;display-name=みんみんついっち;id=m1;login=minto_vtuber;msg-id=submysterygift;msg-param-mass-gift-count=10;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=3;user-id=42 :tmi.twitch.tv USERNOTICE #kenki521');
  for (let i = 0; i < 10; i += 1) {
    lines.push(`@badges=;display-name=みんみんついっち;id=m2-${i};login=minto_vtuber;msg-id=subgift;msg-param-community-gift-id=777;msg-param-recipient-display-name=v${i};msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=${4 + i};user-id=42 :tmi.twitch.tv USERNOTICE #kenki521`);
  }
  return lines;
}

const NOW = Date.parse('2026-11-08T10:00:00Z');
/** Pusher で届く名前(App の Events の GiftedSubscriptionsEvent)。区切りの逆斜線は join で作る */
const KICK_GIFTED = ['App', 'Events', 'GiftedSubscriptionsEvent'].join(String.fromCharCode(92));
const kickFrame = (/** @type {any} */ data) =>
  parsePusherFrame(JSON.stringify({ event: KICK_GIFTED, channel: 'chatrooms.77.v2', data: JSON.stringify(data) }));

describe('声をかけてくれた人: まとめて贈ったギフトサブの並べ順', () => {
  it('前提: 入口の読み手はまとめを 1 行・件数 10 にし、内訳の 10 行は記録しない', () => {
    const rows = twLiveRows(twitchLines());
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ kind: 'membership_gift', giftCount: 10, channelId: 'tw:42' });
    expect(exported(rows, 'twitch', 'tw-gift')[2]).toMatchObject({ ytKind: 'membership_gift', ytGiftCount: 10 });
  });

  it('Twitch: 10 件まとめて贈った人は、1 件ずつ 2 回贈った人より上(配信中の応援者の並びと同じ)', () => {
    const rows = twLiveRows(twitchLines());
    const screen = aggregateYtSupportRanking(rows).supporters.map((s) => s.channelId);
    expect(screen).toEqual(['tw:42', 'tw:7']);

    const items = giftItems(exported(rows, 'twitch', 'tw-gift'), 'twitch', 'tw-gift');
    expect(items.map((x) => x.name)).toEqual(['みんみんついっち', 'Pair']);
    expect(items[0].giftLabel).toBe('Bits・サブスク 10件');
    expect(items[1].giftLabel).toBe('Bits・サブスク 2件');
  });

  it('Kick: gifted_total 5 の人は、1 件ずつ 2 回贈った人より上', () => {
    const opts = { chatroomId: '77', nowMs: NOW };
    const one = (/** @type {string} */ corr, /** @type {string} */ to) =>
      parseKickEvent(kickFrame({ chatroom_id: 77, gifted_usernames: [to], gifter_username: 'Pair', gifted_total: 1, correlation_id: corr }), opts);
    const rows = [
      one('c1', 'a1'),
      one('c2', 'a2'),
      parseKickEvent(kickFrame({ chatroom_id: 77, gifted_usernames: ['b1', 'b2', 'b3', 'b4', 'b5'], gifter_username: 'Rich', gifted_total: 5, correlation_id: 'c3' }), opts),
    ];
    expect(rows.map((r) => r?.giftCount)).toEqual([1, 1, 5]);
    const screen = aggregateYtSupportRanking(rows).supporters.map((s) => s.name);
    expect(screen).toEqual(['Rich', 'Pair']);

    const items = giftItems(exported(rows, 'kick', 'kk-gift'), 'kick', 'kk-gift');
    expect(items.map((x) => x.name)).toEqual(['Rich', 'Pair']);
    expect(items[0].giftLabel).toBe('KICKs・サブスク 5件');
  });

  it('金額のある応援は今まで通り(Bits の数のまま)。件数の無いサブスクは 1', () => {
    const tw = giftItems(
      [
        { capturedAt: T, userId: '1', nickname: 'sub1', login: 'sub1', ytKind: 'membership', ytAmount: 0, ytCurrency: '', text: 'サブスク Tier 1' },
        { capturedAt: T + 1, userId: '2', nickname: 'bits', login: 'bits', ytKind: 'superchat', ytAmount: 100, ytCurrency: 'BITS', text: 'a' },
      ],
      'twitch',
      'tw-mixed',
    );
    expect(tw.map((x) => x.name)).toEqual(['bits', 'sub1']);
  });
});
