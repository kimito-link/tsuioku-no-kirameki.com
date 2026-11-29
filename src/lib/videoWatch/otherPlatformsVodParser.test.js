// otherPlatformsVodParser.test.js
import { describe, expect, it } from 'vitest';
import {
  OTHER_VOD_SERVICES,
  normalizeOtherPlatformService,
  parseOtherPlatformSupport,
  parseOtherPlatformLikeCount,
  normalizeOtherPlatformComment,
  summarizeOtherPlatformCapture,
} from './otherPlatformsVodParser.js';

const test = it;
const assert = {
  equal: (a, b, msg) => (msg ? expect(a, msg).toBe(b) : expect(a).toBe(b)),
  deepEqual: (a, b, msg) => (msg ? expect(a, msg).toEqual(b) : expect(a).toEqual(b)),
  ok: (a, msg) => (msg ? expect(a, msg).toBeTruthy() : expect(a).toBeTruthy()),
  strictEqual: (a, b, msg) => (msg ? expect(a, msg).toBe(b) : expect(a).toBe(b)),
};

describe('otherPlatformsVodParser (Muse 純関数)', () => {


// --- OTHER_VOD_SERVICES / normalizeOtherPlatformService ---
test('services constant is frozen with 5 entries', () => {
  assert.deepEqual([...OTHER_VOD_SERVICES], ['showroom', 'mixch', 'tiktok', 'abema', 'whowatch']);
  assert.equal(Object.isFrozen(OTHER_VOD_SERVICES), true);
});
test('service: exact names', () => {
  assert.equal(normalizeOtherPlatformService('showroom'), 'showroom');
  assert.equal(normalizeOtherPlatformService('tiktok'), 'tiktok');
  assert.equal(normalizeOtherPlatformService('abema'), 'abema');
  assert.equal(normalizeOtherPlatformService('whowatch'), 'whowatch');
});
test('service: case and whitespace are absorbed', () => {
  assert.equal(normalizeOtherPlatformService('  SHOWROOM '), 'showroom');
  assert.equal(normalizeOtherPlatformService('TikTok'), 'tiktok');
});
test('service: aliases', () => {
  assert.equal(normalizeOtherPlatformService('mixchannel'), 'mixch');
  assert.equal(normalizeOtherPlatformService('MixChannel'), 'mixch');
  assert.equal(normalizeOtherPlatformService('fuwacchi'), 'whowatch');
  assert.equal(normalizeOtherPlatformService('ふわっち'), 'whowatch');
  assert.equal(normalizeOtherPlatformService('abematv'), 'abema');
  assert.equal(normalizeOtherPlatformService('ABEMATV'), 'abema');
});
test('service: unknown for unmatched / non-string / empty', () => {
  assert.equal(normalizeOtherPlatformService('youtube'), 'unknown');
  assert.equal(normalizeOtherPlatformService(''), 'unknown');
  assert.equal(normalizeOtherPlatformService(null), 'unknown');
  assert.equal(normalizeOtherPlatformService(123), 'unknown');
  assert.equal(normalizeOtherPlatformService(undefined), 'unknown');
});

// --- parseOtherPlatformSupport ---
test('support: abema always has no gift', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('abema', { giftName: '花火', giftCount: 3, coinAmount: 100, isGift: true }),
    { hasGift: false, giftLabel: null, count: null, coins: null },
  );
  assert.deepEqual(
    parseOtherPlatformSupport('abematv', { giftName: '花火' }),
    { hasGift: false, giftLabel: null, count: null, coins: null },
  );
});
test('support: giftName alone triggers gift with its label and count 1', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('showroom', { giftName: ' 星 ' }),
    { hasGift: true, giftLabel: '星', count: 1, coins: null },
  );
});
test('support: giftCount positive integer is used as count', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('tiktok', { giftCount: 5 }),
    { hasGift: true, giftLabel: 'ギフト', count: 5, coins: null },
  );
});
test('support: non-integer giftCount falls back to count 1 but still hasGift', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('tiktok', { giftCount: 2.5 }),
    { hasGift: true, giftLabel: 'ギフト', count: 1, coins: null },
  );
});
test('support: coinAmount preferred over itemPrice for coins', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('mixch', { coinAmount: 300, itemPrice: 100 }),
    { hasGift: true, giftLabel: 'ギフト', count: 1, coins: 300 },
  );
});
test('support: itemPrice used when coinAmount is not positive', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('whowatch', { coinAmount: 0, itemPrice: 150 }),
    { hasGift: true, giftLabel: 'ギフト', count: 1, coins: 150 },
  );
});
test('support: isGift true alone triggers gift', () => {
  assert.deepEqual(
    parseOtherPlatformSupport('showroom', { isGift: true }),
    { hasGift: true, giftLabel: 'ギフト', count: 1, coins: null },
  );
});
test('support: no signals means no gift', () => {
  const none = { hasGift: false, giftLabel: null, count: null, coins: null };
  assert.deepEqual(parseOtherPlatformSupport('tiktok', {}), none);
  assert.deepEqual(parseOtherPlatformSupport('tiktok', { giftName: '  ', giftCount: 0, coinAmount: 0, itemPrice: 0, isGift: false }), none);
  assert.deepEqual(parseOtherPlatformSupport('tiktok', null), none);
  assert.deepEqual(parseOtherPlatformSupport('tiktok', undefined), none);
});

