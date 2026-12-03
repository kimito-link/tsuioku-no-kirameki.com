import { describe, it, expect } from 'vitest';
import { vodHandleOfId } from './vodHandle.js';

describe('vodHandleOfId (extra)', () => {
  it('returns empty string for null / undefined / empty / falsy inputs', () => {
    expect(vodHandleOfId(null)).toBe('');
    expect(vodHandleOfId(undefined)).toBe('');
    expect(vodHandleOfId('')).toBe('');
    expect(vodHandleOfId(0)).toBe('');
    expect(vodHandleOfId(false)).toBe('');
    expect(vodHandleOfId(NaN)).toBe('');
  });

  it('returns empty string for whitespace-only strings', () => {
    expect(vodHandleOfId('   ')).toBe('');
    expect(vodHandleOfId('\t\n\r ')).toBe('');
    expect(vodHandleOfId('　')).toBe('');
    expect(vodHandleOfId(' 　 \t ')).toBe('');
  });

  it('trims leading and trailing whitespace before matching', () => {
    expect(vodHandleOfId('  tc:trim_user01  ')).toBe('trim_user01');
    expect(vodHandleOfId('\ttc:trim_user02\n')).toBe('trim_user02');
    expect(vodHandleOfId('  kk:@trim-slug  ')).toBe('trim-slug');
    expect(vodHandleOfId('\n kk:@trim-slug2 \r\n')).toBe('trim-slug2');
    expect(vodHandleOfId('　tc:fullwidth_trim　')).toBe('fullwidth_trim');
  });

  it('lowercases the handle but not the matching rules', () => {
    expect(vodHandleOfId('tc:MixedCase_User09')).toBe('mixedcase_user09');
    expect(vodHandleOfId('tc:ALLCAPS')).toBe('allcaps');
    expect(vodHandleOfId('kk:@Upper-Slug_X')).toBe('upper-slug_x');
    expect(vodHandleOfId('kk:@AbC123')).toBe('abc123');
    expect(vodHandleOfId('tc:ÄÖÜ')).toBe('äöü');
  });

  it('requires the prefix to be exactly lowercase tc: or kk:@', () => {
    expect(vodHandleOfId('TC:upper_prefix')).toBe('');
    expect(vodHandleOfId('Tc:mixed_prefix')).toBe('');
    expect(vodHandleOfId('tC:mixed_prefix2')).toBe('');
    expect(vodHandleOfId('KK:@upper_prefix')).toBe('');
    expect(vodHandleOfId('Kk:@mixed_prefix')).toBe('');
    expect(vodHandleOfId('kk:＠fullwidth_at')).toBe('');
  });

  it('returns empty string when the handle part is missing', () => {
    expect(vodHandleOfId('tc:')).toBe('');
    expect(vodHandleOfId('kk:')).toBe('');
    expect(vodHandleOfId('kk:@')).toBe('');
    expect(vodHandleOfId('tc: ')).toBe('');
    expect(vodHandleOfId('kk:@ ')).toBe('');
    expect(vodHandleOfId(' tc:')).toBe('');
    expect(vodHandleOfId('tc')).toBe('');
    expect(vodHandleOfId('kk')).toBe('');
    expect(vodHandleOfId('kk@no_colon')).toBe('');
    expect(vodHandleOfId('tcno_colon')).toBe('');
  });

  it('returns empty string for kk: ids without @ (name-only form)', () => {
    expect(vodHandleOfId('kk:plain_name')).toBe('');
    expect(vodHandleOfId('kk:some-name')).toBe('');
    expect(vodHandleOfId('kk:名前だけ')).toBe('');
  });

  it('returns empty string when whitespace appears inside the id', () => {
    expect(vodHandleOfId('tc:two words')).toBe('');
    expect(vodHandleOfId('tc:two\twords')).toBe('');
    expect(vodHandleOfId('tc:two\nwords')).toBe('');
    expect(vodHandleOfId('tc: leadingspace')).toBe('');
    expect(vodHandleOfId('kk:@two words')).toBe('');
    expect(vodHandleOfId('kk:@ slug-with-space')).toBe('');
    expect(vodHandleOfId('tc:sample　user')).toBe('');
    expect(vodHandleOfId('tc :spaced_prefix')).toBe('');
    expect(vodHandleOfId('kk: @spaced_at')).toBe('');
  });

  it('returns empty string for ids without a recognised prefix', () => {
    expect(vodHandleOfId('sample_user01')).toBe('');
    expect(vodHandleOfId('@test-slug')).toBe('');
    expect(vodHandleOfId('yt:sample_user01')).toBe('');
    expect(vodHandleOfId('tw:sample_user01')).toBe('');
    expect(vodHandleOfId('xtc:sample_user01')).toBe('');
    expect(vodHandleOfId(' tcx:sample_user01')).toBe('');
    expect(vodHandleOfId(':tc:sample_user01')).toBe('');
  });

  it('keeps punctuation and symbols that are non-whitespace', () => {
    expect(vodHandleOfId('tc:user.name_01-x')).toBe('user.name_01-x');
    expect(vodHandleOfId('kk:@slug.with.dots')).toBe('slug.with.dots');
    expect(vodHandleOfId('tc::double_colon')).toBe(':double_colon');
    expect(vodHandleOfId('kk:@@double_at')).toBe('@double_at');
    expect(vodHandleOfId('tc:a')).toBe('a');
    expect(vodHandleOfId('kk:@b')).toBe('b');
    expect(vodHandleOfId('tc:12345')).toBe('12345');
    expect(vodHandleOfId('kk:@0')).toBe('0');
  });

  it('handles full-width characters, Japanese and emoji in the handle', () => {
    expect(vodHandleOfId('tc:ＳＡＭＰＬＥ１２３')).toBe('ｓａｍｐｌｅ１２３');
    expect(vodHandleOfId('tc:テストユーザー')).toBe('テストユーザー');
    expect(vodHandleOfId('kk:@テスト-スラッグ')).toBe('テスト-スラッグ');
    expect(vodHandleOfId('tc:🎮PLAYER✨')).toBe('🎮player✨');
    expect(vodHandleOfId('kk:@Game🎮')).toBe('game🎮');
    expect(vodHandleOfId('tc:✨')).toBe('✨');
  });

  it('handles very long handles', () => {
    const longLower = 'a'.repeat(10000);
    expect(vodHandleOfId(`tc:${longLower}`)).toBe(longLower);
    expect(vodHandleOfId(`tc:${'A'.repeat(10000)}`)).toBe(longLower);
    expect(vodHandleOfId(`kk:@${'B'.repeat(5000)}`)).toBe('b'.repeat(5000));
    expect(vodHandleOfId(`tc:${'a'.repeat(10000)} trailing`)).toBe('');
  });

  it('returns empty string for numbers, booleans and plain objects', () => {
    expect(vodHandleOfId(123)).toBe('');
    expect(vodHandleOfId(12345)).toBe('');
    expect(vodHandleOfId(-1)).toBe('');
    expect(vodHandleOfId(1.5)).toBe('');
    expect(vodHandleOfId(true)).toBe('');
    expect(vodHandleOfId({})).toBe('');
    expect(vodHandleOfId([])).toBe('');
    expect(vodHandleOfId(['not-a-handle'])).toBe('');
  });
});
