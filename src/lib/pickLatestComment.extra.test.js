import { describe, it, expect } from 'vitest';
import { pickLatestCommentEntry } from './pickLatestComment.js';

describe('pickLatestCommentEntry: 非配列・空入力', () => {
  it('null は null を返す', () => {
    expect(pickLatestCommentEntry(null)).toBeNull();
  });

  it('undefined は null を返す', () => {
    expect(pickLatestCommentEntry(undefined)).toBeNull();
  });

  it('引数なしは null を返す', () => {
    expect(pickLatestCommentEntry()).toBeNull();
  });

  it('空配列は null を返す', () => {
    expect(pickLatestCommentEntry([])).toBeNull();
  });

  it('文字列は配列ではないので null を返す', () => {
    expect(pickLatestCommentEntry('syn-list')).toBeNull();
  });

  it('数値は配列ではないので null を返す', () => {
    expect(pickLatestCommentEntry(123)).toBeNull();
    expect(pickLatestCommentEntry(0)).toBeNull();
  });

  it('真偽値は配列ではないので null を返す', () => {
    expect(pickLatestCommentEntry(true)).toBeNull();
    expect(pickLatestCommentEntry(false)).toBeNull();
  });

  it('length を持つだけのオブジェクトは配列ではないので null を返す', () => {
    expect(pickLatestCommentEntry({ length: 1, 0: { commentNo: '9' } })).toBeNull();
  });

  it('1件だけならその要素自体を返す', () => {
    const entry = { commentNo: '1', capturedAt: 100 };
    expect(pickLatestCommentEntry([entry])).toBe(entry);
  });

  it('1件だけ・番号も時刻もなくてもその要素自体を返す', () => {
    const entry = {};
    expect(pickLatestCommentEntry([entry])).toBe(entry);
  });

  it('[null] は null を返す', () => {
    expect(pickLatestCommentEntry([null])).toBeNull();
  });

  it('[undefined] は undefined を返す', () => {
    expect(pickLatestCommentEntry([undefined])).toBeUndefined();
  });
});

describe('pickLatestCommentEntry: commentNo の数値比較', () => {
  it('大きい番号が勝つ（順序に依存しない）', () => {
    const small = { commentNo: '2', capturedAt: 9999 };
    const large = { commentNo: '10', capturedAt: 1 };
    expect(pickLatestCommentEntry([small, large])).toBe(large);
    expect(pickLatestCommentEntry([large, small])).toBe(large);
  });

  it('文字列でも辞書順ではなく数値として比べる（"10" > "9"）', () => {
    const nine = { commentNo: '9', capturedAt: 100 };
    const ten = { commentNo: '10', capturedAt: 100 };
    expect(pickLatestCommentEntry([nine, ten])).toBe(ten);
    expect(pickLatestCommentEntry([ten, nine])).toBe(ten);
  });

  it('先行ゼロは数値として扱う（"007" は 7）', () => {
    const six = { commentNo: '6', capturedAt: 100 };
    const seven = { commentNo: '007', capturedAt: 100 };
    const eight = { commentNo: '008', capturedAt: 100 };
    expect(pickLatestCommentEntry([six, seven])).toBe(seven);
    expect(pickLatestCommentEntry([seven, eight])).toBe(eight);
  });

  it('"0" は有効な番号で、番号なしに勝つ', () => {
    const noNumber = { capturedAt: 9999 };
    const zero = { commentNo: '0', capturedAt: 1 };
    expect(pickLatestCommentEntry([noNumber, zero])).toBe(zero);
    expect(pickLatestCommentEntry([zero, noNumber])).toBe(zero);
  });

  it('巨大な番号文字列でも有限数として比べる', () => {
    const a = { commentNo: '999999999999999999999999', capturedAt: 100 };
    const b = { commentNo: '2', capturedAt: 100 };
    expect(pickLatestCommentEntry([b, a])).toBe(a);
    expect(pickLatestCommentEntry([a, b])).toBe(a);
  });

  it('最大安全整数付近の番号を比べる', () => {
    const a = { commentNo: '9007199254740991', capturedAt: 100 };
    const b = { commentNo: '9007199254740990', capturedAt: 100 };
    expect(pickLatestCommentEntry([b, a])).toBe(a);
    expect(pickLatestCommentEntry([a, b])).toBe(a);
  });

  it('多数の要素から最大の番号を選ぶ', () => {
    const list = Array.from({ length: 1000 }, (_, i) => ({
      commentNo: String(i + 1),
      capturedAt: 100,
    }));
    expect(pickLatestCommentEntry(list)).toBe(list[999]);
  });

  it('多数の要素が降順でも最大の番号（先頭）を選ぶ', () => {
    const list = Array.from({ length: 1000 }, (_, i) => ({
      commentNo: String(1000 - i),
      capturedAt: 100,
    }));
    expect(pickLatestCommentEntry(list)).toBe(list[0]);
  });
});

