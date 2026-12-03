import { describe, it, expect } from 'vitest';
import { resolveDisplayElapsedSec } from './frozenElapsedOnEnd.js';

const ENDED_AT = 1700000000000;

describe('resolveDisplayElapsedSec', () => {
  describe('終了済みで有効な凍結値があるときは凍結値を優先する', () => {
    it('凍結値を live 値より優先する', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 3600 }, 9999)).toBe(3600);
    });

    it('凍結値 0 は有効値として尊重し live 値へ落とさない', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 0 }, 9999)).toBe(0);
    });

    it('凍結値の小数は切り捨てる', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 123.9 }, 9999)).toBe(123);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 0.9 }, 9999)).toBe(0);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 0.1 }, 9999)).toBe(0);
    });

    it('live 値が null でも凍結値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 3600 }, null)).toBe(3600);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 3600 }, undefined)).toBe(3600);
    });

    it('文字列数値の凍結値は数値化して切り捨てる', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '180' }, 9999)).toBe(180);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '180.9' }, 9999)).toBe(180);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '  123  ' }, 9999)).toBe(123);
    });

    it('空文字列の凍結値は Number("") === 0 として 0 を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '' }, 9999)).toBe(0);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '   ' }, 9999)).toBe(0);
    });

    it('16進文字列の凍結値は Number の変換に従う', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '0x10' }, 42)).toBe(16);
    });

    it('真偽値・空配列の凍結値は Number の変換に従う', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: true }, 42)).toBe(1);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: [] }, 42)).toBe(0);
    });

    it('巨大な凍結値をそのまま切り捨てて返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 1e15 }, 42)).toBe(1000000000000000);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: Number.MAX_SAFE_INTEGER }, 42)).toBe(9007199254740991);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 1e21 }, 42)).toBe(1e21);
    });

    it('endedAt が文字列数値でも終了と判定する', () => {
      expect(resolveDisplayElapsedSec({ endedAt: '1700000000000', elapsedSecAtEnd: 3600 }, 42)).toBe(3600);
    });

    it('endedAt が 0 より大きい小数でも終了と判定する', () => {
      expect(resolveDisplayElapsedSec({ endedAt: 0.5, elapsedSecAtEnd: 3600 }, 42)).toBe(3600);
      expect(resolveDisplayElapsedSec({ endedAt: 1, elapsedSecAtEnd: 3600 }, 42)).toBe(3600);
    });

    it('endedAt が true のときは Number(true) === 1 で終了と判定する', () => {
      expect(resolveDisplayElapsedSec({ endedAt: true, elapsedSecAtEnd: 3600 }, 42)).toBe(3600);
    });
  });

  describe('凍結値がない・無効な終了枠は live 値へフォールバックする', () => {
    it('elapsedSecAtEnd が null / undefined / 欠落のときは live 値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: null }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: undefined }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT }, 42)).toBe(42);
    });

    it('elapsedSecAtEnd が負数のときは live 値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: -1 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: -0.1 }, 42.8)).toBe(42);
    });

    it('elapsedSecAtEnd が NaN / Infinity のときは live 値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: NaN }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: Infinity }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: -Infinity }, 42)).toBe(42);
    });

    it('elapsedSecAtEnd が数値化できない文字列のときは live 値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 'abc' }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 'syn-elapsed-x' }, 42)).toBe(42);
    });

    it('elapsedSecAtEnd が全角数字・絵文字のときは live 値を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '１２３' }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: '🎉' }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: {} }, 42)).toBe(42);
    });

    it('凍結値が無効で live 値も無効なら null を返す', () => {
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: null }, null)).toBeNull();
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: -1 }, NaN)).toBeNull();
      expect(resolveDisplayElapsedSec({ endedAt: ENDED_AT, elapsedSecAtEnd: 'abc' }, 'xyz')).toBeNull();
    });
  });

  describe('endedAt が終了を示さないときは live 値を返す', () => {
    it('endedAt が 0 / 負数 のときは凍結値を使わない', () => {
      expect(resolveDisplayElapsedSec({ endedAt: 0, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: -100, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
    });

    it('endedAt が NaN / Infinity / null / undefined / 欠落のときは凍結値を使わない', () => {
      expect(resolveDisplayElapsedSec({ endedAt: NaN, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: Infinity, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: null, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: undefined, elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({}, 42)).toBe(42);
    });

    it('endedAt が空文字列・非数値文字列・全角・絵文字のときは凍結値を使わない', () => {
      expect(resolveDisplayElapsedSec({ endedAt: '', elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: 'abc', elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: '１７００', elapsedSecAtEnd: 3600 }, 42)).toBe(42);
      expect(resolveDisplayElapsedSec({ endedAt: '🎉', elapsedSecAtEnd: 3600 }, 42)).toBe(42);
    });
  });

  describe('endedFlag が null / 非オブジェクトのときは live 値を返す', () => {
    it('endedFlag が null / undefined のとき', () => {
      expect(resolveDisplayElapsedSec(null, 120)).toBe(120);
      expect(resolveDisplayElapsedSec(undefined, 120.9)).toBe(120);
    });

    it('endedFlag が文字列・数値・真偽値・空文字列・0 のとき', () => {
      expect(resolveDisplayElapsedSec('ended', 42)).toBe(42);
      expect(resolveDisplayElapsedSec('syn-flag-x', 42)).toBe(42);
      expect(resolveDisplayElapsedSec(123, 42)).toBe(42);
      expect(resolveDisplayElapsedSec(true, 42)).toBe(42);
      expect(resolveDisplayElapsedSec(false, 42)).toBe(42);
      expect(resolveDisplayElapsedSec('', 42)).toBe(42);
      expect(resolveDisplayElapsedSec(0, 42)).toBe(42);
    });

    it('endedFlag が配列のときは endedAt を持たないため live 値を返す', () => {
      expect(resolveDisplayElapsedSec([], 42)).toBe(42);
    });
  });

  describe('live 値の切り捨てと null 判定', () => {
    it('live 値の小数は切り捨てる', () => {
      expect(resolveDisplayElapsedSec(null, 0)).toBe(0);
      expect(resolveDisplayElapsedSec(null, 0.9)).toBe(0);
      expect(resolveDisplayElapsedSec(null, 59.999)).toBe(59);
      expect(resolveDisplayElapsedSec(null, 3600.5)).toBe(3600);
    });

    it('live 値が負数のときはそのまま切り捨てる', () => {
      expect(resolveDisplayElapsedSec(null, -5)).toBe(-5);
      expect(resolveDisplayElapsedSec(null, -5.2)).toBe(-6);
    });

    it('live 値が文字列数値のときは数値化して切り捨てる', () => {
      expect(resolveDisplayElapsedSec(null, '90')).toBe(90);
      expect(resolveDisplayElapsedSec(null, '90.7')).toBe(90);
      expect(resolveDisplayElapsedSec(null, '  123  ')).toBe(123);
      expect(resolveDisplayElapsedSec(null, '0x10')).toBe(16);
    });

    it('live 値が空文字列・空白文字列のときは Number 変換で 0 を返す', () => {
      expect(resolveDisplayElapsedSec(null, '')).toBe(0);
      expect(resolveDisplayElapsedSec(null, '   ')).toBe(0);
    });

    it('live 値が真偽値・空配列のときは Number の変換に従う', () => {
      expect(resolveDisplayElapsedSec(null, true)).toBe(1);
      expect(resolveDisplayElapsedSec(null, false)).toBe(0);
      expect(resolveDisplayElapsedSec(null, [])).toBe(0);
    });

    it('live 値が null / undefined / NaN / Infinity のときは null を返す', () => {
      expect(resolveDisplayElapsedSec(null, null)).toBeNull();
      expect(resolveDisplayElapsedSec(null, undefined)).toBeNull();
      expect(resolveDisplayElapsedSec(null, NaN)).toBeNull();
      expect(resolveDisplayElapsedSec(null, Infinity)).toBeNull();
      expect(resolveDisplayElapsedSec(null, -Infinity)).toBeNull();
      expect(resolveDisplayElapsedSec(undefined, undefined)).toBeNull();
    });

    it('live 値が数値化できない文字列・全角・絵文字・オブジェクトのときは null を返す', () => {
      expect(resolveDisplayElapsedSec(null, 'abc')).toBeNull();
      expect(resolveDisplayElapsedSec(null, 'syn-live-x')).toBeNull();
      expect(resolveDisplayElapsedSec(null, '１２３')).toBeNull();
      expect(resolveDisplayElapsedSec(null, '１２３４５')).toBeNull();
      expect(resolveDisplayElapsedSec(null, '🎉')).toBeNull();
      expect(resolveDisplayElapsedSec(null, {})).toBeNull();
    });

    it('live 値が巨大なときはそのまま切り捨てて返す', () => {
      expect(resolveDisplayElapsedSec(null, 1e15)).toBe(1000000000000000);
      expect(resolveDisplayElapsedSec(null, Number.MAX_SAFE_INTEGER)).toBe(9007199254740991);
      expect(resolveDisplayElapsedSec(null, 1e21)).toBe(1e21);
    });

    it('引数が両方とも欠落しているときは null を返す', () => {
      expect(resolveDisplayElapsedSec()).toBeNull();
      expect(resolveDisplayElapsedSec(null)).toBeNull();
    });
  });
});