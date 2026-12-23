// Bits だけのチア(本文が自動の「100ビッツ」)・Kick の Kicks(本文が自動の「◯ Kicks を贈りました」)は、
//   本文が金額を言い直しているだけ=一言は無い。会場の名簿の 1 行(commentMetaLineOf)が本文と「🎁 100 Bits」を並べ、
//   コメビュは同じ応援を行・カード・カードの一言で重ねて出し・読んでいた(#1866 の報告)。
//   本物の形(Twitch の IRC の PRIVMSG・Kick の KicksGifted)を読み → 記録の行 → 画面の行(ytNicoShim)に通して確かめる。
import { describe, it, expect } from 'vitest';
import { ytRecordToNicoEntry, pseudoLvForVideoId } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { parsePusherFrame, parseKickEvent } from '../kick/kickChatParse.js';
import { commentMetaLineOf } from '../commentMetaLine.js';
import { paidRowMessage, isPaidRowWithoutMessage } from './ytGiftOnlyRow.js';

// Twitch 公式の IRC の PRIVMSG の形(tags・bits)
const cheer = (/** @type {number} */ bits, /** @type {string} */ text, id = 'c1') =>
  `@badges=;bits=${bits};color=;display-name=ファンA;emotes=;id=${id};room-id=713936733;tmi-sent-ts=1762480000123;user-id=58355428 :fan_a!fan_a@fan_a.tmi.twitch.tv PRIVMSG #kimito_link :${text}`;

// Kick の Pusher のフレーム(2026-11-08 実測の KicksGifted の形)
const kicks = (/** @type {Record<string, unknown>} */ data) =>
  parseKickEvent(
    parsePusherFrame(JSON.stringify({ event: 'KicksGifted', channel: 'channel_55', data: JSON.stringify({ gift_transaction_id: 'tx-1', created_at: '2026-11-08T09:46:53.318794143Z', sender: { id: 1002, username: 'Kicker' }, ...data }) })),
    { chatroomId: '77', nowMs: 1762596413000 },
  );

const twLv = pseudoLvForVideoId('tw.kimito_link.41234567890');
const kkLv = pseudoLvForVideoId('kk.kicker.1');
/** @param {any} r @param {string} lv */
const toEntry = (r, lv) => ytRecordToNicoEntry({ ...r, recordedAt: 1762480001000 }, 0, lv, r.channelId, 0);

describe('Twitch のチア: 本文が金額の言い直しだけなら一言は無い', () => {
  it('「Cheer100」だけ → 本文は「100ビッツ」、名簿の行に「🎁 100 Bits」を重ねない', () => {
    const r = parseTwChatLine(cheer(100, 'Cheer100'));
    expect(r).toMatchObject({ text: '100ビッツ', kind: 'superchat', amount: 100, currency: 'BITS' });
    const e = toEntry(r, twLv);
    expect(paidRowMessage(e)).toBe('');
    expect(commentMetaLineOf(e)).toBe('');
  });

  it('「Cheer100 Cheer50」(印が 2 つ) → 本文は「150ビッツ」、重ねない', () => {
    const e = toEntry(parseTwChatLine(cheer(150, 'Cheer100 Cheer50')), twLv);
    expect(e.text).toBe('150ビッツ');
    expect(paidRowMessage(e)).toBe('');
    expect(commentMetaLineOf(e)).toBe('');
  });

  it('「Cheer100 がんばれ」 → 一言「がんばれ」が 1 回と、ギフトの行「🎁 100 Bits」', () => {
    const e = toEntry(parseTwChatLine(cheer(100, 'Cheer100 がんばれ')), twLv);
    expect(e.text).toBe('がんばれ');
    expect(paidRowMessage(e)).toBe('がんばれ');
    expect(commentMetaLineOf(e)).toBe('🎁 100 Bits');
  });

  it('印を外す前の古い記録(本文に「Cheer100」が残る)でも、印だけなら一言は無い', () => {
    const e = toEntry({ ...parseTwChatLine(cheer(100, 'Cheer100')), text: 'Cheer100' }, twLv);
    expect(paidRowMessage(e)).toBe('');
    expect(commentMetaLineOf(e)).toBe('');
  });
});

