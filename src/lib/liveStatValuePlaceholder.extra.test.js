import { describe, expect, it } from 'vitest';
import { isStatValuePlaceholderText } from './liveStatValuePlaceholder.js';

describe('isStatValuePlaceholderText (extra)', () => {
  it('null / undefined はプレースホルダー', () => {
    expect(isStatValuePlaceholderText(null)).toBe(true);
    expect(isStatValuePlaceholderText(undefined)).toBe(true);
    expect(isStatValuePlaceholderText()).toBe(true);
  });

  it('空白だけの文字列は trim されてプレースホルダー', () => {
    expect(isStatValuePlaceholderText('   ')).toBe(true);
    expect(isStatValuePlaceholderText('\t')).toBe(true);
    expect(isStatValuePlaceholderText('\n')).toBe(true);
    expect(isStatValuePlaceholderText(' \t\r\n ')).toBe(true);
    expect(isStatValuePlaceholderText('　')).toBe(true);
    expect(isStatValuePlaceholderText('　　　')).toBe(true);
  });

  it('数値型は String 化されてから判定される', () => {
    expect(isStatValuePlaceholderText(0)).toBe(false);
    expect(isStatValuePlaceholderText(-0)).toBe(false);
    expect(isStatValuePlaceholderText(193)).toBe(false);
    expect(isStatValuePlaceholderText(123456789)).toBe(false);
    expect(isStatValuePlaceholderText(123n)).toBe(false);
  });

  it('数値型でも数字とカンマだけにならないものはプレースホルダー', () => {
    expect(isStatValuePlaceholderText(-1)).toBe(true);
    expect(isStatValuePlaceholderText(1.5)).toBe(true);
    expect(isStatValuePlaceholderText(0.25)).toBe(true);
    expect(isStatValuePlaceholderText(NaN)).toBe(true);
    expect(isStatValuePlaceholderText(Infinity)).toBe(true);
    expect(isStatValuePlaceholderText(-Infinity)).toBe(true);
    // String(1e3) === '1000' なので数値扱い（現行の妥当な挙動）
    expect(isStatValuePlaceholderText(1e3)).toBe(false);
  });

  it('真偽値・オブジェクト・配列は String 化されてから判定される', () => {
    expect(isStatValuePlaceholderText(true)).toBe(true);
    expect(isStatValuePlaceholderText(false)).toBe(true);
    expect(isStatValuePlaceholderText({})).toBe(true);
    expect(isStatValuePlaceholderText([])).toBe(true);
    expect(isStatValuePlaceholderText([123])).toBe(false);
    expect(isStatValuePlaceholderText(['~250'])).toBe(false);
  });

  it('0 や先行ゼロだけの文字列も数値扱い', () => {
    expect(isStatValuePlaceholderText('0')).toBe(false);
    expect(isStatValuePlaceholderText('00')).toBe(false);
    expect(isStatValuePlaceholderText('007')).toBe(false);
    expect(isStatValuePlaceholderText('0,000')).toBe(false);
    expect(isStatValuePlaceholderText('~0')).toBe(false);
  });

  it('カンマだけ・カンマ位置が不規則でも正規表現上は数値扱い', () => {
    expect(isStatValuePlaceholderText(',')).toBe(false);
    expect(isStatValuePlaceholderText(',,,')).toBe(false);
    expect(isStatValuePlaceholderText('，')).toBe(false);
    expect(isStatValuePlaceholderText(',，')).toBe(false);
    expect(isStatValuePlaceholderText('1,')).toBe(false);
    expect(isStatValuePlaceholderText(',1')).toBe(false);
    expect(isStatValuePlaceholderText('1,,2')).toBe(false);
    expect(isStatValuePlaceholderText('1，，2')).toBe(false);
    expect(isStatValuePlaceholderText('~,')).toBe(false);
    expect(isStatValuePlaceholderText('~,123')).toBe(false);
  });

  it('半角カンマと全角カンマの混在は数値扱い', () => {
    expect(isStatValuePlaceholderText('1，234,567')).toBe(false);
    expect(isStatValuePlaceholderText('~1，234')).toBe(false);
    expect(isStatValuePlaceholderText('12，34,56')).toBe(false);
  });

  it('前後の空白は trim されてから判定される', () => {
    expect(isStatValuePlaceholderText(' 193 ')).toBe(false);
    expect(isStatValuePlaceholderText('\t1,234\n')).toBe(false);
    expect(isStatValuePlaceholderText(' ~250 ')).toBe(false);
    expect(isStatValuePlaceholderText(' 123')).toBe(false);
    expect(isStatValuePlaceholderText('  （取得不可）  ')).toBe(true);
  });

  it('~ は先頭に1つだけのときのみ数値扱いになる', () => {
    expect(isStatValuePlaceholderText('~')).toBe(true);
    expect(isStatValuePlaceholderText('~~1')).toBe(true);
    expect(isStatValuePlaceholderText('~~250')).toBe(true);
    expect(isStatValuePlaceholderText('1~')).toBe(true);
    expect(isStatValuePlaceholderText('~ 250')).toBe(true);
    expect(isStatValuePlaceholderText('~250~')).toBe(true);
  });

  it('符号・小数点・アンダースコア・指数表記はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('-123')).toBe(true);
    expect(isStatValuePlaceholderText('-0')).toBe(true);
    expect(isStatValuePlaceholderText('+123')).toBe(true);
    expect(isStatValuePlaceholderText('1.234')).toBe(true);
    expect(isStatValuePlaceholderText('1_234')).toBe(true);
    expect(isStatValuePlaceholderText('1-234')).toBe(true);
    expect(isStatValuePlaceholderText('1e3')).toBe(true);
    expect(isStatValuePlaceholderText('0x10')).toBe(true);
    expect(isStatValuePlaceholderText('%123')).toBe(true);
    expect(isStatValuePlaceholderText('1,234円')).toBe(true);
  });

  it('数字の途中の空白はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('1 234')).toBe(true);
    expect(isStatValuePlaceholderText('1, 234')).toBe(true);
    expect(isStatValuePlaceholderText('1 ,234')).toBe(true);
    expect(isStatValuePlaceholderText('​123')).toBe(true);
    expect(isStatValuePlaceholderText('123​')).toBe(true);
  });

  it('文字が混ざった文字列はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('12a')).toBe(true);
    expect(isStatValuePlaceholderText('a12')).toBe(true);
    expect(isStatValuePlaceholderText('NaN')).toBe(true);
    expect(isStatValuePlaceholderText('Infinity')).toBe(true);
    expect(isStatValuePlaceholderText('-Infinity')).toBe(true);
    expect(isStatValuePlaceholderText('計測中…')).toBe(true);
    expect(isStatValuePlaceholderText('…')).toBe(true);
  });

  it('全角数字・アラビア数字・漢数字は \\d にマッチせずプレースホルダー', () => {
    expect(isStatValuePlaceholderText('１２３')).toBe(true);
    expect(isStatValuePlaceholderText('１,２３４')).toBe(true);
    expect(isStatValuePlaceholderText('１，２３４')).toBe(true);
    expect(isStatValuePlaceholderText('12３')).toBe(true);
    expect(isStatValuePlaceholderText('١٢٣')).toBe(true);
    expect(isStatValuePlaceholderText('一二三')).toBe(true);
    expect(isStatValuePlaceholderText('~２５０')).toBe(true);
  });

  it('全角チルダは ~ として扱われずプレースホルダー', () => {
    expect(isStatValuePlaceholderText('〜250')).toBe(true);
    expect(isStatValuePlaceholderText('～250')).toBe(true);
    expect(isStatValuePlaceholderText('〜')).toBe(true);
  });

  it('絵文字を含む文字列はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('🔥')).toBe(true);
    expect(isStatValuePlaceholderText('123🔥')).toBe(true);
    expect(isStatValuePlaceholderText('🔥123')).toBe(true);
    expect(isStatValuePlaceholderText('~🔥')).toBe(true);
    expect(isStatValuePlaceholderText('😀😀😀')).toBe(true);
  });

  it('巨大な値でも数字とカンマだけなら数値扱い、それ以外はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('9'.repeat(1000))).toBe(false);
    expect(isStatValuePlaceholderText('~' + '9'.repeat(1000))).toBe(false);
    expect(isStatValuePlaceholderText('1,'.repeat(500))).toBe(false);
    expect(isStatValuePlaceholderText('あ'.repeat(1000))).toBe(true);
    expect(isStatValuePlaceholderText('9'.repeat(999) + 'a')).toBe(true);
  });
});
