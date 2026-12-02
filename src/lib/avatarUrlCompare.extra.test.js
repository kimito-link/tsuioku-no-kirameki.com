import { describe, expect, it } from 'vitest';
import { avatarCompareKey } from './avatarUrlCompare.js';

describe('avatarCompareKey: 全角・絵文字・壊れたURL', () => {
  it.each([undefined, null, '', '　'])('空の入力を比較キーにしない (%#)', input => {
    expect(avatarCompareKey(input)).toBe('');
  });
  it('全角・絵文字のパスをURLの表記へ正規化し、queryとhashを除く', () => {
    expect(avatarCompareKey('https://EXAMPLE.invalid:443/画像/😀.png?v=１#仮')).toBe('https://example.invalid/%E7%94%BB%E5%83%8F/%F0%9F%98%80.png');
  });
  it.each([
    ['  https://[broken/?x=1#memo  ', 'https://[broken/?x=1#memo'],
    ['  全角😀?query#hash  ', '全角😀?query#hash'],
  ])('URLとして読めない文字列はtrimした原文を保持する (%#)', (input, expected) => {
    expect(avatarCompareKey(input)).toBe(expected);
    expect(avatarCompareKey(input)).toBe(expected);
  });
  it('長いパスも欠落させずqueryとhashだけを除く', () => {
    const path = 'x'.repeat(10_000);
    expect(avatarCompareKey('https://example.invalid/' + path + '?q=1#memo')).toBe('https://example.invalid/' + path);
  });
});
