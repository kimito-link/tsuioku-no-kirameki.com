// メンバーの応援(YouTube のメンバー加入・メンバー歴・メンバーシップギフト・Twitch のサブスク/再サブ/ギフトサブ・
//   Kick のサブスク/再サブのお祝い)と、スーパーステッカーを、コメビュが 2 回出し・2 回読んでいた(#1877 の報告に残った問題)。
//   コメントの行(本文)とギフトのカード(一言 = paidRowMessage = 本文)の両方に同じ文が載り、
//   読み上げも「半年！」と「ギフト、サブスクを贈りました。半年！」の 2 回になっていた。
//   会場の名簿の 1 行は本文だけ(commentMetaLineOf は ''・スーパーチャット以外に小さな行は付かない)で、文は 1 回。
//   本物の形(YouTube の liveChatMembershipItemRenderer・liveChatSponsorshipsGiftPurchaseAnnouncementRenderer・
//   liveChatPaidStickerRenderer、Twitch の IRC の USERNOTICE、Kick の SubscriptionEvent・再サブのお祝い)を読み →
//   記録の行(ytRecordToNicoEntry)→ ギフトのカード(buildYtGiftBags → readStoredGiftEvents)→
//   コメビュの一覧(buildComeviewTimeline)→ 読み上げの本文(comeviewVoiceBodyOf)まで通して、文が 1 回(カードの上)だけになることを確かめる。
import { describe, it, expect } from 'vitest';
import { ytRecordToNicoEntry, pseudoLvForVideoId } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../kick/kickChatParse.js';
import { ytReplayItemToRecord } from './ytReplayChatJson.js';
import { commentMetaLineOf } from '../commentMetaLine.js';
import { buildComeviewTimeline, comeviewVoiceBodyOf } from '../comeviewInstantRender.js';
import { readStoredGiftEvents } from '../giftItemlessCollapse.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');
const ytBase = {
  id: 'M1',
  authorName: { simpleText: '@member_fan' },
  authorExternalChannelId: 'UCmemberxxxxxxxxxxxxxxxx',
  timestampUsec: String(T * 1000),
};
// YouTube の get_live_chat の liveChatMembershipItemRenderer(ytReplayChatJson.test.js と同じ形)
const ytMilestoneWithWords = ytReplayItemToRecord({
  liveChatMembershipItemRenderer: {
    ...ytBase,
    headerPrimaryText: { runs: [{ text: 'Member for ' }, { text: '6' }, { text: ' months' }] },
    headerSubtext: { simpleText: 'サポーター' },
    message: { runs: [{ text: 'いつも楽しい！' }] },
  },
});
const ytMilestoneNoWords = ytReplayItemToRecord({
  liveChatMembershipItemRenderer: {
    ...ytBase,
    id: 'M2',
    headerPrimaryText: { runs: [{ text: 'メンバー歴 ' }, { text: '17' }, { text: ' か月' }] },
    headerSubtext: { simpleText: 'サポーター' },
  },
});
const ytJoin = ytReplayItemToRecord({
  liveChatMembershipItemRenderer: { ...ytBase, id: 'M3', headerSubtext: { runs: [{ text: 'Welcome to ' }, { text: 'ほしぞら組' }, { text: '!' }] } },
});
// メンバーシップギフトの購入(header の下に中身・runs の分け方は holodata/masterchat と同じ)
const ytGiftPurchase = ytReplayItemToRecord({
  liveChatSponsorshipsGiftPurchaseAnnouncementRenderer: {
    id: 'G1',
    timestampUsec: String(T * 1000),
    authorExternalChannelId: 'UCgggggggggggggggggggggg',
    header: {
      liveChatSponsorshipsHeaderRenderer: {
        authorName: { simpleText: '@gifter' },
        primaryText: { runs: [{ text: 'Gifted ' }, { text: '10' }, { text: ' ' }, { text: 'りんくちゃんねる' }, { text: ' memberships' }] },
      },
    },
  },
});
// スーパーステッカー(本文はステッカーの説明)
const ytSticker = ytReplayItemToRecord({
  liveChatPaidStickerRenderer: {
    ...ytBase,
    id: 'S1',
    purchaseAmountText: { simpleText: '￥200' },
    sticker: { accessibility: { accessibilityData: { label: 'ハートを持った犬' } } },
  },
});

