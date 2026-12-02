import { describe, it, expect } from 'vitest';
import { extractBundleBuildId } from './bundleBuildId.js';

describe('extractBundleBuildId (extra)', () => {
  it('空白のみ / 改行・タブのみは 不明', () => {
    expect(extractBundleBuildId('   ')).toBe('不明');
    expect(extractBundleBuildId('\n\t')).toBe('不明');
    expect(extractBundleBuildId(' \r\n ')).toBe('不明');
  });

  it('非文字列は型を問わず 不明（文字列化もしない）', () => {
    expect(extractBundleBuildId(true)).toBe('不明');
    expect(extractBundleBuildId(false)).toBe('不明');
    expect(extractBundleBuildId(0)).toBe('不明');
    expect(extractBundleBuildId(NaN)).toBe('不明');
    expect(extractBundleBuildId(1234567890n)).toBe('不明');
    expect(extractBundleBuildId({})).toBe('不明');
    expect(extractBundleBuildId([])).toBe('不明');
    expect(extractBundleBuildId(['0706-014824'])).toBe('不明');
    expect(extractBundleBuildId(() => '0706-014824')).toBe('不明');
    expect(extractBundleBuildId(Symbol('0706-014824'))).toBe('不明');
    expect(extractBundleBuildId(new String('0706-014824'))).toBe('不明');
  });

  it('桁数が前後どちらかでも合わなければ 不明', () => {
    expect(extractBundleBuildId('123-123456')).toBe('不明');
    expect(extractBundleBuildId('12345-123456')).toBe('不明');
    expect(extractBundleBuildId('1234-12345')).toBe('不明');
    expect(extractBundleBuildId('1234-1234567')).toBe('不明');
    expect(extractBundleBuildId('0706-01482')).toBe('不明');
    expect(extractBundleBuildId('0706-0148249')).toBe('不明');
  });

  it('区切りが半角ハイフン1つでなければ 不明', () => {
    expect(extractBundleBuildId('0706_014824')).toBe('不明');
    expect(extractBundleBuildId('1234_123456')).toBe('不明');
    expect(extractBundleBuildId('1234 - 123456')).toBe('不明');
    expect(extractBundleBuildId('0706--014824')).toBe('不明');
    expect(extractBundleBuildId('0706 -014824')).toBe('不明');
    expect(extractBundleBuildId('0706- 014824')).toBe('不明');
    expect(extractBundleBuildId('0706−014824')).toBe('不明');
    expect(extractBundleBuildId('0706ー014824')).toBe('不明');
    expect(extractBundleBuildId('12 34-123456')).toBe('不明');
  });

  it('全角数字は \\d に一致しないので 不明', () => {
    expect(extractBundleBuildId('０７０６-０１４８２４')).toBe('不明');
    expect(extractBundleBuildId('０７０６-014824')).toBe('不明');
    expect(extractBundleBuildId('0706-０１４８２４')).toBe('不明');
    expect(extractBundleBuildId('１２３４-５６７８９０')).toBe('不明');
  });

  it('単語境界: 英字・アンダースコアが隣接すると一致しない', () => {
    // \b は \w([A-Za-z0-9_]) と非 \w の境界。英字/_ は \w なので境界にならない
    expect(extractBundleBuildId('a0706-014824')).toBe('不明');
    expect(extractBundleBuildId('x0706-014824')).toBe('不明');
    expect(extractBundleBuildId('v0706-014824')).toBe('不明');
    expect(extractBundleBuildId('_0706-014824')).toBe('不明');
    expect(extractBundleBuildId('0706-014824a')).toBe('不明');
    expect(extractBundleBuildId('0706-014824v')).toBe('不明');
    expect(extractBundleBuildId('0706-014824_')).toBe('不明');
  });

  it('単語境界: 記号・空白・日本語・絵文字が隣接すれば抽出できる', () => {
    expect(extractBundleBuildId(' 0706-014824 ')).toBe('0706-014824');
    expect(extractBundleBuildId('(0706-014824)')).toBe('0706-014824');
    expect(extractBundleBuildId('0706-014824.')).toBe('0706-014824');
    expect(extractBundleIdSafe('あ0706-014824あ')).toBe('0706-014824');
    expect(extractBundleBuildId('🔥0706-014824🔥')).toBe('0706-014824');
  });

  it('絵文字・日本語だけの文字列は 不明', () => {
    expect(extractBundleBuildId('💩')).toBe('不明');
    expect(extractBundleBuildId('絵文字だけ🔥😂')).toBe('不明');
    expect(extractBundleBuildId('作り物の文章です')).toBe('不明');
  });

  it('形式さえ合えば暦として不正な値でもそのまま返す（検証はしない）', () => {
    expect(extractBundleBuildId('0000-000000')).toBe('0000-000000');
    expect(extractBundleBuildId('9999-999999')).toBe('9999-999999');
    expect(extractBundleBuildId('1300-246060')).toBe('1300-246060');
    expect(extractBundleBuildId('1234-123456')).toBe('1234-123456');
  });

  it('最初の候補が境界で弾かれても、後ろの正しい候補を拾う', () => {
    expect(extractBundleBuildId('12345-123456 0706-014824')).toBe('0706-014824');
    expect(extractBundleBuildId('0706-014824\n0202-111111')).toBe('0706-014824');
  });

  it('連結した数字列は境界がなく 不明', () => {
    expect(extractBundleBuildId('0706-0148240706-014824')).toBe('不明');
  });

  it('巨大な文字列でも末尾の候補を拾い、候補がなければ 不明', () => {
    const big = 'x'.repeat(10000) + ' 1225-235959 suffix';
    expect(extractBundleBuildId(big)).toBe('1225-235959');
    expect(extractBundleBuildId('9'.repeat(10000))).toBe('不明');
    expect(extractBundleBuildId('1111-111111 ' + '2222-222222 '.repeat(1000))).toBe('1111-111111');
  });
});

// 上の日本語隣接ケースを通常の呼び出しにそろえるための薄いラッパー
function extractBundleIdSafe(text) {
  return extractBundleBuildId(text);
}
