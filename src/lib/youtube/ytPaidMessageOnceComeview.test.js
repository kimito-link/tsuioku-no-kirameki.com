// 一言つきの有料の応援(Twitch の「Cheer100 がんばれ」・YouTube のスーパーチャットの一言・Kick の一言つき Kicks)を、
//   コメビュが 2 回出し・2 回読んでいた(#1873 の報告に残った問題)。行の本文とギフトのカードの一言の両方に同じ一言が載り、
//   読み上げも「がんばれ」と「ギフト、100 Bitsを贈りました。がんばれ」の 2 回になっていた。
//   会場の名簿の 1 行(commentMetaLineOf)は本文 1 回 +「🎁 100 Bits」で、一言は 1 回だけ。
//   本物の形(Twitch の IRC の PRIVMSG・YouTube の liveChatPaidMessageRenderer・Kick の KicksGifted)を読み →
//   記録の行(ytRecordToNicoEntry)→ ギフトのカード(buildYtGiftBags)→ コメビュの一覧(buildComeviewTimeline)→
//   読み上げの本文(comeviewVoiceBodyOf)まで通して、一言が 1 回(カードの上)だけになることを確かめる。
import { describe, it, expect } from 'vitest';
import { ytRecordToNicoEntry, pseudoLvForVideoId } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../kick/kickChatParse.js';
import { ytReplayItemToRecord } from './ytReplayChatJson.js';
import { commentMetaLineOf } from '../commentMetaLine.js';
import { buildComeviewTimeline, comeviewVoiceBodyOf } from '../comeviewInstantRender.js';
import { readStoredGiftEvents } from '../giftItemlessCollapse.js';

// Twitch 公式の IRC の PRIVMSG の形(tags・bits)
const cheer = (/** @type {number} */ bits, /** @type {string} */ text, id = 'c1') =>
  `@badges=;bits=${bits};color=;display-name=ファンA;emotes=;id=${id};room-id=713936733;tmi-sent-ts=1762480000123;user-id=58355428 :fan_a!fan_a@fan_a.tmi.twitch.tv PRIVMSG #kimito_link :${text}`;

// Kick の Pusher のフレーム(2026-11-08 実測の KicksGifted の形)
const kicks = (/** @type {Record<string, unknown>} */ data) =>
  parseKickEvent(
    parsePusherFrame(JSON.stringify({ event: 'KicksGifted', channel: 'channel_55', data: JSON.stringify({ gift_transaction_id: 'tx-1', created_at: '2026-11-08T09:46:53.318794143Z', sender: { id: 1002, username: 'Kicker' }, ...data }) })),
    { chatroomId: '77', nowMs: 1762596413000 },
  );

// YouTube の get_live_chat の返事の liveChatPaidMessageRenderer(一言つきのスーパーチャット)
const T = Date.parse('2026-12-20T12:00:00.000Z');
const superChat = ytReplayItemToRecord({
  liveChatPaidMessageRenderer: {
    id: 'SC1',
    authorName: { simpleText: '@yen_fan' },
    authorExternalChannelId: 'UCsc1xxxxxxxxxxxxxxxxxxx',
    purchaseAmountText: { simpleText: '￥500' },
    message: { runs: [{ text: '応援しています' }] },
    timestampUsec: String(T * 1000),
  },
});

const twLv = pseudoLvForVideoId('tw.kimito_link.41234567890');
const kkLv = pseudoLvForVideoId('kk.kicker.1');
const ytLv = pseudoLvForVideoId('dQw4w9WgXcQ');
/** @param {any} r @param {string} lv */
const toEntry = (r, lv) => ytRecordToNicoEntry({ ...r, recordedAt: 1762480001000 }, 0, lv, r.channelId, 0);

/**
 * コメビュと同じ道: 記録の行 → カード(shim が nls_gift_events に出す形 → コメビュの readStoredGiftEvents)→ 一覧 → 読み上げ。
 * @param {any} e 記録の行(ytRecordToNicoEntry の形)
 * @param {string} lv
 */