// Twitch 公式の IRC の USERNOTICE(twIrcParse.test.js と同じ行)。
//   system-msg の空白は IRC の書き方で「逆斜線 + s」。パスの見張り(check:absolute-paths)に当たらないよう組み立てる
const ircSpaced = (/** @type {string[]} */ words) => words.join(`${String.fromCharCode(92)}s`);
const twResub =
  `@badges=subscriber/0;display-name=NewSub;id=aaa;login=newsub;msg-id=resub;msg-param-cumulative-months=6;msg-param-sub-plan=2000;room-id=1;system-msg=${ircSpaced(['NewSub', 'subscribed', 'at', 'Tier', '2.'])};tmi-sent-ts=1;user-id=99 :tmi.twitch.tv USERNOTICE #kimito_link :半年！`;
const twPrime =
  `@display-name=P;id=b;login=p;msg-id=sub;msg-param-sub-plan=Prime;system-msg=${ircSpaced(['P', 'subscribed', 'with', 'Prime.'])};tmi-sent-ts=1;user-id=7 :tmi.twitch.tv USERNOTICE #c`;
const twMystery =
  `@display-name=Gifter;id=m1;login=gifter;msg-id=submysterygift;msg-param-mass-gift-count=5;msg-param-sub-plan=1000;system-msg=${ircSpaced(['Gifter', 'is', 'gifting', '5'])};tmi-sent-ts=1;user-id=5 :tmi.twitch.tv USERNOTICE #c`;

// Kick の Pusher のフレーム(kickChatParse.test.js / kickRealtime.test.js の 2026-11-08 実測の形)。
//   イベント名の区切りは逆斜線なので、パスの見張り(check:absolute-paths)に当たらないよう join で作る
const kickEvent = (/** @type {string} */ name) => ['App', 'Events', name].join('\\');
const kickFrame = (/** @type {string} */ name, /** @type {Record<string, unknown>} */ data) =>
  parseKickEvent(parsePusherFrame(JSON.stringify({ event: kickEvent(name), channel: 'chatrooms.77.v2', data: JSON.stringify(data) })), {
    chatroomId: '77',
    nowMs: Date.parse('2026-11-08T10:00:00Z'),
    idOfSlug: (/** @type {string} */ s) => (s === 'fan-a' ? '1234' : ''),
  });
const kickSub = kickFrame('SubscriptionEvent', { chatroom_id: 77, username: 'Fan_A', months: 3 });
const kickCelebration = kickFrame('ChatMessageEvent', {
  id: 'c1',
  chatroom_id: 77,
  content: 'ok',
  type: 'celebration',
  created_at: '2026-11-08T09:49:53+00:00',
  sender: { id: 1008, username: 'reema_505a', slug: 'reema-505a', identity: { badges: [] } },
  metadata: { celebration: { type: 'subscription_renewed', total_months: 26 } },
});

const ytLv = pseudoLvForVideoId('dQw4w9WgXcQ');
const twLv = pseudoLvForVideoId('tw.kimito_link.41234567890');
const kkLv = pseudoLvForVideoId('kk.fan-a.1');
/** @param {any} r @param {string} lv */
const toEntry = (r, lv) => ytRecordToNicoEntry({ ...r, recordedAt: 1762480001000 }, 0, lv, r.channelId, 0);

/**
 * コメビュと同じ道: 記録の行 → カード(shim が nls_gift_events に出す形 → コメビュの readStoredGiftEvents)→ 一覧 → 読み上げ。
 * @param {any} e
 * @param {string} lv
 */
function comeviewOf(e, lv) {
  const gifts = readStoredGiftEvents(buildYtGiftBags([e], lv, {}).giftEvents);
  const timeline = buildComeviewTimeline([e], gifts, 120);
  const shown = timeline.map((it) => (it.kind === 'gift' ? String(it.message || '') : String(it.text || '')));
  const spoken = timeline.map((it) => comeviewVoiceBodyOf(it));
  return { gifts, timeline, shown, spoken };
}