// --- parseOtherPlatformLikeCount ---
test('like: numbers', () => {
  assert.equal(parseOtherPlatformLikeCount(42), 42);
  assert.equal(parseOtherPlatformLikeCount(0), 0);
  assert.equal(parseOtherPlatformLikeCount(7.9), 7);
});
test('like: invalid numbers become 0', () => {
  assert.equal(parseOtherPlatformLikeCount(-3), 0);
  assert.equal(parseOtherPlatformLikeCount(NaN), 0);
  assert.equal(parseOtherPlatformLikeCount(Infinity), 0);
  assert.equal(parseOtherPlatformLikeCount(null), 0);
  assert.equal(parseOtherPlatformLikeCount(undefined), 0);
});
test('like: plain and comma strings', () => {
  assert.equal(parseOtherPlatformLikeCount('123'), 123);
  assert.equal(parseOtherPlatformLikeCount('1,234'), 1234);
  assert.equal(parseOtherPlatformLikeCount(' 56 '), 56);
});
test('like: 万 suffix', () => {
  assert.equal(parseOtherPlatformLikeCount('1.2万'), 12000);
  assert.equal(parseOtherPlatformLikeCount('10万'), 100000);
  assert.equal(parseOtherPlatformLikeCount('１.５万'), 15000);
});
test('like: K / M suffixes', () => {
  assert.equal(parseOtherPlatformLikeCount('3.5K'), 3500);
  assert.equal(parseOtherPlatformLikeCount('2k'), 2000);
  assert.equal(parseOtherPlatformLikeCount('1.5M'), 1500000);
});
test('like: invalid strings become 0', () => {
  assert.equal(parseOtherPlatformLikeCount(''), 0);
  assert.equal(parseOtherPlatformLikeCount('abc'), 0);
  assert.equal(parseOtherPlatformLikeCount('-10'), 0);
  assert.equal(parseOtherPlatformLikeCount('1.2.3'), 0);
});

