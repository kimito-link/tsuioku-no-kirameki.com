import { describe, expect, it } from 'vitest';
import { tierForCommentDelta } from './commentDeltaTier.js';

describe('commentDeltaTier.extra(境界値・異常入力)', () => {
  it('0 / 負数 / -0 は small', () => {
    expect(tierForCommentDelta(0)).toBe('small');
    expect(tierForCommentDelta(-0)).toBe('small');
    expect(tierForCommentDelta(-1)).toBe('small');
    expect(tierForCommentDelta(-100)).toBe('small');
  });

  it('既存テストにない整数の中間値', () => {
    expect(tierForCommentDelta(3)).toBe('medium');
    expect(tierForCommentDelta(6)).toBe('large');
    expect(tierForCommentDelta(7)).toBe('large');
    expect(tierForCommentDelta(8)).toBe('large');
    expect(tierForCommentDelta(11)).toBe('mega');
    expect(tierForCommentDelta(100)).toBe('mega');
  });

  it('小数: 境界の直下は上がらず、境界以上で上がる', () => {
    expect(tierForCommentDelta(0.5)).toBe('small');
    expect(tierForCommentDelta(1.999)).toBe('small');
    expect(tierForCommentDelta(2.5)).toBe('medium');
    expect(tierForCommentDelta(4.999)).toBe('medium');
    expect(tierForCommentDelta(5.5)).toBe('large');
    expect(tierForCommentDelta(9.999)).toBe('large');
    expect(tierForCommentDelta(10.5)).toBe('mega');
  });

  it('巨大な値は mega', () => {
    expect(tierForCommentDelta(1e6)).toBe('mega');
    expect(tierForCommentDelta(Number.MAX_SAFE_INTEGER)).toBe('mega');
    expect(tierForCommentDelta(Number.MAX_VALUE)).toBe('mega');
    expect(tierForCommentDelta(Infinity)).toBe('mega');
  });

  it('-Infinity / NaN はどの境界も満たさず small', () => {
    expect(tierForCommentDelta(-Infinity)).toBe('small');
    expect(tierForCommentDelta(NaN)).toBe('small');
    expect(tierForCommentDelta(Number.NaN)).toBe('small');
  });

  it('null / undefined は small(null は 0 相当、undefined は比較が全て false)', () => {
    expect(tierForCommentDelta(null)).toBe('small');
    expect(tierForCommentDelta(undefined)).toBe('small');
    expect(tierForCommentDelta()).toBe('small');
  });

  it('数値文字列は数値に変換されて判定される', () => {
    expect(tierForCommentDelta('1')).toBe('small');
    expect(tierForCommentDelta('2')).toBe('medium');
    expect(tierForCommentDelta('5')).toBe('large');
    expect(tierForCommentDelta('10')).toBe('mega');
    expect(tierForCommentDelta('')).toBe('small');
    expect(tierForCommentDelta('abc')).toBe('small');
  });

  it('boolean / 配列 / オブジェクトの暗黙変換', () => {
    expect(tierForCommentDelta(true)).toBe('small');
    expect(tierForCommentDelta(false)).toBe('small');
    expect(tierForCommentDelta([])).toBe('small');
    expect(tierForCommentDelta([10])).toBe('mega');
    expect(tierForCommentDelta({})).toBe('small');
  });

  it('BigInt は数値との比較で判定される', () => {
    expect(tierForCommentDelta(1n)).toBe('small');
    expect(tierForCommentDelta(2n)).toBe('medium');
    expect(tierForCommentDelta(5n)).toBe('large');
    expect(tierForCommentDelta(10n)).toBe('mega');
  });

  it('Symbol は数値変換できず TypeError', () => {
    expect(() => tierForCommentDelta(Symbol('d'))).toThrow(TypeError);
  });
});
