import { describe, it, expect } from 'vitest';
import { formatPt, formatSigned, formatGrowthSinceOfficial } from './format.js';

// format.extra.test.js — formatPt / formatSigned / formatGrowthSinceOfficial のみ対象
// （formatGap / formatDelta の既存テストとは重複させない）
// 期待値は src/lib/kouhaku/format.js と依存先 formatNumberJa の実装に基づく:
// - formatPt は Number(value) 化し、有限でなければ 0、Intl.NumberFormat('ja-JP') で整形する
// - formatSigned の負号は U+2212「−」、0 系は符号なしの「±0」
// - formatGrowthSinceOfficial は null のときだけ「—」で、それ以外は formatSigned を使う

describe('formatPt', () => {
  it('0・小さい整数は桁区切りなしで返す', () => {
    expect(formatPt(0)).toBe('0');
    expect(formatPt(1)).toBe('1');
    expect(formatPt(-1)).toBe('-1');
    expect(formatPt(999)).toBe('999');
    expect(formatPt(-999)).toBe('-999');
  });

  it('1000 以上は ja-JP の桁区切りで返す', () => {
    expect(formatPt(1000)).toBe('1,000');
    expect(formatPt(999999)).toBe('999,999');
    expect(formatPt(1000000)).toBe('1,000,000');
    expect(formatPt(1234567)).toBe('1,234,567');
    expect(formatPt(-1234567)).toBe('-1,234,567');
    expect(formatPt(123456789012345)).toBe('123,456,789,012,345');
  });

  it('小数も渡り、小数第3位までで丸められる', () => {
    expect(formatPt(0.4)).toBe('0.4');
    expect(formatPt(2.5)).toBe('2.5');
    expect(formatPt(1234.5)).toBe('1,234.5');
    expect(formatPt(1234.5678)).toBe('1,234.568');
    expect(formatPt(0.0004)).toBe('0');
    expect(formatPt(0.0005)).toBe('0.001');
    expect(formatPt(Number.MIN_VALUE)).toBe('0');
  });

  it('-0 は「-0」になる（0 とは文字列が異なる）', () => {
    expect(formatPt(-0)).toBe('-0');
  });

  it('巨大な有限値は 0 に落とさず桁区切りする', () => {
    expect(formatPt(Number.MAX_SAFE_INTEGER)).toBe('9,007,199,254,740,991');
    expect(formatPt(-Number.MAX_SAFE_INTEGER)).toBe('-9,007,199,254,740,991');
    expect(formatPt(1e21)).toBe('1,000,000,000,000,000,000,000');
    expect(formatPt(-1e21)).toBe('-1,000,000,000,000,000,000,000');
  });

  it('null / undefined / 空文字・空白だけはすべて「0」', () => {
    expect(formatPt(null)).toBe('0');
    expect(formatPt(undefined)).toBe('0');
    expect(formatPt('')).toBe('0');
    expect(formatPt('   ')).toBe('0');
  });

  it('数にならない値は「0」に倒れる', () => {
    expect(formatPt(NaN)).toBe('0');
    expect(formatPt(Infinity)).toBe('0');
    expect(formatPt(-Infinity)).toBe('0');
    expect(formatPt('abc')).toBe('0');
    expect(formatPt('1,234')).toBe('0');
    expect(formatPt({})).toBe('0');
  });

  it('全角文字・絵文字は数にならず「0」', () => {
    expect(formatPt('１２３４')).toBe('0');
    expect(formatPt('😀')).toBe('0');
    expect(formatPt('🎉123')).toBe('0');
  });

  it('数値文字列・真偽値・配列は Number 化された結果で整形する', () => {
    expect(formatPt('1234')).toBe('1,234');
    expect(formatPt(' 1234 ')).toBe('1,234');
    expect(formatPt('0x10')).toBe('16');
    expect(formatPt('1e3')).toBe('1,000');
    expect(formatPt(true)).toBe('1');
    expect(formatPt(false)).toBe('0');
    expect(formatPt([])).toBe('0');
    expect(formatPt([1234])).toBe('1,234');
  });

  it('BigInt は Number 化でき、Symbol は TypeError', () => {
    expect(formatPt(10n)).toBe('10');
    expect(() => formatPt(Symbol('x'))).toThrow(TypeError);
  });
});

