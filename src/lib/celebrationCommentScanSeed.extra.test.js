import { describe, it, expect } from 'vitest';
import {
  celebrationSeedPrefixEndIndex,
  shouldFullPrimeCelebrationCommentSeed,
} from './celebrationCommentScanSeed.js';

describe('shouldFullPrimeCelebrationCommentSeed', () => {
  it('broadcastChanged が true のときは prevSeededLen に関係なく true', () => {
    expect(shouldFullPrimeCelebrationCommentSeed(true, -1)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(true, 0)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(true, 1)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(true, 100)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(true, NaN)).toBe(true);
  });

  it('broadcastChanged が false で prevSeededLen が負のときだけ true', () => {
    expect(shouldFullPrimeCelebrationCommentSeed(false, -1)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(false, -0.5)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(false, -2)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(false, -100)).toBe(true);
    expect(shouldFullPrimeCelebrationCommentSeed(false, -Infinity)).toBe(true);
  });

  it('broadcastChanged が false で prevSeededLen が 0 以上のときは false', () => {
    expect(shouldFullPrimeCelebrationCommentSeed(false, 0)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, -0)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, 0.5)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, 1)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, 3.7)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, Infinity)).toBe(false);
    expect(shouldFullPrimeCelebrationCommentSeed(false, Number.MAX_SAFE_INTEGER)).toBe(false);
  });

  it('prevSeededLen が NaN のときは NaN < 0 が false なので false', () => {
    expect(shouldFullPrimeCelebrationCommentSeed(false, NaN)).toBe(false);
  });
});