function comeviewOf(e, lv) {
  const gifts = readStoredGiftEvents(buildYtGiftBags([e], lv, {}).giftEvents);
  const timeline = buildComeviewTimeline([e], gifts, 120);
  const shown = timeline.map((it) => (it.kind === 'gift' ? String(it.message || '') : String(it.text || '')));
  const spoken = timeline.map((it) => comeviewVoiceBodyOf(it));
  return { timeline, shown, spoken };
}

/** @param {string[]} parts @param {string} words */
const timesIn = (parts, words) => parts.filter((p) => p.includes(words)).length;

describe('一言つきの有料の応援: コメビュは一言を 1 回だけ出し・1 回だけ読む(会場の名簿と同じ回数)', () => {
  it('Twitch「Cheer100 がんばれ」: 一言はカードに 1 回、読み上げは「ギフト、100 Bitsを贈りました。がんばれ」の 1 回', () => {
    const e = toEntry(parseTwChatLine(cheer(100, 'Cheer100 がんばれ')), twLv);
    // 会場の名簿: 本文「がんばれ」+ 小さな 1 行「🎁 100 Bits」= 一言は 1 回
    expect(e.text).toBe('がんばれ');
    expect(commentMetaLineOf(e)).toBe('🎁 100 Bits');
    const cv = comeviewOf(e, twLv);
    expect(timesIn(cv.shown, 'がんばれ')).toBe(1);
    expect(timesIn(cv.spoken, 'がんばれ')).toBe(1);
    expect(cv.timeline.map((it) => it.kind)).toEqual(['gift']);
    expect(cv.spoken).toEqual(['ギフト、100 Bitsを贈りました。がんばれ']);
  });

  it('YouTube のスーパーチャット(￥500・「応援しています」): 一言はカードに 1 回、読み上げも 1 回', () => {
    expect(superChat).toMatchObject({ kind: 'superchat', amount: 500, currency: 'JPY', text: '応援しています' });
    const e = toEntry(superChat, ytLv);
    expect(commentMetaLineOf(e)).toBe('🎁 スーパーチャット ￥500');
    const cv = comeviewOf(e, ytLv);
    expect(timesIn(cv.shown, '応援しています')).toBe(1);
    expect(timesIn(cv.spoken, '応援しています')).toBe(1);
    expect(cv.spoken).toEqual(['ギフト、スーパーチャット ￥500を贈りました。応援しています']);
  });

  it('Kick の一言つき Kicks(Rage Quit 500・「がんばれ」): 一言はカードに 1 回、読み上げも 1 回', () => {
    const e = toEntry(kicks({ message: 'がんばれ', gift: { gift_id: 'rage', name: 'Rage Quit', amount: 500 } }), kkLv);
    expect(commentMetaLineOf(e)).toBe('🎁 500 KICKs');
    const cv = comeviewOf(e, kkLv);
    expect(timesIn(cv.shown, 'がんばれ')).toBe(1);
    expect(timesIn(cv.spoken, 'がんばれ')).toBe(1);
    expect(cv.timeline.map((it) => it.kind)).toEqual(['gift']);
  });

  it('ふつうのコメントとニコ生の行は今まで通り行のまま(カードは無い)', () => {
    const plain = toEntry(parseTwChatLine(cheer(0, 'こんばんは').replace(';bits=0', '')), twLv);
    const nico = { commentNo: '5', text: 'わこつ', userId: '123', capturedAt: 1762480001000 };
    const timeline = buildComeviewTimeline([plain, nico], [], 120);
    expect(timeline.map((it) => [it.kind, it.text])).toEqual([
      ['comment', 'こんばんは'],
      ['comment', 'わこつ'],
    ]);
    expect(timeline.map((it) => comeviewVoiceBodyOf(it))).toEqual(['こんばんは', 'わこつ']);
  });
});