describe('Kick の Kicks: 本文が自動の「〜を贈りました」なら一言は無い', () => {
  it('ギフトの名前つき(実測の Hell Yeah・一言なし) → 重ねない', () => {
    const r = kicks({ message: '', gift: { gift_id: 'hell_yeah', name: 'Hell Yeah', amount: 1 } });
    expect(r).toMatchObject({ text: 'Hell Yeahを贈りました', kind: 'superchat', currency: 'KICKS' });
    const e = toEntry(r, kkLv);
    expect(paidRowMessage(e)).toBe('');
    expect(commentMetaLineOf(e)).toBe('');
  });

  it('ギフトの名前なし → 「100 Kicks を贈りました」、重ねない', () => {
    const e = toEntry(kicks({ gift: { amount: 100 } }), kkLv);
    expect(e.text).toBe('100 Kicks を贈りました');
    expect(paidRowMessage(e)).toBe('');
    expect(commentMetaLineOf(e)).toBe('');
  });

  it('一言つき → 一言が 1 回と「🎁 500 KICKs」', () => {
    const e = toEntry(kicks({ message: 'がんばれ', gift: { gift_id: 'rage', name: 'Rage Quit', amount: 500 } }), kkLv);
    expect(paidRowMessage(e)).toBe('がんばれ');
    expect(commentMetaLineOf(e)).toBe('🎁 500 KICKs');
  });

  it('日本語の一言が「を贈りました」で終わっても、自動の文ではないので一言のまま', () => {
    const e = toEntry(kicks({ message: '誕生日に花を贈りました', gift: { amount: 100 } }), kkLv);
    expect(paidRowMessage(e)).toBe('誕生日に花を贈りました');
  });
});

describe('コメビュ・読み上げも同じ決まり(行・カードの一言で金額を重ねない)', () => {
  it('チアだけ・Kicks だけの行は「一言の無い有料の行」(カードがあるので行を出さない・読まない)', () => {
    expect(isPaidRowWithoutMessage(toEntry(parseTwChatLine(cheer(100, 'Cheer100')), twLv))).toBe(true);
    expect(isPaidRowWithoutMessage(toEntry(kicks({ gift: { amount: 100 } }), kkLv))).toBe(true);
    expect(isPaidRowWithoutMessage(toEntry(parseTwChatLine(cheer(100, 'Cheer100 がんばれ')), twLv))).toBe(false);
    // 本文が空の有料の行(以前からの決まり)と、ふつうのコメント・ニコ生の行は今まで通り
    expect(isPaidRowWithoutMessage({ ytKind: 'superchat', text: '', ytAmount: 500, ytCurrency: 'JPY' })).toBe(true);
    expect(isPaidRowWithoutMessage(toEntry(parseTwChatLine(cheer(100, '100ビッツ').replace(';bits=100', '')), twLv))).toBe(false);
    expect(isPaidRowWithoutMessage({ text: '100ビッツ' })).toBe(false);
  });

  it('ギフトのカードの一言(読み上げの「ギフト、100 Bitsを贈りました。」の後ろ)に金額を重ねない', () => {
    const rows = [
      parseTwChatLine(cheer(100, 'Cheer100', 'a')),
      parseTwChatLine(cheer(100, 'Cheer100 がんばれ', 'b')),
    ].map((r, i) => ytRecordToNicoEntry({ ...r, recordedAt: 1 + i }, i, twLv, r.channelId, i));
    const ev = buildYtGiftBags(rows, twLv, {}).giftEvents.map((/** @type {any} */ g) => [g.itemName, g.message]);
    expect(ev).toEqual([
      ['100 Bits', ''],
      ['100 Bits', 'がんばれ'],
    ]);
    const k = buildYtGiftBags([toEntry(kicks({ gift: { gift_id: 'hell_yeah', name: 'Hell Yeah', amount: 1 } }), kkLv)], kkLv, {}).giftEvents;
    expect(k.map((/** @type {any} */ g) => g.message)).toEqual(['']);
  });
});