describe('celebrationSeedPrefixEndIndex', () => {
  describe('full prime のときは entriesLen に関係なく null', () => {
    it('broadcastChanged が true のとき', () => {
      expect(celebrationSeedPrefixEndIndex(true, 0, 0)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(true, 0, 100)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(true, 10, 5)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(true, 10, 10)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(true, -1, 5)).toBeNull();
    });

    it('prevSeededLen が -1 のとき', () => {
      expect(celebrationSeedPrefixEndIndex(false, -1, 0)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -1, 1)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -1, 100)).toBeNull();
    });

    it('prevSeededLen が負の小数のとき', () => {
      expect(celebrationSeedPrefixEndIndex(false, -0.5, 0)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -0.5, 10)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -0.1, 10)).toBeNull();
    });

    it('prevSeededLen が負の巨大な値や -Infinity のとき', () => {
      expect(celebrationSeedPrefixEndIndex(false, -100, 10)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -1e21, 10)).toBeNull();
      expect(celebrationSeedPrefixEndIndex(false, -Infinity, 10)).toBeNull();
    });

    it('broadcastChanged が truthy な異常値のときも null', () => {
      expect(celebrationSeedPrefixEndIndex(1, 5, 10)).toBeNull();
      expect(celebrationSeedPrefixEndIndex('切替あり', 5, 10)).toBeNull();
    });
  });

  describe('full prime でないときは entriesLen に関係なく Math.floor(Math.max(0, prevSeededLen)) 相当を返す', () => {
    it('entriesLen が prev より大きいときも prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 2, 5)).toBe(2);
      expect(celebrationSeedPrefixEndIndex(false, 2, 3)).toBe(2);
      expect(celebrationSeedPrefixEndIndex(false, 0, 100)).toBe(0);
    });

    it('entriesLen が prev と同じときも prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 2, 2)).toBe(2);
      expect(celebrationSeedPrefixEndIndex(false, 5, 5)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(false, 0, 0)).toBe(0);
    });

    it('entriesLen が prev より小さいときも prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 5, 2)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(false, 5, 0)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(false, 1, 0)).toBe(1);
    });

    it('prevSeededLen が 0 のときは 0', () => {
      expect(celebrationSeedPrefixEndIndex(false, 0, 0)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, 0, 1)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, 0, 100)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, -0, 10)).toBe(0);
    });

    it('prevSeededLen が小数のときは切り捨てる', () => {
      expect(celebrationSeedPrefixEndIndex(false, 3.7, 10)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, 3.7, 3)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, 3.7, 2)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, 3.2, 100)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, 3.999, 100)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, 0.9, 100)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, 0.1, 0)).toBe(0);
    });

    it('entriesLen が小数でも結果は prev だけに依存する', () => {
      expect(celebrationSeedPrefixEndIndex(false, 2, 5.9)).toBe(2);
      expect(celebrationSeedPrefixEndIndex(false, 2, 2.9)).toBe(2);
      expect(celebrationSeedPrefixEndIndex(false, 2, 0.5)).toBe(2);
    });

    it('entriesLen が負のときも prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 4, -10)).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, -Infinity)).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 0, -10)).toBe(0);
    });

    it('巨大な値でも prev をそのまま返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 1e12, 1e12)).toBe(1e12);
      expect(celebrationSeedPrefixEndIndex(false, 1e12, 0)).toBe(1e12);
      expect(celebrationSeedPrefixEndIndex(false, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
      expect(celebrationSeedPrefixEndIndex(false, Number.MAX_SAFE_INTEGER, 0)).toBe(Number.MAX_SAFE_INTEGER);
      expect(celebrationSeedPrefixEndIndex(false, 1e21, 10)).toBe(1e21);
      expect(celebrationSeedPrefixEndIndex(false, 5, 1e21)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(false, Infinity, 10)).toBe(Infinity);
      expect(celebrationSeedPrefixEndIndex(false, Infinity, Infinity)).toBe(Infinity);
      expect(celebrationSeedPrefixEndIndex(false, 4, Infinity)).toBe(4);
    });
  });

  describe('NaN の伝播', () => {
    it('prevSeededLen が NaN のときは結果も NaN', () => {
      expect(celebrationSeedPrefixEndIndex(false, NaN, 0)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, NaN, 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, NaN, NaN)).toBeNaN();
    });

    it('entriesLen が NaN でも prev が有限なら prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 4, NaN)).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 0, NaN)).toBe(0);
    });
  });

  describe('異常な入力', () => {
    it('prevSeededLen が null / 空文字のときは 0', () => {
      expect(celebrationSeedPrefixEndIndex(false, null, 10)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, '', 10)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, ' ', 10)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, false, 10)).toBe(0);
    });

    it('prevSeededLen が undefined のときは NaN', () => {
      expect(celebrationSeedPrefixEndIndex(false, undefined, 10)).toBeNaN();
    });

    it('prevSeededLen が数値文字列のときは数値として切り捨てる', () => {
      expect(celebrationSeedPrefixEndIndex(false, '5', 10)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(false, '3.7', 10)).toBe(3);
      expect(celebrationSeedPrefixEndIndex(false, true, 10)).toBe(1);
    });

    it('prevSeededLen が全角文字・全角数字・絵文字のときは NaN', () => {
      expect(celebrationSeedPrefixEndIndex(false, '５', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, '１２３', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, 'あ', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, 'テスト文字', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, '😀', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, '🎉🎉🎉', 10)).toBeNaN();
      expect(celebrationSeedPrefixEndIndex(false, {}, 10)).toBeNaN();
    });

    it('entriesLen が null / undefined / 空文字 / 全角 / 絵文字でも prev を返す', () => {
      expect(celebrationSeedPrefixEndIndex(false, 4, null)).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, undefined)).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, '')).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, '１００')).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, 'あ')).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 4, '😀')).toBe(4);
      expect(celebrationSeedPrefixEndIndex(false, 0, null)).toBe(0);
      expect(celebrationSeedPrefixEndIndex(false, 0, undefined)).toBe(0);
    });

    it('broadcastChanged が falsy な異常値のときは full prime にならない', () => {
      expect(celebrationSeedPrefixEndIndex('', 5, 10)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(0, 5, 10)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(null, 5, 10)).toBe(5);
      expect(celebrationSeedPrefixEndIndex(undefined, 5, 10)).toBe(5);
    });
  });
});