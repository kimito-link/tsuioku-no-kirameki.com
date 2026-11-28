// Muse の node:test を、このリポジトリのテスト(vitest・CI で動く)に移したもの + 直した点(Xbox360・二重の切り詰め)
import { describe, it, expect } from 'vitest';
import { shortName, parseGift, commentMetaLine as f, commentMetaOf, commentMetaLineOf } from './commentMetaLine.js';

describe('shortName', () => {
  it('Muse の例', () => {
    expect(shortName(null)).toBe('');
    expect(shortName('  ')).toBe('');
    expect(shortName('@@abc')).toBe('@abc');
    expect(shortName(' a   b ')).toBe('a b');
    expect(shortName('あいうえおかきくけこさしす')).toBe('あいうえおかきくけこさし…');
    expect(shortName('👨‍👩‍👧‍👦'.repeat(3), 2)).toBe('👨‍👩‍👧‍👦👨‍👩‍👧‍👦…');
    expect(shortName('abc', 0)).toBe('abc');
    expect(shortName('@')).toBe('');
    expect(shortName('@ name')).toBe('name');
  });
});

describe('parseGift', () => {
  it('Muse の例(英字の x は前に空白があるときだけ)', () => {
    expect(parseGift('バラ ×3')).toEqual({ name: 'バラ', count: 3 });
    expect(parseGift('バラ x3')).toEqual({ name: 'バラ', count: 3 });
    expect(parseGift('バラ X 3')).toEqual({ name: 'バラ', count: 3 });
    expect(parseGift('バラ✕ 10')).toEqual({ name: 'バラ', count: 10 });
    expect(parseGift('  ハート×1 ')).toEqual({ name: 'ハート', count: 1 });
    expect(parseGift('バラ×１２')).toEqual({ name: 'バラ', count: 12 });
    expect(parseGift('バラ×0')).toEqual({ name: 'バラ', count: 1 });
    expect(parseGift('バラ×999999')).toEqual({ name: 'バラ', count: 99999 });
    expect(parseGift('バラ')).toEqual({ name: 'バラ', count: 1 });
    expect(parseGift(5)).toEqual({ name: '', count: 0 });
    expect(parseGift('  ')).toEqual({ name: '', count: 0 });
    expect(parseGift('×3')).toEqual({ name: '×3', count: 1 });
  });
  it('Xbox360・Box3・バラx3 は個数にしない(Muse の既知の不具合を直した)', () => {
    expect(parseGift('Xbox360')).toEqual({ name: 'Xbox360', count: 1 });
    expect(parseGift('Box3')).toEqual({ name: 'Box3', count: 1 });
    expect(parseGift('バラx3')).toEqual({ name: 'バラx3', count: 1 });
  });
});

describe('commentMetaLine', () => {
  it('空・おかしな値は ""', () => {
    for (const x of [undefined, {}, null, 42, 'hi', []]) expect(f(/** @type {any} */ (x))).toBe('');
    expect(f(/** @type {any} */ ({ replyToName: 123, likeCount: '10', giftName: null, giftHasMessage: true }))).toBe('');
  });
  it('返信先(切り詰めは 1 回だけ・@ を取る)', () => {
    expect(f({ replyToName: '  Alice ' })).toBe('↩ Alice');
    expect(f({ replyToName: '123456789012' })).toBe('↩ 123456789012');
    expect(f({ replyToName: '1234567890123' })).toBe('↩ 123456789012…');
    expect(f({ replyToName: '@ゆっくり太郎' })).toBe('↩ ゆっくり太郎');
    expect(f({ replyToName: shortName('あいうえおかきくけこさしすせ') })).toBe('↩ あいうえおかきくけこさし…');
  });
  it('👍', () => {
    /** @type {Record<string, string>} */
    const m = { 1: '👍1', 9999: '👍9999', 10000: '👍1万', 12345: '👍1.2万', 19999: '👍1.9万', 100000: '👍10万', 123456789: '👍12345.6万' };
    for (const [k, v] of Object.entries(m)) expect(f({ likeCount: Number(k) })).toBe(v);
    for (const b of [0, -1, NaN, null, '100', 1.5, Infinity, true]) expect(f(/** @type {any} */ ({ likeCount: b }))).toBe('');
  });
  it('🎁 は本文のあるコメントに付いたときだけ', () => {
    expect(f({ giftName: 'Rose', giftHasMessage: true })).toBe('🎁 Rose');
    expect(f({ giftName: 'Rose', giftCount: 2, giftHasMessage: true })).toBe('🎁 Rose ×2');
    expect(f({ giftName: 'Rose', giftCount: 1, giftHasMessage: true })).toBe('🎁 Rose');
    expect(f({ giftName: ' ', giftCount: 3, giftHasMessage: true })).toBe('');
    expect(f({ giftName: 'Rose', giftCount: 3 })).toBe('');
  });
  it('つなぎ', () => {
    expect(f({ replyToName: '@ゆっくり太郎', likeCount: 12345, giftName: 'バラ', giftCount: 3, giftHasMessage: true })).toBe('↩ ゆっくり太郎 ・ 👍1.2万 ・ 🎁 バラ ×3');
    expect(f({ likeCount: 7, giftName: 'Cake', giftHasMessage: true })).toBe('👍7 ・ 🎁 Cake');
  });
});