describe('pickLatestCommentEntry: commentNo の形式', () => {
  it('数値型の commentNo は文字列化されて有効になる', () => {
    const asString = { commentNo: '3', capturedAt: 100 };
    const asNumber = { commentNo: 42, capturedAt: 100 };
    expect(pickLatestCommentEntry([asString, asNumber])).toBe(asNumber);
  });

  it('数値型 0 は有効な番号になる', () => {
    const noNumber = { capturedAt: 9999 };
    const zero = { commentNo: 0, capturedAt: 1 };
    expect(pickLatestCommentEntry([noNumber, zero])).toBe(zero);
  });

  it('小数・負数・指数表記の数値は数字文字列ではないので番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const decimal = { commentNo: 1.5, capturedAt: 9999 };
    const negative = { commentNo: -5, capturedAt: 9999 };
    expect(pickLatestCommentEntry([numbered, decimal])).toBe(numbered);
    expect(pickLatestCommentEntry([decimal, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, negative])).toBe(numbered);
    expect(pickLatestCommentEntry([negative, numbered])).toBe(numbered);
  });

  it('前後の半角空白は trim されて有効になる', () => {
    const plain = { commentNo: '9', capturedAt: 100 };
    const padded = { commentNo: '  42  ', capturedAt: 100 };
    expect(pickLatestCommentEntry([plain, padded])).toBe(padded);
  });

  it('前後のタブ・改行は trim されて有効になる', () => {
    const plain = { commentNo: '9', capturedAt: 100 };
    const padded = { commentNo: '\t7\n', capturedAt: 200 };
    const bigger = { commentNo: '\t10\n', capturedAt: 100 };
    // 7 < 9 なので plain が残り、10 は 9 より大きいので勝つ
    expect(pickLatestCommentEntry([plain, padded])).toBe(plain);
    expect(pickLatestCommentEntry([plain, bigger])).toBe(bigger);
  });

  it('前後の全角スペースは trim されて有効になる', () => {
    const plain = { commentNo: '9', capturedAt: 100 };
    const padded = { commentNo: '　42　', capturedAt: 100 };
    expect(pickLatestCommentEntry([plain, padded])).toBe(padded);
  });

  it('空文字列の commentNo は番号なし扱い', () => {
    const empty = { commentNo: '', capturedAt: 9999 };
    const numbered = { commentNo: '1', capturedAt: 1 };
    expect(pickLatestCommentEntry([empty, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, empty])).toBe(numbered);
  });

  it('空白だけの commentNo は番号なし扱い', () => {
    const blank = { commentNo: '   ', capturedAt: 9999 };
    const numbered = { commentNo: '1', capturedAt: 1 };
    expect(pickLatestCommentEntry([blank, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, blank])).toBe(numbered);
  });

  it('null / undefined の commentNo は番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const withNull = { commentNo: null, capturedAt: 9999 };
    const withUndefined = { commentNo: undefined, capturedAt: 9999 };
    const missing = { capturedAt: 9999 };
    expect(pickLatestCommentEntry([withNull, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, withNull])).toBe(numbered);
    expect(pickLatestCommentEntry([withUndefined, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([missing, numbered])).toBe(numbered);
  });

  it('数字以外の文字列は番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    for (const bad of ['abc', '12a', 'a12', '1.2', '+12', '-12', '1e3', '0x10', '1 2', '1,000']) {
      const entry = { commentNo: bad, capturedAt: 9999 };
      expect(pickLatestCommentEntry([entry, numbered])).toBe(numbered);
      expect(pickLatestCommentEntry([numbered, entry])).toBe(numbered);
    }
  });

  it('真偽値の commentNo は番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const entry = { commentNo: true, capturedAt: 9999 };
    expect(pickLatestCommentEntry([entry, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, entry])).toBe(numbered);
  });

  it('全角数字は \\d に一致しないので番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const fullwidth = { commentNo: '１２３', capturedAt: 9999 };
    expect(pickLatestCommentEntry([fullwidth, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, fullwidth])).toBe(numbered);
  });

  it('アラビア数字（全角系）は番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const arabic = { commentNo: '١٢٣', capturedAt: 9999 };
    expect(pickLatestCommentEntry([arabic, numbered])).toBe(numbered);
  });

  it('絵文字を含む commentNo は番号なし扱い', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    for (const bad of ['😀', '😀5', '5😀', '🎉123']) {
      const entry = { commentNo: bad, capturedAt: 9999 };
      expect(pickLatestCommentEntry([entry, numbered])).toBe(numbered);
      expect(pickLatestCommentEntry([numbered, entry])).toBe(numbered);
    }
  });

  it('全角数字同士はどちらも番号なしなので capturedAt で決まる', () => {
    const older = { commentNo: '９９', capturedAt: 100 };
    const newer = { commentNo: '１', capturedAt: 200 };
    expect(pickLatestCommentEntry([older, newer])).toBe(newer);
    expect(pickLatestCommentEntry([newer, older])).toBe(newer);
  });
});