// --- normalizeOtherPlatformComment ---
test('normalize: basic showroom comment', () => {
  assert.deepEqual(
    normalizeOtherPlatformComment({ service: 'SHOWROOM', id: 'c1', offsetSec: 65, author: ' Alice ', authorId: 'U1', text: ' hello ', likeCount: 10 }),
    { service: 'showroom', id: 'c1', offsetSec: 65, author: 'Alice', authorKey: 'showroom:u1', text: 'hello', bodyText: 'hello', replyToAuthor: null, likeCount: 10, hasGift: false, giftLabel: null, giftCount: null, giftCoins: null },
  );
});
test('normalize: alias service and name-based authorKey', () => {
  const c = normalizeOtherPlatformComment({ service: 'mixchannel', author: 'Bob', text: 'hi' });
  assert.equal(c.service, 'mixch');
  assert.equal(c.authorKey, 'mixchname:bob');
});
test('normalize: no author info gives null authorKey', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: 'hi' });
  assert.equal(c.author, null);
  assert.equal(c.authorKey, null);
});
test('normalize: explicit replyToAuthor strips leading @ and keeps full body', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: '@someone hello', replyToAuthor: '@Target' });
  assert.equal(c.replyToAuthor, 'Target');
  assert.equal(c.bodyText, '@someone hello');
});
test('normalize: leading @id is split as reply', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: '@user_1-2.x thanks!' });
  assert.equal(c.replyToAuthor, 'user_1-2.x');
  assert.equal(c.bodyText, 'thanks!');
  assert.equal(c.text, '@user_1-2.x thanks!');
});
test('normalize: email-like text is not split as reply', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: 'foo@example.com hello' });
  assert.equal(c.replyToAuthor, null);
  assert.equal(c.bodyText, 'foo@example.com hello');
});
test('normalize: too-short @id is not split', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: '@a hi' });
  assert.equal(c.replyToAuthor, null);
  assert.equal(c.bodyText, '@a hi');
});
test('normalize: @id without trailing space is not split', () => {
  const c = normalizeOtherPlatformComment({ service: 'tiktok', text: '@user1' });
  assert.equal(c.replyToAuthor, null);
});
test('normalize: likeCount string notations are parsed', () => {
  assert.equal(normalizeOtherPlatformComment({ service: 'tiktok', text: 'x', likeCount: '1.2万' }).likeCount, 12000);
  assert.equal(normalizeOtherPlatformComment({ service: 'tiktok', text: 'x', likeCount: 'bad' }).likeCount, 0);
});
test('normalize: gift fields are mapped (giftCount / giftCoins)', () => {
  const c = normalizeOtherPlatformComment({ service: 'ふわっち', text: 'nice', giftName: '花火', giftCount: 3, coinAmount: 500 });
  assert.equal(c.service, 'whowatch');
  assert.equal(c.hasGift, true);
  assert.equal(c.giftLabel, '花火');
  assert.equal(c.giftCount, 3);
  assert.equal(c.giftCoins, 500);
});
test('normalize: abema comment never has a gift', () => {
  const c = normalizeOtherPlatformComment({ service: 'abema', text: 'nice', giftName: '花火', giftCount: 3, coinAmount: 500 });
  assert.equal(c.hasGift, false);
  assert.equal(c.giftLabel, null);
  assert.equal(c.giftCount, null);
  assert.equal(c.giftCoins, null);
});
test('normalize: fallback id is stable and built from service/offset/author/text', () => {
  const raw = { service: 'tiktok', offsetSec: 12, authorId: 'Ab', text: 'abcdefghijklmnopqrstuvwxyz0123456789' };
  const a = normalizeOtherPlatformComment(raw);
  const b = normalizeOtherPlatformComment(raw);
  assert.equal(a.id, b.id);
  assert.equal(a.id, 'tiktok-fallback:12:tiktok:ab:abcdefghijklmnopqrstuvwx');
});
test('normalize: fallback id uses unknown for missing parts', () => {
  const c = normalizeOtherPlatformComment({});
  assert.equal(c.service, 'unknown');
  assert.equal(c.id, 'unknown-fallback:unknown:unknown:unknown');
  assert.equal(c.offsetSec, null);
});
test('normalize: offsetSec is floored, invalid becomes null', () => {
  assert.equal(normalizeOtherPlatformComment({ service: 'abema', offsetSec: 9.8, text: 'x' }).offsetSec, 9);
  assert.equal(normalizeOtherPlatformComment({ service: 'abema', offsetSec: -1, text: 'x' }).offsetSec, null);
});
test('normalize: numeric id is stringified', () => {
  assert.equal(normalizeOtherPlatformComment({ service: 'abema', id: 777, text: 'x' }).id, '777');
});
test('normalize: never throws on null / non-object input', () => {
  for (const bad of [null, undefined, 42, 'str']) {
    const c = normalizeOtherPlatformComment(bad);
    assert.equal(c.service, 'unknown');
    assert.equal(c.text, '');
  }
});

// --- summarizeOtherPlatformCapture ---
test('summarize: aggregates across services', () => {
  const items = [
    normalizeOtherPlatformComment({ service: 'tiktok', authorId: 'a', text: '@bob hi', likeCount: 10, giftName: 'Rose', giftCount: 2 }),
    normalizeOtherPlatformComment({ service: 'tiktok', authorId: 'a', text: 'again', likeCount: 0 }),
    normalizeOtherPlatformComment({ service: 'showroom', authorId: 'b', text: 'yo', likeCount: '3.5K' }),
    normalizeOtherPlatformComment({ service: 'abema', authorId: 'c', text: 'hey' }),
  ];
  assert.deepEqual(summarizeOtherPlatformCapture(items), {
    totalComments: 4, uniqueAuthors: 3, replyCount: 1,
    likeTotal: 3510, likedCommentCount: 2, giftCount: 2,
    byService: { tiktok: 2, showroom: 1, abema: 1 },
  });
});
test('summarize: gift without explicit count counts as 1', () => {
  const items = [normalizeOtherPlatformComment({ service: 'mixch', text: 'x', isGift: true })];
  assert.equal(summarizeOtherPlatformCapture(items).giftCount, 1);
});
test('summarize: empty / invalid input', () => {
  const empty = { totalComments: 0, uniqueAuthors: 0, replyCount: 0, likeTotal: 0, likedCommentCount: 0, giftCount: 0, byService: {} };
  assert.deepEqual(summarizeOtherPlatformCapture([]), empty);
  assert.deepEqual(summarizeOtherPlatformCapture(null), empty);
  assert.deepEqual(summarizeOtherPlatformCapture('nope'), empty);
});
test('summarize: non-object items are skipped', () => {
  const s = summarizeOtherPlatformCapture([null, 42, normalizeOtherPlatformComment({ service: 'abema', text: 'x' })]);
  assert.equal(s.totalComments, 1);
  assert.deepEqual(s.byService, { abema: 1 });
});
});