describe('formatSigned', () => {
  it('正の値は「+」付き、桁区切りあり', () => {
    expect(formatSigned(1)).toBe('+1');
    expect(formatSigned(999)).toBe('+999');
    expect(formatSigned(1000)).toBe('+1,000');
    expect(formatSigned(1234567)).toBe('+1,234,567');
    expect(formatSigned(0.5)).toBe('+0.5');
    expect(formatSigned(12.34)).toBe('+12.34');
  });

  it('負の値は ASCII ハイフンではなく U+2212「−」付き', () => {
    expect(formatSigned(-1)).toBe('−1');
    expect(formatSigned(-1000)).toBe('−1,000');
    expect(formatSigned(-1234567)).toBe('−1,234,567');
    expect(formatSigned(-0.5)).toBe('−0.5');
    expect(formatSigned(-1)).not.toBe('-1');
  });

  it('0 と -0 はどちらも「±0」', () => {
    expect(formatSigned(0)).toBe('±0');
    expect(formatSigned(-0)).toBe('±0');
  });

  it('巨大な値は符号付きで桁区切りする', () => {
    expect(formatSigned(Number.MAX_SAFE_INTEGER)).toBe('+9,007,199,254,740,991');
    expect(formatSigned(-Number.MAX_SAFE_INTEGER)).toBe('−9,007,199,254,740,991');
    expect(formatSigned(1e21)).toBe('+1,000,000,000,000,000,000,000');
    expect(formatSigned(-1e21)).toBe('−1,000,000,000,000,000,000,000');
  });

  it('null / undefined / 空文字は正でも負でもなく「±0」', () => {
    expect(formatSigned(null)).toBe('±0');
    expect(formatSigned(undefined)).toBe('±0');
    expect(formatSigned('')).toBe('±0');
    expect(formatSigned(' ')).toBe('±0');
    expect(formatSigned(false)).toBe('±0');
    expect(formatSigned([])).toBe('±0');
  });

  it('NaN は「±0」、Infinity は有限でないため絶対値が「0」になる', () => {
    expect(formatSigned(NaN)).toBe('±0');
    expect(formatSigned(Infinity)).toBe('+0');
    expect(formatSigned(-Infinity)).toBe('−0');
  });

  it('文字列は比較・絶対値で数として解釈されるものだけ符号が付く', () => {
    expect(formatSigned('123')).toBe('+123');
    expect(formatSigned('-123')).toBe('−123');
    expect(formatSigned('+100')).toBe('+100');
    expect(formatSigned('  -42  ')).toBe('−42');
    expect(formatSigned('abc')).toBe('±0');
    expect(formatSigned('1,000')).toBe('±0');
    expect(formatSigned(true)).toBe('+1');
    expect(formatSigned([-5])).toBe('−5');
  });

  it('全角文字・絵文字は正負が付かず「±0」', () => {
    expect(formatSigned('１２３')).toBe('±0');
    expect(formatSigned('-１２３')).toBe('±0');
    expect(formatSigned('😀')).toBe('±0');
  });

  it('BigInt / Symbol は Math.abs で TypeError', () => {
    expect(() => formatSigned(10n)).toThrow(TypeError);
    expect(() => formatSigned(-10n)).toThrow(TypeError);
    expect(() => formatSigned(Symbol('x'))).toThrow(TypeError);
  });
});

describe('formatGrowthSinceOfficial', () => {
  it('null のときだけダッシュ表示', () => {
    expect(formatGrowthSinceOfficial(null)).toBe('前回の公式更新から —');
  });

  it('undefined は null と違い、ダッシュにならず「±0 pt」', () => {
    expect(formatGrowthSinceOfficial(undefined)).toBe('前回の公式更新から ±0 pt');
  });

  it('正の伸びは「+」付きで末尾に「 pt」が付く', () => {
    expect(formatGrowthSinceOfficial(1)).toBe('前回の公式更新から +1 pt');
    expect(formatGrowthSinceOfficial(100)).toBe('前回の公式更新から +100 pt');
    expect(formatGrowthSinceOfficial(1234567)).toBe('前回の公式更新から +1,234,567 pt');
  });

  it('負の伸びは U+2212「−」付きで末尾に「 pt」が付く', () => {
    expect(formatGrowthSinceOfficial(-1)).toBe('前回の公式更新から −1 pt');
    expect(formatGrowthSinceOfficial(-2500)).toBe('前回の公式更新から −2,500 pt');
  });

  it('0 と -0 は「±0 pt」', () => {
    expect(formatGrowthSinceOfficial(0)).toBe('前回の公式更新から ±0 pt');
    expect(formatGrowthSinceOfficial(-0)).toBe('前回の公式更新から ±0 pt');
  });

  it('巨大な値は符号・桁区切り付きで返す', () => {
    expect(formatGrowthSinceOfficial(Number.MAX_SAFE_INTEGER)).toBe(
      '前回の公式更新から +9,007,199,254,740,991 pt',
    );
    expect(formatGrowthSinceOfficial(-Number.MAX_SAFE_INTEGER)).toBe(
      '前回の公式更新から −9,007,199,254,740,991 pt',
    );
    expect(formatGrowthSinceOfficial(1e21)).toBe(
      '前回の公式更新から +1,000,000,000,000,000,000,000 pt',
    );
  });

  it('異常な入力は formatSigned の結果どおりに倒れる', () => {
    expect(formatGrowthSinceOfficial(NaN)).toBe('前回の公式更新から ±0 pt');
    expect(formatGrowthSinceOfficial(Infinity)).toBe('前回の公式更新から +0 pt');
    expect(formatGrowthSinceOfficial(-Infinity)).toBe('前回の公式更新から −0 pt');
    expect(formatGrowthSinceOfficial('')).toBe('前回の公式更新から ±0 pt');
    expect(formatGrowthSinceOfficial('500')).toBe('前回の公式更新から +500 pt');
    expect(formatGrowthSinceOfficial('abc')).toBe('前回の公式更新から ±0 pt');
  });

  it('全角文字・絵文字は「±0 pt」', () => {
    expect(formatGrowthSinceOfficial('１２３')).toBe('前回の公式更新から ±0 pt');
    expect(formatGrowthSinceOfficial('😀')).toBe('前回の公式更新から ±0 pt');
  });

  it('BigInt は formatSigned 経由で TypeError', () => {
    expect(() => formatGrowthSinceOfficial(10n)).toThrow(TypeError);
  });
});