describe('pickLatestCommentEntry: 番号ありと番号なしの優先', () => {
  it('番号のある行は capturedAt が古くても番号なしに勝つ', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    const noNumber = { capturedAt: 999999999 };
    expect(pickLatestCommentEntry([noNumber, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, noNumber])).toBe(numbered);
  });

  it('番号なし同士の後に番号ありが現れるとそちらが勝つ', () => {
    const a = { capturedAt: 300 };
    const b = { capturedAt: 200 };
    const numbered = { commentNo: '5', capturedAt: 1 };
    expect(pickLatestCommentEntry([a, b, numbered])).toBe(numbered);
  });

  it('番号ありが先にあっても後の番号なしには負けない', () => {
    const numbered = { commentNo: '5', capturedAt: 1 };
    const a = { capturedAt: 300 };
    const b = { capturedAt: 400 };
    expect(pickLatestCommentEntry([numbered, a, b])).toBe(numbered);
  });
});

describe('pickLatestCommentEntry: 同番号・番号なし同士は capturedAt で決まる', () => {
  it('同番号なら capturedAt が大きい方が勝つ', () => {
    const older = { commentNo: '7', capturedAt: 100 };
    const newer = { commentNo: '7', capturedAt: 200 };
    expect(pickLatestCommentEntry([older, newer])).toBe(newer);
    expect(pickLatestCommentEntry([newer, older])).toBe(newer);
  });

  it('先行ゼロ違いの同値番号（"007" と "7"）も capturedAt で決まる', () => {
    const older = { commentNo: '007', capturedAt: 100 };
    const newer = { commentNo: '7', capturedAt: 200 };
    expect(pickLatestCommentEntry([older, newer])).toBe(newer);
    expect(pickLatestCommentEntry([newer, older])).toBe(newer);
  });

  it('同番号・同 capturedAt なら後ろの行が勝つ', () => {
    const first = { commentNo: '7', capturedAt: 100 };
    const second = { commentNo: '7', capturedAt: 100 };
    const third = { commentNo: '7', capturedAt: 100 };
    expect(pickLatestCommentEntry([first, second])).toBe(second);
    expect(pickLatestCommentEntry([first, second, third])).toBe(third);
  });

  it('同番号で capturedAt が小さい後続は勝てない', () => {
    const first = { commentNo: '7', capturedAt: 200 };
    const second = { commentNo: '7', capturedAt: 100 };
    const third = { commentNo: '7', capturedAt: 150 };
    expect(pickLatestCommentEntry([first, second, third])).toBe(first);
  });

  it('番号なし同士は capturedAt が大きい方が勝つ', () => {
    const older = { capturedAt: 100 };
    const newer = { capturedAt: 200 };
    expect(pickLatestCommentEntry([older, newer])).toBe(newer);
    expect(pickLatestCommentEntry([newer, older])).toBe(newer);
  });

  it('番号なし・同 capturedAt なら後ろの行が勝つ', () => {
    const first = { capturedAt: 100 };
    const second = { capturedAt: 100 };
    expect(pickLatestCommentEntry([first, second])).toBe(second);
  });

  it('番号なし・capturedAt 欠落同士は後ろの行が勝つ（どちらも 0 扱い）', () => {
    const first = {};
    const second = {};
    const third = {};
    expect(pickLatestCommentEntry([first, second])).toBe(second);
    expect(pickLatestCommentEntry([first, second, third])).toBe(third);
  });
});