describe('commentMetaOf(各サービスの行 → 同じ形)', () => {
  it('YouTube の動画のコメント: 返信先と 👍(数 / 「1.2万」の表示)', () => {
    expect(commentMetaLineOf({ text: 'わかる', replyTo: '@taro', likeCount: 5 })).toBe('↩ taro ・ 👍5');
    expect(commentMetaLineOf({ text: 'わかる', likes: '1.2万' })).toBe('👍1.2万');
    expect(commentMetaLineOf({ text: 'わかる', likes: '' })).toBe('');
  });
  it('YouTube のスーパーチャット: 一言があれば 🎁、無ければ出さない', () => {
    expect(commentMetaLineOf({ text: 'がんばれ', ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY' })).toBe('🎁 スーパーチャット ￥500');
    expect(commentMetaLineOf({ text: '', ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY' })).toBe('');
    expect(commentMetaLineOf({ text: 'がんばれ', ytKind: 'text' })).toBe('');
    expect(commentMetaLineOf({ text: 'がんばれ', ytKind: 'sticker', ytAmount: 200, ytCurrency: 'JPY' })).toBe('');
  });
  it('Twitch の Bits: Cheer の印だけなら一言なし', () => {
    const base = { ytKind: 'superchat', ytPlatform: 'twitch', ytAmount: 100, ytCurrency: 'BITS' };
    expect(commentMetaLineOf({ ...base, text: 'Cheer100 nice' })).toBe('🎁 100 Bits');
    expect(commentMetaLineOf({ ...base, text: 'Cheer100' })).toBe('');
  });
  it('名前つきギフト(ツイキャス・ふわっち): 一言つきだけ。ギフトだけの行・SHOWROOM/TikTok/ミクチャの自動の本文は出さない', () => {
    expect(commentMetaLineOf({ text: 'おめでとう', ytKind: 'superchat', ytPlatform: 'twitcasting', ytGiftName: 'お茶×10', ytAmount: 10, ytCurrency: 'TCSCORE' })).toBe('🎁 お茶 ×10');
    expect(commentMetaLineOf({ text: 'お茶×10', ytKind: 'superchat', ytPlatform: 'twitcasting', ytGiftName: 'お茶×10' })).toBe('');
    expect(commentMetaLineOf({ text: 'バラ ×3', ytKind: 'superchat', ytPlatform: 'showroom', ytGiftName: 'バラ', ytGiftCount: 3 })).toBe('');
    expect(commentMetaLineOf({ text: 'ギフト ×5', ytKind: 'superchat', ytPlatform: 'mixch', ytGiftName: 'ギフト', ytGiftCount: 5 })).toBe('');
    expect(commentMetaLineOf({ text: 'ありがとう', ytKind: 'superchat', ytPlatform: 'whowatch', ytGiftName: 'ハート', ytGiftCount: 2 })).toBe('🎁 ハート ×2');
  });
  it('ニコ生の行(ytKind なし)・おかしな値は空', () => {
    expect(commentMetaOf({ text: 'こんにちは', userId: '123' })).toEqual({ replyToName: '', likeCount: 0, giftName: '', giftCount: 0, giftHasMessage: false });
    expect(commentMetaLineOf(null)).toBe('');
    expect(commentMetaLineOf({ likeCount: true, replyTo: 5 })).toBe('');
  });
});