/** @param {string[]} parts @param {string} words */
const timesIn = (parts, words) => parts.filter((p) => p.includes(words)).length;

/** @type {[string, () => any, string, string][]} [呼び名, 記録の行, lv, 1 回だけ出る文] */
const CASES = [
  ['YouTube のメンバー歴(本人の一言「いつも楽しい！」)', () => ytMilestoneWithWords, ytLv, 'いつも楽しい！'],
  ['YouTube のメンバー歴(一言なし・「メンバー歴 17 か月」)', () => ytMilestoneNoWords, ytLv, 'メンバー歴 17 か月'],
  ['YouTube のメンバー加入(歓迎の一文)', () => ytJoin, ytLv, 'Welcome to ほしぞら組!'],
  ['YouTube のメンバーシップギフト(10 件)', () => ytGiftPurchase, ytLv, 'Gifted 10 りんくちゃんねる memberships'],
  ['YouTube のスーパーステッカー', () => ytSticker, ytLv, 'ハートを持った犬'],
  ['Twitch の再サブ(本人の一言「半年！」)', () => parseTwChatLine(twResub), twLv, '半年！'],
  ['Twitch の Prime のサブスク(一言なし)', () => parseTwChatLine(twPrime), twLv, 'サブスク Prime'],
  ['Twitch のまとめのギフトサブ(5 件)', () => parseTwChatLine(twMystery), twLv, 'ギフトサブを5件贈りました'],
  ['Kick のサブスク(3 か月目)', () => kickSub, kkLv, 'サブスク(3か月目)'],
  ['Kick の再サブのお祝い(26 か月目・一言「ok」)', () => kickCelebration, kkLv, 'サブスク(26か月目)「ok」'],
];

describe('メンバーの応援・スーパーステッカー: コメビュは文を 1 回だけ出し・1 回だけ読む(会場の名簿と同じ回数)', () => {
  it.each(CASES)('%s', (_label, rec, lv, words) => {
    const r = rec();
    expect(r, '本物の形が読めている').toBeTruthy();
    const e = toEntry(r, lv);
    expect(String(e.text)).toBe(words);
    // 会場の名簿: 本文 1 回だけ(スーパーチャット以外に「🎁 …」の小さな行は付かない)
    expect(commentMetaLineOf(e)).toBe('');
    const cv = comeviewOf(e, lv);
    // カードは同じ行から 1 枚できて、文はカードの一言に載る(保存した行は書き換えない)
    expect(cv.gifts).toHaveLength(1);
    expect(timesIn(cv.shown, words)).toBe(1);
    expect(timesIn(cv.spoken, words)).toBe(1);
    expect(cv.timeline.map((it) => it.kind)).toEqual(['gift']);
  });

  it('メンバー歴の本人の一言はカードの上に残り、読み上げでも 1 回読む', () => {
    const cv = comeviewOf(toEntry(ytMilestoneWithWords, ytLv), ytLv);
    expect(cv.spoken).toEqual(['ギフト、メンバー歴を贈りました。いつも楽しい！']);
  });

  it('レイドとふつうのコメントは今まで通り行のまま(カードは無い)', () => {
    const raid = parseTwChatLine(
      '@display-name=R;id=r1;login=r;msg-id=raid;msg-param-viewerCount=42;system-msg=x;tmi-sent-ts=1;user-id=8 :tmi.twitch.tv USERNOTICE #c',
    );
    const plain = parseTwChatLine(
      '@badges=;color=;display-name=ファンA;emotes=;id=p1;room-id=1;tmi-sent-ts=1762480000123;user-id=58355428 :fan_a!fan_a@fan_a.tmi.twitch.tv PRIVMSG #kimito_link :こんばんは',
    );
    const rows = [toEntry(raid, twLv), toEntry(plain, twLv)];
    const gifts = readStoredGiftEvents(buildYtGiftBags(rows, twLv, {}).giftEvents);
    expect(gifts).toHaveLength(0);
    const timeline = buildComeviewTimeline(rows, gifts, 120);
    expect(timeline.map((it) => [it.kind, it.text])).toEqual([
      ['comment', '42人でレイドしてきました'],
      ['comment', 'こんばんは'],
    ]);
  });
});