describe('pickLatestCommentEntry: capturedAt の形式', () => {
  it('capturedAt が欠けている行は 0 扱いで、時刻のある行に負ける', () => {
    const missing = {};
    const timed = { capturedAt: 1 };
    expect(pickLatestCommentEntry([missing, timed])).toBe(timed);
    expect(pickLatestCommentEntry([timed, missing])).toBe(timed);
  });

  it('capturedAt が null / 空文字列 / false の行は 0 扱い', () => {
    const timed = { capturedAt: 1 };
    for (const value of [null, undefined, '', false]) {
      const entry = { capturedAt: value };
      expect(pickLatestCommentEntry([entry, timed])).toBe(timed);
      expect(pickLatestCommentEntry([timed, entry])).toBe(timed);
    }
  });

  it('capturedAt が 0 同士なら後ろの行が勝つ', () => {
    const first = { capturedAt: 0 };
    const second = { capturedAt: 0 };
    expect(pickLatestCommentEntry([first, second])).toBe(second);
  });

  it('負の capturedAt は 0 扱いの行に負ける', () => {
    const negative = { capturedAt: -100 };
    const zero = { capturedAt: 0 };
    expect(pickLatestCommentEntry([negative, zero])).toBe(zero);
    expect(pickLatestCommentEntry([zero, negative])).toBe(zero);
  });

  it('文字列の capturedAt は数値化されて比べられる', () => {
    const older = { capturedAt: 100 };
    const newerAsString = { capturedAt: '200' };
    expect(pickLatestCommentEntry([older, newerAsString])).toBe(newerAsString);
    expect(pickLatestCommentEntry([newerAsString, older])).toBe(newerAsString);
  });

  it('文字列の capturedAt が小さい場合は勝てない', () => {
    const newer = { capturedAt: 200 };
    const olderAsString = { capturedAt: '50' };
    expect(pickLatestCommentEntry([newer, olderAsString])).toBe(newer);
  });

  it('数値化できない文字列の capturedAt は NaN になり比べられない', () => {
    const timed = { capturedAt: 100 };
    const invalid = { capturedAt: 'syn-time' };
    // 後続の NaN は 100 以上ではないので先行が残る
    expect(pickLatestCommentEntry([timed, invalid])).toBe(timed);
    // 先行の NaN に対して 0 は NaN 以上ではないので先行が残る
    const zero = { capturedAt: 0 };
    expect(pickLatestCommentEntry([invalid, zero])).toBe(invalid);
  });

  it('絵文字・全角文字の capturedAt は数値化できず NaN になる', () => {
    const timed = { capturedAt: 100 };
    const emoji = { capturedAt: '😀' };
    const fullwidth = { capturedAt: '２００' };
    expect(pickLatestCommentEntry([timed, emoji])).toBe(timed);
    expect(pickLatestCommentEntry([timed, fullwidth])).toBe(timed);
  });

  it('巨大な capturedAt が勝つ', () => {
    const a = { capturedAt: Number.MAX_SAFE_INTEGER };
    const b = { capturedAt: 100 };
    expect(pickLatestCommentEntry([b, a])).toBe(a);
    expect(pickLatestCommentEntry([a, b])).toBe(a);
  });

  it('同番号なら文字列 capturedAt でも数値化して決まる', () => {
    const older = { commentNo: '3', capturedAt: '100' };
    const newer = { commentNo: '3', capturedAt: '200' };
    expect(pickLatestCommentEntry([older, newer])).toBe(newer);
    expect(pickLatestCommentEntry([newer, older])).toBe(newer);
  });
});

describe('pickLatestCommentEntry: 異常な要素を含む配列', () => {
  it('null 要素は番号なし・時刻 0 として扱われ、番号ありに負ける', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    expect(pickLatestCommentEntry([null, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, null])).toBe(numbered);
  });

  it('undefined 要素も番号なし・時刻 0 として扱われる', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    expect(pickLatestCommentEntry([undefined, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, undefined])).toBe(numbered);
  });

  it('null 要素同士は後ろが勝ち、結果は null になる', () => {
    expect(pickLatestCommentEntry([null, null])).toBeNull();
  });

  it('プリミティブ要素は番号なしとして扱われる', () => {
    const numbered = { commentNo: '1', capturedAt: 1 };
    expect(pickLatestCommentEntry(['syn', numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([numbered, 'syn'])).toBe(numbered);
    expect(pickLatestCommentEntry([123, numbered])).toBe(numbered);
    expect(pickLatestCommentEntry([true, numbered])).toBe(numbered);
  });

  it('番号なし要素だけなら capturedAt が最大のものが勝ち、同点は後ろが勝つ', () => {
    const a = { capturedAt: 100 };
    const b = { capturedAt: 300 };
    const c = { capturedAt: 300 };
    expect(pickLatestCommentEntry([a, b, c])).toBe(c);
    expect(pickLatestCommentEntry([c, b, a])).toBe(b);
  });

  it('入力配列自体は変更されない', () => {
    const a = { commentNo: '1', capturedAt: 100 };
    const b = { commentNo: '2', capturedAt: 100 };
    const list = [a, b];
    pickLatestCommentEntry(list);
    expect(list).toEqual([a, b]);
    expect(list[0]).toBe(a);
    expect(list[1]).toBe(b);
  });
});