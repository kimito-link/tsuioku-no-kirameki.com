import { describe, it, expect } from 'vitest';
import { giftBahamutScaleForTier } from './giftBahamutCelebration.js';

describe('giftBahamutScaleForTier', () => {
  describe('定義済み tier（正常系）', () => {
    it("'mega' は 2.7 を返す", () => {
      expect(giftBahamutScaleForTier('mega')).toBe(2.7);
    });

    it("'large' は 2.15 を返す", () => {
      expect(giftBahamutScaleForTier('large')).toBe(2.15);
    });

    it("'medium' は 1.75 を返す", () => {
      expect(giftBahamutScaleForTier('medium')).toBe(1.75);
    });

    it("'small' はフォールバックの 1.35 を返す", () => {
      expect(giftBahamutScaleForTier('small')).toBe(1.35);
    });

    it('定義済み tier の戻り値はすべて有限の number である', () => {
      for (const tier of ['small', 'medium', 'large', 'mega']) {
        const result = giftBahamutScaleForTier(tier);
        expect(typeof result).toBe('number');
        expect(Number.isFinite(result)).toBe(true);
      }
    });

    it('倍率は small < medium < large < mega の順に大きくなる', () => {
      expect(giftBahamutScaleForTier('small')).toBeLessThan(giftBahamutScaleForTier('medium'));
      expect(giftBahamutScaleForTier('medium')).toBeLessThan(giftBahamutScaleForTier('large'));
      expect(giftBahamutScaleForTier('large')).toBeLessThan(giftBahamutScaleForTier('mega'));
    });

    it('同じ入力を繰り返しても同じ値を返す（純粋）', () => {
      expect(giftBahamutScaleForTier('mega')).toBe(2.7);
      expect(giftBahamutScaleForTier('mega')).toBe(2.7);
      expect(giftBahamutScaleForTier('large')).toBe(2.15);
      expect(giftBahamutScaleForTier('medium')).toBe(1.75);
      expect(giftBahamutScaleForTier('small')).toBe(1.35);
    });
  });

  describe('null / undefined / 空文字 / 引数なし', () => {
    it('null は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(null)).toBe(1.35);
    });

    it('undefined は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(undefined)).toBe(1.35);
    });

    it('引数なしは 1.35 を返す', () => {
      expect(giftBahamutScaleForTier()).toBe(1.35);
    });

    it('空文字は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('')).toBe(1.35);
    });

    it('空白だけの文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(' ')).toBe(1.35);
      expect(giftBahamutScaleForTier('  ')).toBe(1.35);
      expect(giftBahamutScaleForTier('\t')).toBe(1.35);
      expect(giftBahamutScaleForTier('\n')).toBe(1.35);
      expect(giftBahamutScaleForTier('\r\n')).toBe(1.35);
      expect(giftBahamutScaleForTier('　')).toBe(1.35);
    });
  });

  describe('大文字・小文字と余分な空白（厳密一致でないものはフォールバック）', () => {
    it('大文字表記は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('MEGA')).toBe(1.35);
      expect(giftBahamutScaleForTier('LARGE')).toBe(1.35);
      expect(giftBahamutScaleForTier('MEDIUM')).toBe(1.35);
      expect(giftBahamutScaleForTier('SMALL')).toBe(1.35);
    });

    it('先頭大文字や混在表記は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('Mega')).toBe(1.35);
      expect(giftBahamutScaleForTier('Large')).toBe(1.35);
      expect(giftBahamutScaleForTier('Medium')).toBe(1.35);
      expect(giftBahamutScaleForTier('Small')).toBe(1.35);
      expect(giftBahamutScaleForTier('mEgA')).toBe(1.35);
      expect(giftBahamutScaleForTier('meGa')).toBe(1.35);
    });

    it('前後に空白がある tier は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(' mega')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega ')).toBe(1.35);
      expect(giftBahamutScaleForTier(' mega ')).toBe(1.35);
      expect(giftBahamutScaleForTier(' large')).toBe(1.35);
      expect(giftBahamutScaleForTier('large ')).toBe(1.35);
      expect(giftBahamutScaleForTier(' medium ')).toBe(1.35);
      expect(giftBahamutScaleForTier(' small ')).toBe(1.35);
      expect(giftBahamutScaleForTier('\tmega\n')).toBe(1.35);
    });

    it('途中に空白や区切りがある文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('me ga')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega-tier')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega_tier')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega.tier')).toBe(1.35);
    });
  });

  describe('未知の文字列・似た文字列', () => {
    it('未知の tier 名は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('huge')).toBe(1.35);
      expect(giftBahamutScaleForTier('xlarge')).toBe(1.35);
      expect(giftBahamutScaleForTier('extra-large')).toBe(1.35);
      expect(giftBahamutScaleForTier('xl')).toBe(1.35);
      expect(giftBahamutScaleForTier('xs')).toBe(1.35);
      expect(giftBahamutScaleForTier('normal')).toBe(1.35);
      expect(giftBahamutScaleForTier('default')).toBe(1.35);
      expect(giftBahamutScaleForTier('unknown')).toBe(1.35);
    });

    it('定義済み tier の部分文字列・過剰文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('meg')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega1')).toBe(1.35);
      expect(giftBahamutScaleForTier('1mega')).toBe(1.35);
      expect(giftBahamutScaleForTier('megas')).toBe(1.35);
      expect(giftBahamutScaleForTier('larg')).toBe(1.35);
      expect(giftBahamutScaleForTier('larger')).toBe(1.35);
      expect(giftBahamutScaleForTier('mediu')).toBe(1.35);
      expect(giftBahamutScaleForTier('mediums')).toBe(1.35);
      expect(giftBahamutScaleForTier('smal')).toBe(1.35);
      expect(giftBahamutScaleForTier('smalls')).toBe(1.35);
    });

    it('数値らしく見える文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('0')).toBe(1.35);
      expect(giftBahamutScaleForTier('1')).toBe(1.35);
      expect(giftBahamutScaleForTier('1.35')).toBe(1.35);
      expect(giftBahamutScaleForTier('2.7')).toBe(1.35);
      expect(giftBahamutScaleForTier('null')).toBe(1.35);
      expect(giftBahamutScaleForTier('undefined')).toBe(1.35);
      expect(giftBahamutScaleForTier('NaN')).toBe(1.35);
      expect(giftBahamutScaleForTier('Infinity')).toBe(1.35);
    });

    it('巨大な文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('a'.repeat(10000))).toBe(1.35);
      expect(giftBahamutScaleForTier('mega'.repeat(1000))).toBe(1.35);
      expect(giftBahamutScaleForTier('x'.repeat(100000))).toBe(1.35);
    });
  });

  describe('全角文字・日本語・絵文字', () => {
    it('全角英字の tier は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('ｍｅｇａ')).toBe(1.35);
      expect(giftBahamutScaleForTier('ｌａｒｇｅ')).toBe(1.35);
      expect(giftBahamutScaleForTier('ｍｅｄｉｕｍ')).toBe(1.35);
      expect(giftBahamutScaleForTier('ｓｍａｌｌ')).toBe(1.35);
      expect(giftBahamutScaleForTier('ＭＥＧＡ')).toBe(1.35);
    });

    it('日本語の文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('特大')).toBe(1.35);
      expect(giftBahamutScaleForTier('大')).toBe(1.35);
      expect(giftBahamutScaleForTier('中')).toBe(1.35);
      expect(giftBahamutScaleForTier('小')).toBe(1.35);
      expect(giftBahamutScaleForTier('メガ')).toBe(1.35);
      expect(giftBahamutScaleForTier('ラージ')).toBe(1.35);
    });

    it('絵文字だけ・絵文字付きの文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('🐉')).toBe(1.35);
      expect(giftBahamutScaleForTier('🔥')).toBe(1.35);
      expect(giftBahamutScaleForTier('🎁')).toBe(1.35);
      expect(giftBahamutScaleForTier('🐉🔥🎁')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega🐉')).toBe(1.35);
      expect(giftBahamutScaleForTier('🐉mega')).toBe(1.35);
      expect(giftBahamutScaleForTier('🔥large🔥')).toBe(1.35);
    });

    it('ゼロ幅文字や制御文字を含む文字列は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier('mega\u200B')).toBe(1.35);
      expect(giftBahamutScaleForTier('\u200Bmega')).toBe(1.35);
      expect(giftBahamutScaleForTier('mega\0')).toBe(1.35);
      expect(giftBahamutScaleForTier('\0')).toBe(1.35);
    });
  });

  describe('文字列以外の型（異常な入力）', () => {
    it('数値はすべて 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(0)).toBe(1.35);
      expect(giftBahamutScaleForTier(1)).toBe(1.35);
      expect(giftBahamutScaleForTier(-1)).toBe(1.35);
      expect(giftBahamutScaleForTier(1.35)).toBe(1.35);
      expect(giftBahamutScaleForTier(1.75)).toBe(1.35);
      expect(giftBahamutScaleForTier(2.15)).toBe(1.35);
      expect(giftBahamutScaleForTier(2.7)).toBe(1.35);
      expect(giftBahamutScaleForTier(-0)).toBe(1.35);
    });

    it('巨大な数値・特殊な数値は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(Number.MAX_SAFE_INTEGER)).toBe(1.35);
      expect(giftBahamutScaleForTier(Number.MIN_SAFE_INTEGER)).toBe(1.35);
      expect(giftBahamutScaleForTier(Number.MAX_VALUE)).toBe(1.35);
      expect(giftBahamutScaleForTier(1e100)).toBe(1.35);
      expect(giftBahamutScaleForTier(Infinity)).toBe(1.35);
      expect(giftBahamutScaleForTier(-Infinity)).toBe(1.35);
      expect(giftBahamutScaleForTier(NaN)).toBe(1.35);
    });

    it('真偽値は 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(true)).toBe(1.35);
      expect(giftBahamutScaleForTier(false)).toBe(1.35);
    });

    it('配列は 1.35 を返す（要素が tier 名でも一致しない）', () => {
      expect(giftBahamutScaleForTier([])).toBe(1.35);
      expect(giftBahamutScaleForTier(['mega'])).toBe(1.35);
      expect(giftBahamutScaleForTier(['large'])).toBe(1.35);
      expect(giftBahamutScaleForTier(['medium', 'large'])).toBe(1.35);
    });

    it('オブジェクトは 1.35 を返す（tier らしい形でも一致しない）', () => {
      expect(giftBahamutScaleForTier({})).toBe(1.35);
      expect(giftBahamutScaleForTier({ tier: 'mega' })).toBe(1.35);
      expect(giftBahamutScaleForTier({ valueOf: () => 'mega' })).toBe(1.35);
      expect(giftBahamutScaleForTier({ toString: () => 'mega' })).toBe(1.35);
    });

    it('String オブジェクトはプリミティブと厳密一致せず 1.35 を返す', () => {
      expect(giftBahamutScaleForTier(new String('mega'))).toBe(1.35);
      expect(giftBahamutScaleForTier(new String('large'))).toBe(1.35);
    });

    it('BigInt / Symbol / 関数は 1.35 を返し、例外を投げない', () => {
      expect(giftBahamutScaleForTier(10n)).toBe(1.35);
      expect(giftBahamutScaleForTier(0n)).toBe(1.35);
      expect(giftBahamutScaleForTier(Symbol('mega'))).toBe(1.35);
      expect(giftBahamutScaleForTier(() => 'mega')).toBe(1.35);
      expect(() => giftBahamutScaleForTier(Symbol('mega'))).not.toThrow();
    });

    it('余分な引数は無視され、第1引数だけで決まる', () => {
      expect(giftBahamutScaleForTier('mega', 'small')).toBe(2.7);
      expect(giftBahamutScaleForTier('small', 'mega')).toBe(1.35);
      expect(giftBahamutScaleForTier(null, 'mega')).toBe(1.35);
    });
  });
});
