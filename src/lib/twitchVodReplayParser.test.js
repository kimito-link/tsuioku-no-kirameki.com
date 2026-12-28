// twitchVodReplayParser.test.js
import { describe, it, expect } from 'vitest';
import {
  parseTwitchOffsetSeconds,
  parseTwitchVodReply,
  parseTwitchVodSupport,
  normalizeTwitchVodComment,
  summarizeTwitchVodCapture,
} from './twitchVodReplayParser.js';

describe('twitchVodReplayParser (Muse 純粋関数)', () => {

// --- parseTwitchOffsetSeconds ---

it('offset: "1:23:45" -> 5025', () => {
  expect(parseTwitchOffsetSeconds('1:23:45')).toBe(5025);
});

it('offset: "05:12" -> 312', () => {
  expect(parseTwitchOffsetSeconds('05:12')).toBe(312);
});

it('offset: "0:09" -> 9', () => {
  expect(parseTwitchOffsetSeconds('0:09')).toBe(9);
});

it('offset: "0:00" -> 0 and "2:00:00" -> 7200', () => {
  expect(parseTwitchOffsetSeconds('0:00')).toBe(0);
  expect(parseTwitchOffsetSeconds('2:00:00')).toBe(7200);
});

it('offset: empty / whitespace -> null', () => {
  expect(parseTwitchOffsetSeconds('')).toBe(null);
  expect(parseTwitchOffsetSeconds('   ')).toBe(null);
});

it('offset: invalid strings -> null', () => {
  expect(parseTwitchOffsetSeconds('abc')).toBe(null);
  expect(parseTwitchOffsetSeconds('1:2:3:4')).toBe(null);
  expect(parseTwitchOffsetSeconds('12')).toBe(null);
  expect(parseTwitchOffsetSeconds('1:')).toBe(null);
  expect(parseTwitchOffsetSeconds(':12')).toBe(null);
  expect(parseTwitchOffsetSeconds('1.5:12')).toBe(null);
});

it('offset: surrounding whitespace is trimmed', () => {
  expect(parseTwitchOffsetSeconds('  05:12  ')).toBe(312);
});

it('offset: fullwidth digits and colon are absorbed via NFKC', () => {
  expect(parseTwitchOffsetSeconds('０５：１２')).toBe(312);
  expect(parseTwitchOffsetSeconds('１:２３:４５')).toBe(5025);
});

it('offset: negative -> null', () => {
  expect(parseTwitchOffsetSeconds('-1:00')).toBe(null);
  expect(parseTwitchOffsetSeconds('1:-05')).toBe(null);
});

it('offset: minutes/seconds >= 60 -> null', () => {
  expect(parseTwitchOffsetSeconds('1:75')).toBe(null);
  expect(parseTwitchOffsetSeconds('75:12')).toBe(null);
  expect(parseTwitchOffsetSeconds('1:60:00')).toBe(null);
  expect(parseTwitchOffsetSeconds('1:00:60')).toBe(null);
});

it('offset: non-string input -> null, never throws', () => {
  expect(parseTwitchOffsetSeconds(null)).toBe(null);
  expect(parseTwitchOffsetSeconds(undefined)).toBe(null);
  expect(parseTwitchOffsetSeconds(312)).toBe(null);
  expect(parseTwitchOffsetSeconds({})).toBe(null);
});

// --- parseTwitchVodReply ---

it('reply: explicit author wins, leading @ stripped and trimmed', () => {
  expect(parseTwitchVodReply('hello', ' @Alice ', 'orig text')).toEqual({
    replyToAuthor: 'Alice',
    replyToText: 'orig text',
    bodyText: 'hello',
  });
});

it('reply: explicit author without @ is used as-is (trimmed)', () => {
  const r = parseTwitchVodReply('@bob hi', 'Carol', null);
  expect(r.replyToAuthor).toBe('Carol');
  expect(r.bodyText).toBe('@bob hi');
  expect(r.replyToText).toBe(null);
});

it('reply: implicit @username at start is extracted', () => {
  expect(parseTwitchVodReply('@bob_123 hello there', null, null)).toEqual({
    replyToAuthor: 'bob_123',
    replyToText: null,
    bodyText: 'hello there',
  });
});

it('reply: implicit @username with fullwidth space separator', () => {
  const r = parseTwitchVodReply('@alice　こんにちは', '', '');
  expect(r.replyToAuthor).toBe('alice');
  expect(r.bodyText).toBe('こんにちは');
});

it('reply: plain text has no reply', () => {
  expect(parseTwitchVodReply('just a comment', null, null)).toEqual({
    replyToAuthor: null,
    replyToText: null,
    bodyText: 'just a comment',
  });
});

it('reply: email address is not a reply', () => {
  const r = parseTwitchVodReply('foo@example.com please', null, null);
  expect(r.replyToAuthor).toBe(null);
  expect(r.bodyText).toBe('foo@example.com please');
});

it('reply: lone @ is not a reply', () => {
  expect(parseTwitchVodReply('@ hello', null, null).replyToAuthor).toBe(null);
  expect(parseTwitchVodReply('@', null, null).replyToAuthor).toBe(null);
  expect(parseTwitchVodReply('@x hi', null, null).replyToAuthor).toBe(null);
});

it('reply: @username without trailing whitespace is not a reply', () => {
  expect(parseTwitchVodReply('@bob', null, null).replyToAuthor).toBe(null);
  expect(parseTwitchVodReply('@bob,hi', null, null).replyToAuthor).toBe(null);
});

it('reply: username length limits (25 ok, 26 not)', () => {
  const ok = 'a'.repeat(25);
  expect(parseTwitchVodReply(`@${ok} hi`, null, null).replyToAuthor).toBe(ok);
  const tooLong = 'a'.repeat(26);
  expect(parseTwitchVodReply(`@${tooLong} hi`, null, null).replyToAuthor).toBe(null);
});

it('reply: empty explicit author falls back to implicit parsing', () => {
  const r = parseTwitchVodReply('@dave yo', '  ', null);
  expect(r.replyToAuthor).toBe('dave');
  expect(r.bodyText).toBe('yo');
});

it('reply: explicit author of only "@" falls back to implicit parsing', () => {
  const r = parseTwitchVodReply('@erin yo', '@', null);
  expect(r.replyToAuthor).toBe('erin');
});

it('reply: null / non-string text never throws', () => {
  expect(parseTwitchVodReply(null, null, null)).toEqual({
    replyToAuthor: null,
    replyToText: null,
    bodyText: '',
  });
  expect(parseTwitchVodReply(undefined, undefined, undefined)).toEqual({
    replyToAuthor: null,
    replyToText: null,
    bodyText: '',
  });
});

// --- parseTwitchVodSupport ---

it('support: giftCount > 0 -> sub_gift, highest priority', () => {
  expect(
    parseTwitchVodSupport({ text: 'Cheer100', bits: 500, subMonths: 3, giftCount: 2, giftLabel: 'x' })).toEqual({ hasGift: true, giftKind: 'sub_gift', giftLabel: 'サブスクギフト', amount: 2 },
  );
});

it('support: bits field > 0 -> bits', () => {
  expect(parseTwitchVodSupport({ text: '', bits: 250 })).toEqual({
    hasGift: true,
    giftKind: 'bits',
    giftLabel: 'ビッツ',
    amount: 250,
  });
});

it('support: cheer tokens in text are summed when bits unspecified', () => {
  expect(parseTwitchVodSupport({ text: 'Cheer100 nice cheer500 wow' })).toEqual({
    hasGift: true,
    giftKind: 'bits',
    giftLabel: 'ビッツ',
    amount: 600,
  });
});

it('support: cheer is case-insensitive, Cheer0 does not count', () => {
  const r = parseTwitchVodSupport({ text: 'CHEER10 Cheer0 cHeEr5' });
  expect(r.giftKind).toBe('bits');
  expect(r.amount).toBe(15);
});

it('support: bits priority over subMonths', () => {
  const r = parseTwitchVodSupport({ text: '', bits: 10, subMonths: 6 });
  expect(r.giftKind).toBe('bits');
  expect(r.amount).toBe(10);
});

it('support: subMonths > 0 -> sub', () => {
  expect(parseTwitchVodSupport({ text: '', subMonths: 12 })).toEqual({
    hasGift: true,
    giftKind: 'sub',
    giftLabel: 'サブスク',
    amount: 12,
  });
});

it('support: giftLabel only -> other, trimmed', () => {
  expect(parseTwitchVodSupport({ text: '', giftLabel: '  ハイプトレイン  ' })).toEqual({
    hasGift: true,
    giftKind: 'other',
    giftLabel: 'ハイプトレイン',
    amount: null,
  });
});

it('support: nothing -> no gift', () => {
  const none = { hasGift: false, giftKind: null, giftLabel: null, amount: null };
  expect(parseTwitchVodSupport({ text: 'hello' })).toEqual(none);
  expect(parseTwitchVodSupport({})).toEqual(none);
  expect(parseTwitchVodSupport(null)).toEqual(none);
  expect(parseTwitchVodSupport(undefined)).toEqual(none);
  expect(
    parseTwitchVodSupport({ text: '', bits: 0, subMonths: 0, giftCount: 0, giftLabel: '  ' })).toEqual(none,
  );
});

it('support: negative / NaN amounts do not count', () => {
  const none = { hasGift: false, giftKind: null, giftLabel: null, amount: null };
  expect(parseTwitchVodSupport({ text: '', bits: -5, subMonths: NaN, giftCount: -1 })).toEqual(none);
});

// --- normalizeTwitchVodComment ---

it('normalize: full comment', () => {
  expect(
    normalizeTwitchVodComment({
      id: 'c1',
      offsetText: '1:23:45',
      author: 'Alice',
      authorLogin: 'AliceLogin',
      text: '@bob hello',
      bits: 100,
    })).toEqual({
      id: 'c1',
      offsetSec: 5025,
      offsetText: '1:23:45',
      author: 'Alice',
      authorKey: 'tw:alicelogin',
      text: '@bob hello',
      bodyText: 'hello',
      replyToAuthor: 'bob',
      replyToText: null,
      hasGift: true,
      giftKind: 'bits',
      giftLabel: 'ビッツ',
      giftAmount: 100,
    },
  );
});

it('normalize: authorKey from authorLogin is lowercased with tw: prefix', () => {
  const r = normalizeTwitchVodComment({ author: 'Bob', authorLogin: 'BOB_X', text: 'hi' });
  expect(r.authorKey).toBe('tw:bob_x');
});

it('normalize: authorKey falls back to NFKC lowercased author with twname: prefix', () => {
  const r = normalizeTwitchVodComment({ author: 'Ｃａｒｏｌ', text: 'hi' });
  expect(r.authorKey).toBe('twname:carol');
});

it('normalize: authorKey is null when author and login are empty', () => {
  const r = normalizeTwitchVodComment({ author: ' ', authorLogin: '', text: 'hi' });
  expect(r.authorKey).toBe(null);
  expect(r.author).toBe(null);
});

it('normalize: explicit reply fields pass through', () => {
  const r = normalizeTwitchVodComment({
    author: 'A',
    text: 'thanks!',
    replyToAuthor: '@dave',
    replyToText: 'earlier message',
  });
  expect(r.replyToAuthor).toBe('dave');
  expect(r.replyToText).toBe('earlier message');
  expect(r.bodyText).toBe('thanks!');
});

it('normalize: fallback id is built from offset, authorKey and text head, and is stable', () => {
  const raw = { offsetText: '05:12', authorLogin: 'Eve', text: 'abcdefghijklmnopqrstuvwxYZ more' };
  const a = normalizeTwitchVodComment(raw);
  const b = normalizeTwitchVodComment(raw);
  expect(a.id).toBe(b.id);
  expect(a.id).toBe('tw-fallback:312:tw:eve:abcdefghijklmnopqrstuvwx');
  const c = normalizeTwitchVodComment({ ...raw, text: 'different text here' });
  expect(a.id).not.toBe(c.id);
});

it('normalize: empty id string also uses fallback', () => {
  const r = normalizeTwitchVodComment({ id: '  ', offsetText: '0:09', author: 'Fay', text: 'hey' });
  expect(r.id).toBe('tw-fallback:9:twname:fay:hey');
});

it('normalize: invalid offset -> offsetSec null, offsetText preserved', () => {
  const r = normalizeTwitchVodComment({ offsetText: '1:75', author: 'Gus', text: 'hi' });
  expect(r.offsetSec).toBe(null);
  expect(r.offsetText).toBe('1:75');
});

it('normalize: gift fields are renamed (amount -> giftAmount)', () => {
  const r = normalizeTwitchVodComment({ author: 'Hana', text: 'yay', giftCount: 3 });
  expect(r.hasGift).toBe(true);
  expect(r.giftKind).toBe('sub_gift');
  expect(r.giftLabel).toBe('サブスクギフト');
  expect(r.giftAmount).toBe(3);
});

it('normalize: null / empty input never throws and returns the unified shape', () => {
  for (const raw of [null, undefined, {}, 'nope', 42]) {
    const r = normalizeTwitchVodComment(raw);
    expect(Object.keys(r)).toEqual([
      'id', 'offsetSec', 'offsetText', 'author', 'authorKey', 'text', 'bodyText',
      'replyToAuthor', 'replyToText', 'hasGift', 'giftKind', 'giftLabel', 'giftAmount',
    ]);
    expect(r.text).toBe('');
    expect(r.authorKey).toBe(null);
    expect(r.hasGift).toBe(false);
  }
});

// --- summarizeTwitchVodCapture ---

it('summarize: aggregates a mixed capture', () => {
  const items = [
    normalizeTwitchVodComment({ id: '1', offsetText: '0:01', authorLogin: 'alice', text: 'hi', bits: 100 }),
    normalizeTwitchVodComment({ id: '2', offsetText: '0:02', authorLogin: 'alice', text: '@bob yo' }),
    normalizeTwitchVodComment({ id: '3', offsetText: 'bad', authorLogin: 'bob', text: 'Cheer50' }),
    normalizeTwitchVodComment({ id: '4', author: '', text: 'anon gift', giftCount: 1 }),
  ];
  expect(summarizeTwitchVodCapture(items)).toEqual({
    totalComments: 4,
    uniqueAuthors: 2,
    replyCount: 1,
    giftCount: 3,
    totalBits: 150,
    withOffsetCount: 2,
  });
});

it('summarize: empty array -> all zeros', () => {
  expect(summarizeTwitchVodCapture([])).toEqual({
    totalComments: 0,
    uniqueAuthors: 0,
    replyCount: 0,
    giftCount: 0,
    totalBits: 0,
    withOffsetCount: 0,
  });
});

it('summarize: non-array input -> all zeros, never throws', () => {
  const zeros = {
    totalComments: 0, uniqueAuthors: 0, replyCount: 0,
    giftCount: 0, totalBits: 0, withOffsetCount: 0,
  };
  expect(summarizeTwitchVodCapture(null)).toEqual(zeros);
  expect(summarizeTwitchVodCapture(undefined)).toEqual(zeros);
  expect(summarizeTwitchVodCapture('nope')).toEqual(zeros);
});

it('summarize: null authorKey is not counted as a unique author, offset 0 counts', () => {
  const items = [
    { authorKey: null, replyToAuthor: null, hasGift: false, giftKind: null, giftAmount: null, offsetSec: 0 },
    { authorKey: null, replyToAuthor: null, hasGift: false, giftKind: null, giftAmount: null, offsetSec: null },
    { authorKey: 'tw:x', replyToAuthor: null, hasGift: false, giftKind: null, giftAmount: null, offsetSec: 5 },
  ];
  const s = summarizeTwitchVodCapture(items);
  expect(s.totalComments).toBe(3);
  expect(s.uniqueAuthors).toBe(1);
  expect(s.withOffsetCount).toBe(2);
});

it('summarize: totalBits only sums bits kind, not sub gifts', () => {
  const items = [
    normalizeTwitchVodComment({ author: 'A', text: 'x', giftCount: 5 }),
    normalizeTwitchVodComment({ author: 'B', text: 'x', subMonths: 3 }),
    normalizeTwitchVodComment({ author: 'C', text: 'x', bits: 70 }),
  ];
  const s = summarizeTwitchVodCapture(items);
  expect(s.giftCount).toBe(7); // ギフトサブ 5 個 + サブスク 1 + ビッツ 1
  expect(s.totalBits).toBe(70);
});
});
