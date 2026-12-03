import { describe, it, expect, beforeEach } from 'vitest';
import { createElementValuesMemo } from './elementValuesMemo.js';

describe('createElementValuesMemo', () => {
  let memo;
  let el;

  beforeEach(() => {
    memo = createElementValuesMemo();
    el = {};
  });

  describe('set 前 / 基本', () => {
    it('set 前は same が false（空配列でも）', () => {
      expect(memo.same(el, [])).toBe(false);
      expect(memo.same(el, [1])).toBe(false);
      expect(memo.same(el, ['syn-a'])).toBe(false);
      expect(memo.same(el, [null])).toBe(false);
      expect(memo.same(el, [undefined])).toBe(false);
    });

    it('同じ要素・同じ値の並びで true', () => {
      memo.set(el, [1, 'syn-a', true]);
      expect(memo.same(el, [1, 'syn-a', true])).toBe(true);
    });

    it('set した配列そのものと比べても true', () => {
      const vals = [10, 20];
      memo.set(el, vals);
      expect(memo.same(el, vals)).toBe(true);
    });

    it('空配列どうしは set 後 true', () => {
      memo.set(el, []);
      expect(memo.same(el, [])).toBe(true);
      // 別の空配列でも中身が空なら true
      expect(memo.same(el, [])).toBe(true);
    });

    it('空配列と要素ありは false', () => {
      memo.set(el, []);
      expect(memo.same(el, [undefined])).toBe(false);
      expect(memo.same(el, [null])).toBe(false);
      expect(memo.same(el, [''])).toBe(false);
    });
  });

  describe('長さ違い・順番違い・値違い', () => {
    it('長さ違いで false（短い / 長い）', () => {
      memo.set(el, [1, 2, 3]);
      expect(memo.same(el, [1, 2])).toBe(false);
      expect(memo.same(el, [1, 2, 3, 4])).toBe(false);
      expect(memo.same(el, [])).toBe(false);
    });

    it('順番違いで false', () => {
      memo.set(el, ['syn-a', 'syn-b', 'syn-c']);
      expect(memo.same(el, ['syn-b', 'syn-a', 'syn-c'])).toBe(false);
      expect(memo.same(el, ['syn-c', 'syn-b', 'syn-a'])).toBe(false);
      expect(memo.same(el, ['syn-a', 'syn-b', 'syn-c'])).toBe(true);
    });

    it('1つだけ値が違えば false', () => {
      memo.set(el, [1, 2, 3]);
      expect(memo.same(el, [1, 2, 99])).toBe(false);
      expect(memo.same(el, [99, 2, 3])).toBe(false);
      expect(memo.same(el, [1, 99, 3])).toBe(false);
    });

    it('型違いは false（Object.is は型変換しない）', () => {
      memo.set(el, [1, '2', true]);
      expect(memo.same(el, ['1', '2', true])).toBe(false);
      expect(memo.same(el, [1, 2, true])).toBe(false);
      expect(memo.same(el, [1, '2', 1])).toBe(false);
      expect(memo.same(el, [1, '2', 'true'])).toBe(false);
    });
  });

  describe('Object.is の扱い', () => {
    it('NaN と NaN は同じ', () => {
      memo.set(el, [NaN]);
      expect(memo.same(el, [NaN])).toBe(true);
      memo.set(el, [1, NaN, 3]);
      expect(memo.same(el, [1, NaN, 3])).toBe(true);
      expect(memo.same(el, [1, 0, 3])).toBe(false);
    });

    it('0 と -0 は別', () => {
      memo.set(el, [0]);
      expect(memo.same(el, [0])).toBe(true);
      expect(memo.same(el, [-0])).toBe(false);

      memo.set(el, [-0]);
      expect(memo.same(el, [-0])).toBe(true);
      expect(memo.same(el, [0])).toBe(false);
    });

    it('Infinity / -Infinity', () => {
      memo.set(el, [Infinity, -Infinity]);
      expect(memo.same(el, [Infinity, -Infinity])).toBe(true);
      expect(memo.same(el, [-Infinity, Infinity])).toBe(false);
      expect(memo.same(el, [Infinity, Infinity])).toBe(false);
    });

    it('null と undefined は別で、それぞれ自身とは同じ', () => {
      memo.set(el, [null, undefined]);
      expect(memo.same(el, [null, undefined])).toBe(true);
      expect(memo.same(el, [undefined, null])).toBe(false);
      expect(memo.same(el, [null, null])).toBe(false);
      expect(memo.same(el, [undefined, undefined])).toBe(false);
    });
  });

  describe('オブジェクト値・参照', () => {
    it('オブジェクト値は参照が同じときだけ同じ', () => {
      const obj = { id: 'syn-obj-1' };
      const arrVal = ['syn-x'];
      memo.set(el, [obj, arrVal]);
      expect(memo.same(el, [obj, arrVal])).toBe(true);
      expect(memo.same(el, [{ id: 'syn-obj-1' }, arrVal])).toBe(false);
      expect(memo.same(el, [obj, ['syn-x']])).toBe(false);
      expect(memo.same(el, [{}, []])).toBe(false);
    });

    it('要素自体も参照で区別される（中身が同じ別オブジェクトは別要素）', () => {
      const elA = { id: 'syn-el' };
      const elB = { id: 'syn-el' };
      memo.set(elA, [1]);
      expect(memo.same(elA, [1])).toBe(true);
      expect(memo.same(elB, [1])).toBe(false);
    });

    it('関数・Symbol も参照 / 同一性で比べる', () => {
      const fn = () => 'syn-fn';
      const sym = Symbol('syn-sym');
      memo.set(el, [fn, sym]);
      expect(memo.same(el, [fn, sym])).toBe(true);
      expect(memo.same(el, [() => 'syn-fn', sym])).toBe(false);
      expect(memo.same(el, [fn, Symbol('syn-sym')])).toBe(false);
    });
  });

  describe('null / undefined / 空文字 / falsy な値', () => {
    it('空文字・null・undefined・false・0 を含む並び', () => {
      memo.set(el, ['', null, undefined, false, 0]);
      expect(memo.same(el, ['', null, undefined, false, 0])).toBe(true);
      expect(memo.same(el, [' ', null, undefined, false, 0])).toBe(false);
      expect(memo.same(el, ['', undefined, undefined, false, 0])).toBe(false);
      expect(memo.same(el, ['', null, undefined, false, -0])).toBe(false);
    });

    it('空文字と似た文字列は別', () => {
      memo.set(el, ['']);
      expect(memo.same(el, [''])).toBe(true);
      expect(memo.same(el, [' '])).toBe(false);
      expect(memo.same(el, ['\0'])).toBe(false);
      expect(memo.same(el, [null])).toBe(false);
      expect(memo.same(el, [undefined])).toBe(false);
      expect(memo.same(el, [false])).toBe(false);
    });
  });

  describe('別の要素（キー）は互いに影響しない', () => {
    it('別要素に set しても元の要素は変わらない', () => {
      const elA = {};
      const elB = {};
      memo.set(elA, ['syn-a']);
      expect(memo.same(elA, ['syn-a'])).toBe(true);
      expect(memo.same(elB, ['syn-a'])).toBe(false);

      memo.set(elB, ['syn-b']);
      expect(memo.same(elA, ['syn-a'])).toBe(true);
      expect(memo.same(elA, ['syn-b'])).toBe(false);
      expect(memo.same(elB, ['syn-b'])).toBe(true);
      expect(memo.same(elB, ['syn-a'])).toBe(false);
    });

    it('配列や関数も要素キーにできる', () => {
      const elArr = [];
      const elFn = () => {};
      memo.set(elArr, [1]);
      memo.set(elFn, [2]);
      expect(memo.same(elArr, [1])).toBe(true);
      expect(memo.same(elArr, [2])).toBe(false);
      expect(memo.same(elFn, [2])).toBe(true);
      expect(memo.same(elFn, [1])).toBe(false);
      expect(memo.same(el, [1])).toBe(false);
    });
  });

  describe('set で上書き', () => {
    it('set で上書きしたら新しい値で比べる', () => {
      memo.set(el, [1, 2]);
      expect(memo.same(el, [1, 2])).toBe(true);
      memo.set(el, [3, 4, 5]);
      expect(memo.same(el, [3, 4, 5])).toBe(true);
      expect(memo.same(el, [1, 2])).toBe(false);
    });

    it('同じ値で上書きしても true のまま', () => {
      memo.set(el, ['syn-a']);
      memo.set(el, ['syn-a']);
      expect(memo.same(el, ['syn-a'])).toBe(true);
    });

    it('空配列で上書きできる', () => {
      memo.set(el, [1]);
      memo.set(el, []);
      expect(memo.same(el, [])).toBe(true);
      expect(memo.same(el, [1])).toBe(false);
    });
  });

  describe('set に渡した配列をあとで書き換えたとき（参照保持）', () => {
    it('要素を書き換えると prev も変わる（コピーされない）', () => {
      const vals = [1, 2, 3];
      memo.set(el, vals);
      vals[0] = 99;
      expect(memo.same(el, [99, 2, 3])).toBe(true);
      expect(memo.same(el, [1, 2, 3])).toBe(false);
    });

    it('push すると長さも変わる', () => {
      const vals = ['syn-a'];
      memo.set(el, vals);
      vals.push('syn-b');
      expect(memo.same(el, ['syn-a', 'syn-b'])).toBe(true);
      expect(memo.same(el, ['syn-a'])).toBe(false);
    });

    it('pop / splice の影響も受ける', () => {
      const vals = [1, 2, 3];
      memo.set(el, vals);
      vals.pop();
      expect(memo.same(el, [1, 2])).toBe(true);
      expect(memo.same(el, [1, 2, 3])).toBe(false);
    });
  });

  describe('メモを2つ作ったら独立', () => {
    it('別のメモの set は影響しない', () => {
      const memo2 = createElementValuesMemo();
      memo.set(el, ['syn-1']);
      expect(memo.same(el, ['syn-1'])).toBe(true);
      expect(memo2.same(el, ['syn-1'])).toBe(false);

      memo2.set(el, ['syn-2']);
      expect(memo.same(el, ['syn-1'])).toBe(true);
      expect(memo.same(el, ['syn-2'])).toBe(false);
      expect(memo2.same(el, ['syn-2'])).toBe(true);
      expect(memo2.same(el, ['syn-1'])).toBe(false);
    });
  });

  describe('文字列：全角・絵文字・長い文字列', () => {
    it('全角文字', () => {
      memo.set(el, ['ＡＢＣ', 'あいうえお', '１２３', 'ｶﾀｶﾅ', '　']);
      expect(memo.same(el, ['ＡＢＣ', 'あいうえお', '１２３', 'ｶﾀｶﾅ', '　'])).toBe(true);
      // 半角とは別
      expect(memo.same(el, ['ABC', 'あいうえお', '１２３', 'ｶﾀｶﾅ', '　'])).toBe(false);
      expect(memo.same(el, ['ＡＢＣ', 'あいうえお', '123', 'ｶﾀｶﾅ', '　'])).toBe(false);
      // 全角スペースと半角スペースは別
      expect(memo.same(el, ['ＡＢＣ', 'あいうえお', '１２３', 'ｶﾀｶﾅ', ' '])).toBe(false);
    });

    it('絵文字（サロゲートペア・ZWJ・国旗・修飾子）', () => {
      const vals = ['😀', '👨‍👩‍👧‍👦', '🇯🇵', '👍🏽', '✨', 'syn-🎮-a'];
      memo.set(el, vals);
      expect(memo.same(el, ['😀', '👨‍👩‍👧‍👦', '🇯🇵', '👍🏽', '✨', 'syn-🎮-a'])).toBe(true);
      expect(memo.same(el, ['😃', '👨‍👩‍👧‍👦', '🇯🇵', '👍🏽', '✨', 'syn-🎮-a'])).toBe(false);
      expect(memo.same(el, ['😀', '👨‍👩‍👧‍👦', '🇯🇵', '👍', '✨', 'syn-🎮-a'])).toBe(false);
    });

    it('結合文字と分解文字は別（正規化しない）', () => {
      // 'é' 単一コードポイント vs 'e' + 結合アクセント
      memo.set(el, ['\u00e9']);
      expect(memo.same(el, ['\u00e9'])).toBe(true);
      expect(memo.same(el, ['e\u0301'])).toBe(false);
    });

    it('改行・タブ・制御文字を含む文字列', () => {
      memo.set(el, ['syn\nline', 'syn\ttab', '\r\n']);
      expect(memo.same(el, ['syn\nline', 'syn\ttab', '\r\n'])).toBe(true);
      expect(memo.same(el, ['syn\nline', 'syn\ttab', '\n'])).toBe(false);
    });

    it('長い文字列', () => {
      const long = 'syn-' + 'あ'.repeat(10000);
      const longEmoji = '🎮'.repeat(2000);
      memo.set(el, [long, longEmoji]);
      expect(memo.same(el, [long, longEmoji])).toBe(true);
      expect(memo.same(el, [long + 'x', longEmoji])).toBe(false);
      expect(memo.same(el, [long, longEmoji.slice(0, -2)])).toBe(false);
    });
  });

  describe('巨大な値・境界値', () => {
    it('数値の境界値', () => {
      const vals = [
        Number.MAX_SAFE_INTEGER,
        Number.MIN_SAFE_INTEGER,
        Number.MAX_VALUE,
        Number.MIN_VALUE,
        Number.EPSILON,
        0,
        -0,
      ];
      memo.set(el, vals);
      expect(memo.same(el, [...vals])).toBe(true);
      expect(
        memo.same(el, [
          Number.MAX_SAFE_INTEGER + 1,
          Number.MIN_SAFE_INTEGER,
          Number.MAX_VALUE,
          Number.MIN_VALUE,
          Number.EPSILON,
          0,
          -0,
        ]),
      ).toBe(false);
    });

    it('BigInt の巨大な値', () => {
      const big = 123456789012345678901234567890n;
      memo.set(el, [big, -big, 0n]);
      expect(memo.same(el, [big, -big, 0n])).toBe(true);
      expect(memo.same(el, [big + 1n, -big, 0n])).toBe(false);
      // BigInt の 0n と Number の 0 は別
      expect(memo.same(el, [big, -big, 0])).toBe(false);
    });

    it('長い配列（1000要素）', () => {
      const vals = Array.from({ length: 1000 }, (_, i) => i);
      memo.set(el, vals.slice());
      expect(memo.same(el, vals.slice())).toBe(true);

      const diffLast = vals.slice();
      diffLast[999] = 9999;
      expect(memo.same(el, diffLast)).toBe(false);

      const diffFirst = vals.slice();
      diffFirst[0] = -1;
      expect(memo.same(el, diffFirst)).toBe(false);

      expect(memo.same(el, vals.slice(0, 999))).toBe(false);
    });

    it('真偽値・数値・文字列が混ざった大きな並びを繰り返しても安定', () => {
      const vals = ['syn', 42, true, false, null, undefined, NaN, -0, ''];
      memo.set(el, vals.slice());
      for (let i = 0; i < 5; i += 1) {
        expect(memo.same(el, ['syn', 42, true, false, null, undefined, NaN, -0, ''])).toBe(true);
      }
    });
  });

  describe('異常な入力としてのキー', () => {
    it('set していない要素の same は例外なく false', () => {
      const unknownEl = {};
      expect(() => memo.same(unknownEl, [1])).not.toThrow();
      expect(memo.same(unknownEl, [1])).toBe(false);
      expect(memo.same(unknownEl, [])).toBe(false);
    });

    it('プリミティブをキーにした set は TypeError（WeakMap の仕様）', () => {
      expect(() => memo.set(null, [1])).toThrow(TypeError);
      expect(() => memo.set(undefined, [1])).toThrow(TypeError);
      expect(() => memo.set('syn-el', [1])).toThrow(TypeError);
      expect(() => memo.set(42, [1])).toThrow(TypeError);
    });

    it('プリミティブキーでの same は例外なく false（get は undefined）', () => {
      expect(memo.same(null, [1])).toBe(false);
      expect(memo.same(undefined, [1])).toBe(false);
      expect(memo.same('syn-el', [1])).toBe(false);
      expect(memo.same(42, [1])).toBe(false);
    });
  });
});