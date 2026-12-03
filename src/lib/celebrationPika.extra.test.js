import { describe, it, expect } from 'vitest';
import { pikaBurstCountForTier } from './celebrationPika.js';

describe('pikaBurstCountForTier', () => {
  describe('正常な tier', () => {
    it('jackpot は 3 を返す', () => {
      expect(pikaBurstCountForTier('jackpot')).toBe(3);
    });

    it('hard は 2 を返す', () => {
      expect(pikaBurstCountForTier('hard')).toBe(2);
    });

    it('soft は 1 を返す', () => {
      expect(pikaBurstCountForTier('soft')).toBe(1);
    });

    it('none は 0 を返す', () => {
      expect(pikaBurstCountForTier('none')).toBe(0);
    });

    it('戻り値はすべて数値である', () => {
      for (const tier of ['jackpot', 'hard', 'soft', 'none']) {
        expect(typeof pikaBurstCountForTier(tier)).toBe('number');
      }
    });

    it('繰り返し呼んでも同じ結果を返す', () => {
      expect(pikaBurstCountForTier('jackpot')).toBe(3);
      expect(pikaBurstCountForTier('jackpot')).toBe(3);
      expect(pikaBurstCountForTier('soft')).toBe(1);
      expect(pikaBurstCountForTier('soft')).toBe(1);
    });
  });

  describe('null / undefined / 空文字', () => {
    it('null は 0 を返す', () => {
      expect(pikaBurstCountForTier(null)).toBe(0);
    });

    it('undefined は 0 を返す', () => {
      expect(pikaBurstCountForTier(undefined)).toBe(0);
    });

    it('引数なしは 0 を返す', () => {
      expect(pikaBurstCountForTier()).toBe(0);
    });

    it('空文字は 0 を返す', () => {
      expect(pikaBurstCountForTier('')).toBe(0);
    });

    it('空白だけの文字列は 0 を返す', () => {
      expect(pikaBurstCountForTier(' ')).toBe(0);
      expect(pikaBurstCountForTier('   ')).toBe(0);
      expect(pikaBurstCountForTier('\t')).toBe(0);
      expect(pikaBurstCountForTier('\n')).toBe(0);
      expect(pikaBurstCountForTier(' \t\n ')).toBe(0);
    });
  });

  describe('大文字小文字・前後の空白・表記ゆれ', () => {
    it('大文字は一致せず 0 を返す', () => {
      expect(pikaBurstCountForTier('JACKPOT')).toBe(0);
      expect(pikaBurstCountForTier('HARD')).toBe(0);
      expect(pikaBurstCountForTier('SOFT')).toBe(0);
      expect(pikaBurstCountForTier('NONE')).toBe(0);
      expect(pikaBurstCountForTier('Jackpot')).toBe(0);
      expect(pikaBurstCountForTier('Hard')).toBe(0);
      expect(pikaBurstCountForTier('Soft')).toBe(0);
    });

    it('前後に空白がある場合は一致せず 0 を返す', () => {
      expect(pikaBurstCountForTier(' jackpot')).toBe(0);
      expect(pikaBurstCountForTier('jackpot ')).toBe(0);
      expect(pikaBurstCountForTier(' jackpot ')).toBe(0);
      expect(pikaBurstCountForTier(' hard')).toBe(0);
      expect(pikaBurstCountForTier('hard ')).toBe(0);
      expect(pikaBurstCountForTier('\tsoft')).toBe(0);
      expect(pikaBurstCountForTier('soft\n')).toBe(0);
    });

    it('部分一致や余分な文字がある場合は 0 を返す', () => {
      expect(pikaBurstCountForTier('jack')).toBe(0);
      expect(pikaBurstCountForTier('jackpots')).toBe(0);
      expect(pikaBurstCountForTier('jackpot!')).toBe(0);
      expect(pikaBurstCountForTier('xjackpot')).toBe(0);
      expect(pikaBurstCountForTier('harder')).toBe(0);
      expect(pikaBurstCountForTier('hardcore')).toBe(0);
      expect(pikaBurstCountForTier('softly')).toBe(0);
      expect(pikaBurstCountForTier('nonee')).toBe(0);
    });

    it('似た別の文字列は 0 を返す', () => {
      expect(pikaBurstCountForTier('medium')).toBe(0);
      expect(pikaBurstCountForTier('normal')).toBe(0);
      expect(pikaBurstCountForTier('mega')).toBe(0);
      expect(pikaBurstCountForTier('ultra')).toBe(0);
      expect(pikaBurstCountForTier('unknown')).toBe(0);
    });
  });

  describe('数値・真偽値などの文字列でない入力', () => {
    it('数値はすべて 0 を返す', () => {
      expect(pikaBurstCountForTier(0)).toBe(0);
      expect(pikaBurstCountForTier(1)).toBe(0);
      expect(pikaBurstCountForTier(2)).toBe(0);
      expect(pikaBurstCountForTier(3)).toBe(0);
      expect(pikaBurstCountForTier(-1)).toBe(0);
      expect(pikaBurstCountForTier(1.5)).toBe(0);
    });

    it('数値文字列は 0 を返す', () => {
      expect(pikaBurstCountForTier('0')).toBe(0);
      expect(pikaBurstCountForTier('1')).toBe(0);
      expect(pikaBurstCountForTier('2')).toBe(0);
      expect(pikaBurstCountForTier('3')).toBe(0);
    });

    it('NaN / Infinity は 0 を返す', () => {
      expect(pikaBurstCountForTier(NaN)).toBe(0);
      expect(pikaBurstCountForTier(Infinity)).toBe(0);
      expect(pikaBurstCountForTier(-Infinity)).toBe(0);
      expect(pikaBurstCountForTier('NaN')).toBe(0);
      expect(pikaBurstCountForTier('Infinity')).toBe(0);
    });

    it('真偽値は 0 を返す', () => {
      expect(pikaBurstCountForTier(true)).toBe(0);
      expect(pikaBurstCountForTier(false)).toBe(0);
      expect(pikaBurstCountForTier('true')).toBe(0);
      expect(pikaBurstCountForTier('false')).toBe(0);
    });

    it('BigInt は 0 を返す', () => {
      expect(pikaBurstCountForTier(3n)).toBe(0);
      expect(pikaBurstCountForTier(0n)).toBe(0);
    });
  });

  describe('オブジェクト・配列・Symbol', () => {
    it('オブジェクトは 0 を返す', () => {
      expect(pikaBurstCountForTier({})).toBe(0);
      expect(pikaBurstCountForTier({ tier: 'jackpot' })).toBe(0);
      expect(pikaBurstCountForTier({ toString: () => 'jackpot' })).toBe(0);
    });

    it('配列は 0 を返す', () => {
      expect(pikaBurstCountForTier([])).toBe(0);
      expect(pikaBurstCountForTier(['jackpot'])).toBe(0);
      expect(pikaBurstCountForTier(['hard'])).toBe(0);
      expect(pikaBurstCountForTier(['soft'])).toBe(0);
    });

    it('String オブジェクトは厳密一致せず 0 を返す', () => {
      expect(pikaBurstCountForTier(new String('jackpot'))).toBe(0);
      expect(pikaBurstCountForTier(new String('hard'))).toBe(0);
    });

    it('Symbol は 0 を返す', () => {
      expect(pikaBurstCountForTier(Symbol('jackpot'))).toBe(0);
      expect(pikaBurstCountForTier(Symbol('hard'))).toBe(0);
    });
  });

  describe('全角文字・日本語・絵文字', () => {
    it('全角英字は 0 を返す', () => {
      expect(pikaBurstCountForTier('ｊａｃｋｐｏｔ')).toBe(0);
      expect(pikaBurstCountForTier('ｈａｒｄ')).toBe(0);
      expect(pikaBurstCountForTier('ｓｏｆｔ')).toBe(0);
      expect(pikaBurstCountForTier('ｎｏｎｅ')).toBe(0);
      expect(pikaBurstCountForTier('ＪＡＣＫＰＯＴ')).toBe(0);
    });

    it('全角数字は 0 を返す', () => {
      expect(pikaBurstCountForTier('３')).toBe(0);
      expect(pikaBurstCountForTier('０')).toBe(0);
      expect(pikaBurstCountForTier('１２３')).toBe(0);
    });

    it('全角空白を含む場合は 0 を返す', () => {
      expect(pikaBurstCountForTier('　')).toBe(0);
      expect(pikaBurstCountForTier('　jackpot')).toBe(0);
      expect(pikaBurstCountForTier('jackpot　')).toBe(0);
    });

    it('日本語は 0 を返す', () => {
      expect(pikaBurstCountForTier('大当たり')).toBe(0);
      expect(pikaBurstCountForTier('強い')).toBe(0);
      expect(pikaBurstCountForTier('弱い')).toBe(0);
      expect(pikaBurstCountForTier('なし')).toBe(0);
      expect(pikaBurstCountForTier('ピカピカ')).toBe(0);
    });

    it('絵文字は 0 を返す', () => {
      expect(pikaBurstCountForTier('✨')).toBe(0);
      expect(pikaBurstCountForTier('⚡')).toBe(0);
      expect(pikaBurstCountForTier('🎉')).toBe(0);
      expect(pikaBurstCountForTier('⚡⚡⚡')).toBe(0);
      expect(pikaBurstCountForTier('jackpot🎉')).toBe(0);
      expect(pikaBurstCountForTier('🎉jackpot')).toBe(0);
    });

    it('ゼロ幅文字を含む場合は 0 を返す', () => {
      expect(pikaBurstCountForTier('jackpot\u200B')).toBe(0);
      expect(pikaBurstCountForTier('\u200Bjackpot')).toBe(0);
      expect(pikaBurstCountForTier('\uFEFFjackpot')).toBe(0);
    });
  });

  describe('巨大な値', () => {
    it('巨大な数値は 0 を返す', () => {
      expect(pikaBurstCountForTier(Number.MAX_SAFE_INTEGER)).toBe(0);
      expect(pikaBurstCountForTier(Number.MAX_VALUE)).toBe(0);
      expect(pikaBurstCountForTier(-Number.MAX_VALUE)).toBe(0);
      expect(pikaBurstCountForTier(10n ** 100n)).toBe(0);
    });

    it('非常に長い文字列は 0 を返す', () => {
      expect(pikaBurstCountForTier('a'.repeat(10000))).toBe(0);
      expect(pikaBurstCountForTier('jackpot'.repeat(1000))).toBe(0);
      expect(pikaBurstCountForTier('✨'.repeat(1000))).toBe(0);
      expect(pikaBurstCountForTier('あ'.repeat(10000))).toBe(0);
    });

    it('非常に長い配列・オブジェクトでも 0 を返す', () => {
      expect(pikaBurstCountForTier(Array(10000).fill('jackpot'))).toBe(0);
      expect(pikaBurstCountForTier({ value: 'x'.repeat(10000) })).toBe(0);
    });
  });

  describe('境界値の確認', () => {
    it('4段階の境界が 3 / 2 / 1 / 0 で区切られている', () => {
      expect(pikaBurstCountForTier('jackpot')).toBeGreaterThan(pikaBurstCountForTier('hard'));
      expect(pikaBurstCountForTier('hard')).toBeGreaterThan(pikaBurstCountForTier('soft'));
      expect(pikaBurstCountForTier('soft')).toBeGreaterThan(pikaBurstCountForTier('none'));
      expect(pikaBurstCountForTier('none')).toBe(0);
    });

    it('未知の値は最小値 0 にフォールバックする', () => {
      const unknowns = ['', 'unknown', 'JACKPOT', null, undefined, 999, {}, [], '✨', 'ｊａｃｋｐｏｔ'];
      for (const value of unknowns) {
        expect(pikaBurstCountForTier(value)).toBe(0);
      }
    });
  });
});
