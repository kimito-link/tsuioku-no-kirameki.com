import { describe, it, expect } from 'vitest';
import { normalizeGiftThrowCount } from './giftRecord.js';

describe('normalizeGiftThrowCount', () => {
  describe('正常な整数', () => {
    it('1 はそのまま 1 を返す', () => {
      expect(normalizeGiftThrowCount(1)).toBe(1);
    });

    it('2 以上の整数はそのまま返す', () => {
      expect(normalizeGiftThrowCount(2)).toBe(2);
      expect(normalizeGiftThrowCount(3)).toBe(3);
      expect(normalizeGiftThrowCount(10)).toBe(10);
      expect(normalizeGiftThrowCount(100)).toBe(100);
      expect(normalizeGiftThrowCount(9999)).toBe(9999);
    });

    it('数値文字列は数値として解釈する', () => {
      expect(normalizeGiftThrowCount('1')).toBe(1);
      expect(normalizeGiftThrowCount('3')).toBe(3);
      expect(normalizeGiftThrowCount('42')).toBe(42);
      expect(normalizeGiftThrowCount('007')).toBe(7);
    });

    it('前後に空白のある数値文字列は数値として解釈する', () => {
      expect(normalizeGiftThrowCount(' 4 ')).toBe(4);
      expect(normalizeGiftThrowCount('\t5\n')).toBe(5);
    });

    it('指数表記と 16 進表記の文字列は Number の変換結果を使う', () => {
      expect(normalizeGiftThrowCount('1e3')).toBe(1000);
      expect(normalizeGiftThrowCount('1E2')).toBe(100);
      expect(normalizeGiftThrowCount('0x10')).toBe(16);
    });
  });

  describe('小数と四捨五入の境界値', () => {
    it('小数部が .4 以下なら切り捨てる', () => {
      expect(normalizeGiftThrowCount(1.1)).toBe(1);
      expect(normalizeGiftThrowCount(1.4)).toBe(1);
      expect(normalizeGiftThrowCount(1.49)).toBe(1);
      expect(normalizeGiftThrowCount(2.4)).toBe(2);
    });

    it('小数部が .5 以上なら切り上げる', () => {
      expect(normalizeGiftThrowCount(1.5)).toBe(2);
      expect(normalizeGiftThrowCount(1.6)).toBe(2);
      expect(normalizeGiftThrowCount(2.5)).toBe(3);
      expect(normalizeGiftThrowCount(2.6)).toBe(3);
      expect(normalizeGiftThrowCount(9.5)).toBe(10);
    });

    it('小数文字列も四捨五入する', () => {
      expect(normalizeGiftThrowCount('1.4')).toBe(1);
      expect(normalizeGiftThrowCount('1.5')).toBe(2);
      expect(normalizeGiftThrowCount('2.6')).toBe(3);
    });

    it('1 未満の小数は結果が 1 になる', () => {
      expect(normalizeGiftThrowCount(0.1)).toBe(1);
      expect(normalizeGiftThrowCount(0.4)).toBe(1);
      expect(normalizeGiftThrowCount(0.49)).toBe(1);
      // 0.5 は四捨五入で 1 になる
      expect(normalizeGiftThrowCount(0.5)).toBe(1);
      expect(normalizeGiftThrowCount(0.9)).toBe(1);
      expect(normalizeGiftThrowCount(0.99)).toBe(1);
    });
  });

  describe('0 以下と負の値', () => {
    it('0 は 1 を返す', () => {
      expect(normalizeGiftThrowCount(0)).toBe(1);
      expect(normalizeGiftThrowCount(-0)).toBe(1);
      expect(normalizeGiftThrowCount('0')).toBe(1);
      expect(normalizeGiftThrowCount('-0')).toBe(1);
    });

    it('負の整数は 1 を返す', () => {
      expect(normalizeGiftThrowCount(-1)).toBe(1);
      expect(normalizeGiftThrowCount(-5)).toBe(1);
      expect(normalizeGiftThrowCount(-100)).toBe(1);
      expect(normalizeGiftThrowCount('-3')).toBe(1);
    });

    it('負の小数は四捨五入しても 1 未満なら 1 を返す', () => {
      expect(normalizeGiftThrowCount(-0.4)).toBe(1);
      expect(normalizeGiftThrowCount(-0.5)).toBe(1);
      expect(normalizeGiftThrowCount(-1.5)).toBe(1);
      expect(normalizeGiftThrowCount(-2.6)).toBe(1);
    });
  });

  describe('null / undefined / 空文字', () => {
    it('null と undefined は 1 を返す', () => {
      expect(normalizeGiftThrowCount(null)).toBe(1);
      expect(normalizeGiftThrowCount(undefined)).toBe(1);
      expect(normalizeGiftThrowCount()).toBe(1);
    });

    it('空文字と空白だけの文字列は 1 を返す', () => {
      expect(normalizeGiftThrowCount('')).toBe(1);
      expect(normalizeGiftThrowCount(' ')).toBe(1);
      expect(normalizeGiftThrowCount('   ')).toBe(1);
      expect(normalizeGiftThrowCount('\t\n')).toBe(1);
      expect(normalizeGiftThrowCount('　')).toBe(1);
    });
  });

  describe('異常な数値', () => {
    it('NaN は 1 を返す', () => {
      expect(normalizeGiftThrowCount(NaN)).toBe(1);
      expect(normalizeGiftThrowCount(Number('abc'))).toBe(1);
    });

    it('Infinity と -Infinity は 1 を返す', () => {
      expect(normalizeGiftThrowCount(Infinity)).toBe(1);
      expect(normalizeGiftThrowCount(-Infinity)).toBe(1);
      expect(normalizeGiftThrowCount('Infinity')).toBe(1);
      expect(normalizeGiftThrowCount('-Infinity')).toBe(1);
    });
  });

  describe('数値に変換できない文字列', () => {
    it('通常の文字列は 1 を返す', () => {
      expect(normalizeGiftThrowCount('abc')).toBe(1);
      expect(normalizeGiftThrowCount('three')).toBe(1);
      expect(normalizeGiftThrowCount('3個')).toBe(1);
      expect(normalizeGiftThrowCount('個3')).toBe(1);
      expect(normalizeGiftThrowCount('1,000')).toBe(1);
      expect(normalizeGiftThrowCount('3.5.1')).toBe(1);
      expect(normalizeGiftThrowCount('--3')).toBe(1);
    });

    it('全角数字は Number で変換できないため 1 を返す', () => {
      expect(normalizeGiftThrowCount('０')).toBe(1);
      expect(normalizeGiftThrowCount('１')).toBe(1);
      expect(normalizeGiftThrowCount('３')).toBe(1);
      expect(normalizeGiftThrowCount('１２３')).toBe(1);
      expect(normalizeGiftThrowCount('９９９')).toBe(1);
    });

    it('全角文字は 1 を返す', () => {
      expect(normalizeGiftThrowCount('あ')).toBe(1);
      expect(normalizeGiftThrowCount('ギフト')).toBe(1);
      expect(normalizeGiftThrowCount('投げ銭')).toBe(1);
      expect(normalizeGiftThrowCount('ＡＢＣ')).toBe(1);
    });

    it('絵文字を含む文字列は 1 を返す', () => {
      expect(normalizeGiftThrowCount('🎁')).toBe(1);
      expect(normalizeGiftThrowCount('🎉')).toBe(1);
      expect(normalizeGiftThrowCount('🎁3')).toBe(1);
      expect(normalizeGiftThrowCount('3🎁')).toBe(1);
      expect(normalizeGiftThrowCount('🎁🎁🎁')).toBe(1);
    });
  });

  describe('真偽値・配列・オブジェクトなど', () => {
    it('真偽値は 1 を返す', () => {
      // true は 1 に変換され、false は 0 に変換されてどちらも 1 になる
      expect(normalizeGiftThrowCount(true)).toBe(1);
      expect(normalizeGiftThrowCount(false)).toBe(1);
    });

    it('配列は Number の変換結果を使う', () => {
      expect(normalizeGiftThrowCount([])).toBe(1);
      expect(normalizeGiftThrowCount([1])).toBe(1);
      expect(normalizeGiftThrowCount([5])).toBe(5);
      expect(normalizeGiftThrowCount(['3'])).toBe(3);
      expect(normalizeGiftThrowCount([2, 3])).toBe(1);
      expect(normalizeGiftThrowCount([null])).toBe(1);
    });

    it('通常のオブジェクトは 1 を返す', () => {
      expect(normalizeGiftThrowCount({})).toBe(1);
      expect(normalizeGiftThrowCount({ count: 5 })).toBe(1);
      expect(normalizeGiftThrowCount({ throwCount: 3 })).toBe(1);
    });

    it('valueOf で数値化できるオブジェクトはその値を使う', () => {
      expect(normalizeGiftThrowCount({ valueOf: () => 7 })).toBe(7);
      expect(normalizeGiftThrowCount({ valueOf: () => 0 })).toBe(1);
      expect(normalizeGiftThrowCount({ valueOf: () => 'abc' })).toBe(1);
    });

    it('BigInt は Number の変換結果を使う', () => {
      expect(normalizeGiftThrowCount(0n)).toBe(1);
      expect(normalizeGiftThrowCount(1n)).toBe(1);
      expect(normalizeGiftThrowCount(10n)).toBe(10);
      expect(normalizeGiftThrowCount(-5n)).toBe(1);
    });

    it('Symbol は Number 変換で TypeError を投げる', () => {
      expect(() => normalizeGiftThrowCount(Symbol('gift'))).toThrow(TypeError);
    });
  });

  describe('巨大な値', () => {
    it('大きな整数はそのまま返す', () => {
      expect(normalizeGiftThrowCount(1000000)).toBe(1000000);
      expect(normalizeGiftThrowCount(9999999999)).toBe(9999999999);
      expect(normalizeGiftThrowCount(1e21)).toBe(1e21);
    });

    it('Number.MAX_SAFE_INTEGER はそのまま返す', () => {
      expect(normalizeGiftThrowCount(Number.MAX_SAFE_INTEGER)).toBe(
        Number.MAX_SAFE_INTEGER,
      );
    });

    it('Number.MAX_VALUE はそのまま返す', () => {
      expect(normalizeGiftThrowCount(Number.MAX_VALUE)).toBe(Number.MAX_VALUE);
    });

    it('大きな数値文字列は変換後の値を返す', () => {
      expect(normalizeGiftThrowCount('9'.repeat(20))).toBe(100000000000000000000);
      expect(normalizeGiftThrowCount('1e100')).toBe(1e100);
    });

    it('有限にならない巨大な数値文字列は 1 を返す', () => {
      expect(normalizeGiftThrowCount('9'.repeat(400))).toBe(1);
      expect(normalizeGiftThrowCount('1e999')).toBe(1);
    });

    it('Number.MIN_VALUE のような小さな正の値は 1 を返す', () => {
      expect(normalizeGiftThrowCount(Number.MIN_VALUE)).toBe(1);
      expect(normalizeGiftThrowCount(1e-10)).toBe(1);
    });
  });
});
