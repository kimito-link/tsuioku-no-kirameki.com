import { describe, it, expect } from 'vitest';
import { pickCommentsForExport } from './pickCommentsForExport.js';

describe('pickCommentsForExport - storage 全件が最優先', () => {
  it('full が非空のとき mem が同一配信でも full を返す', () => {
    const full = [{ id: 'cmt-001', text: 'テストコメントＡ' }, { id: 'cmt-002', text: 'テストコメントＢ' }];
    const mem = [{ id: 'mem-001', text: '表示用コメント' }];
    const result = pickCommentsForExport(full, mem, true);
    expect(result).toBe(full);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('cmt-001');
  });

  it('full が非空のとき memMatchesLive が false でも full を返す', () => {
    const full = [{ id: 'cmt-010', text: '保存済みコメント' }];
    const mem = [{ id: 'mem-010', text: '表示用コメント' }];
    expect(pickCommentsForExport(full, mem, false)).toBe(full);
  });

  it('full が非空のとき memEntries が null でも full を返す', () => {
    const full = [{ id: 'cmt-020', text: '保存済み' }];
    expect(pickCommentsForExport(full, null, true)).toBe(full);
    expect(pickCommentsForExport(full, undefined, true)).toBe(full);
  });

  it('full が 1 件だけでも full を返す（境界値）', () => {
    const full = [{ id: 'cmt-030', text: '１件' }];
    const mem = [{ id: 'mem-030', text: '表示用' }, { id: 'mem-031', text: '表示用２' }];
    const result = pickCommentsForExport(full, mem, true);
    expect(result).toBe(full);
    expect(result).toHaveLength(1);
  });

  it('full が巨大な配列でもそのまま同じ参照を返す', () => {
    const full = Array.from({ length: 10000 }, (_, i) => ({ id: `cmt-${i}`, text: `コメント${i}` }));
    const mem = [{ id: 'mem-900', text: '表示用' }];
    const result = pickCommentsForExport(full, mem, true);
    expect(result).toBe(full);
    expect(result).toHaveLength(10000);
    expect(result[9999].id).toBe('cmt-9999');
  });

  it('full の要素が全角文字・絵文字でも内容を変えずに返す', () => {
    const full = [
      { id: 'cmt-040', text: '全角テスト　ＡＢＣ１２３' },
      { id: 'cmt-041', text: '絵文字テスト 🎉✨🔥' },
      { id: 'cmt-042', text: '空文字要素', extra: '' },
      { id: 'cmt-043', text: '' },
    ];
    const result = pickCommentsForExport(full, [], false);
    expect(result).toBe(full);
    expect(result[0].text).toBe('全角テスト　ＡＢＣ１２３');
    expect(result[1].text).toBe('絵文字テスト 🎉✨🔥');
    expect(result[3].text).toBe('');
  });

  it('full の要素が null / 数値 / 文字列でも配列であればそのまま返す', () => {
    const full = [null, 0, '', '文字列要素', undefined];
    const result = pickCommentsForExport(full, [{ id: 'mem-040' }], true);
    expect(result).toBe(full);
    expect(result).toHaveLength(5);
  });
});

describe('pickCommentsForExport - storage が空のときのフォールバック', () => {
  it('full が空配列で memMatchesLive が true かつ mem が非空なら mem を返す', () => {
    const full = [];
    const mem = [{ id: 'mem-100', text: 'フォールバック用' }];
    const result = pickCommentsForExport(full, mem, true);
    expect(result).toBe(mem);
    expect(result).not.toBe(full);
  });

  it('full が null で memMatchesLive が true かつ mem が非空なら mem を返す', () => {
    const mem = [{ id: 'mem-101', text: 'フォールバック用２' }];
    expect(pickCommentsForExport(null, mem, true)).toBe(mem);
  });

  it('full が undefined で memMatchesLive が true かつ mem が非空なら mem を返す', () => {
    const mem = [{ id: 'mem-102', text: 'フォールバック用３' }];
    expect(pickCommentsForExport(undefined, mem, true)).toBe(mem);
  });

  it('memMatchesLive が truthy な値（1 / 非空文字列 / オブジェクト / 配列）でもフォールバックする', () => {
    const mem = [{ id: 'mem-110', text: 'truthy テスト' }];
    expect(pickCommentsForExport([], mem, 1)).toBe(mem);
    expect(pickCommentsForExport([], mem, 'true')).toBe(mem);
    expect(pickCommentsForExport([], mem, 'yes')).toBe(mem);
    expect(pickCommentsForExport([], mem, {})).toBe(mem);
    expect(pickCommentsForExport([], mem, [])).toBe(mem);
  });

  it('mem が巨大な配列でもフォールバックで同じ参照を返す', () => {
    const mem = Array.from({ length: 5000 }, (_, i) => ({ id: `mem-${i}`, text: `表示${i}` }));
    const result = pickCommentsForExport([], mem, true);
    expect(result).toBe(mem);
    expect(result).toHaveLength(5000);
  });

  it('mem の要素が全角・絵文字・長文でもそのまま返す', () => {
    const longText = 'あ'.repeat(10000);
    const mem = [
      { id: 'mem-120', text: '全角　テスト' },
      { id: 'mem-121', text: '絵文字 😀😃😄' },
      { id: 'mem-122', text: longText },
    ];
    const result = pickCommentsForExport(null, mem, true);
    expect(result).toBe(mem);
    expect(result[2].text).toHaveLength(10000);
  });
});

describe('pickCommentsForExport - フォールバックしない条件', () => {
  it('full が空で memMatchesLive が false なら空配列を返す', () => {
    const full = [];
    const mem = [{ id: 'mem-200', text: '別配信の表示用' }];
    const result = pickCommentsForExport(full, mem, false);
    expect(result).toBe(full);
    expect(result).toEqual([]);
    expect(result).not.toBe(mem);
  });

  it('memMatchesLive が falsy な値（0 / 空文字 / null / undefined / NaN）ならフォールバックしない', () => {
    const mem = [{ id: 'mem-210', text: '表示用' }];
    for (const falsy of [false, 0, '', null, undefined, NaN]) {
      const result = pickCommentsForExport([], mem, falsy);
      expect(result).toEqual([]);
      expect(result).not.toBe(mem);
    }
  });

  it('memMatchesLive が未指定（引数省略）ならフォールバックしない', () => {
    const mem = [{ id: 'mem-220', text: '表示用' }];
    const result = pickCommentsForExport([], mem);
    expect(result).toEqual([]);
    expect(result).not.toBe(mem);
  });

  it('full が空で mem が空配列なら空配列を返す', () => {
    const full = [];
    const mem = [];
    const result = pickCommentsForExport(full, mem, true);
    expect(result).toBe(full);
    expect(result).toEqual([]);
    expect(result).not.toBe(mem);
  });

  it('full が空で mem が null / undefined なら空配列を返す', () => {
    expect(pickCommentsForExport([], null, true)).toEqual([]);
    expect(pickCommentsForExport([], undefined, true)).toEqual([]);
    expect(pickCommentsForExport(null, null, true)).toEqual([]);
    expect(pickCommentsForExport(undefined, undefined, true)).toEqual([]);
  });

  it('memEntries が配列でない（オブジェクト / 文字列 / 数値 / boolean）ときフォールバックしない', () => {
    expect(pickCommentsForExport([], { 0: { id: 'x' }, length: 1 }, true)).toEqual([]);
    expect(pickCommentsForExport([], 'mem-string', true)).toEqual([]);
    expect(pickCommentsForExport([], 123, true)).toEqual([]);
    expect(pickCommentsForExport([], true, true)).toEqual([]);
    expect(pickCommentsForExport([], 0, true)).toEqual([]);
  });

  it('memEntries が文字列で length があってもフォールバックしない', () => {
    const result = pickCommentsForExport([], 'abc', true);
    expect(result).toEqual([]);
    expect(Array.isArray(result)).toBe(true);
  });
});

describe('pickCommentsForExport - full が配列でない異常入力', () => {
  it('full が null のとき空配列を返す（mem が無効な場合）', () => {
    const result = pickCommentsForExport(null, [], true);
    expect(result).toEqual([]);
    expect(Array.isArray(result)).toBe(true);
  });

  it('full が undefined のとき空配列を返す', () => {
    expect(pickCommentsForExport(undefined, [], true)).toEqual([]);
    expect(pickCommentsForExport()).toEqual([]);
  });

  it('full がオブジェクトのとき空配列を返す', () => {
    expect(pickCommentsForExport({}, [], false)).toEqual([]);
    expect(pickCommentsForExport({ length: 3, 0: 'a', 1: 'b', 2: 'c' }, [], false)).toEqual([]);
  });

  it('full が文字列のとき空配列を返す（文字列を配列として扱わない）', () => {
    expect(pickCommentsForExport('full-string', [], false)).toEqual([]);
    expect(pickCommentsForExport('', [], false)).toEqual([]);
    expect(pickCommentsForExport('あいうえお🎉', [], false)).toEqual([]);
  });

  it('full が数値 / boolean / NaN のとき空配列を返す', () => {
    expect(pickCommentsForExport(0, [], false)).toEqual([]);
    expect(pickCommentsForExport(1, [], false)).toEqual([]);
    expect(pickCommentsForExport(999999, [], false)).toEqual([]);
    expect(pickCommentsForExport(true, [], false)).toEqual([]);
    expect(pickCommentsForExport(false, [], false)).toEqual([]);
    expect(pickCommentsForExport(NaN, [], false)).toEqual([]);
  });

  it('full が配列でないとき返り値は渡した値と同じ参照ではない', () => {
    const obj = { id: 'not-array' };
    const result = pickCommentsForExport(obj, [], false);
    expect(result).not.toBe(obj);
    expect(result).toEqual([]);
  });

  it('full が配列でないケース同士でも返り値は毎回新しい空配列', () => {
    const a = pickCommentsForExport(null, [], false);
    const b = pickCommentsForExport(null, [], false);
    expect(a).toEqual([]);
    expect(b).toEqual([]);
    expect(a).not.toBe(b);
  });
});

describe('pickCommentsForExport - 参照と不変性', () => {
  it('full が空配列のとき返り値はその空配列と同じ参照', () => {
    const full = [];
    expect(pickCommentsForExport(full, [], false)).toBe(full);
    expect(pickCommentsForExport(full, null, false)).toBe(full);
    expect(pickCommentsForExport(full, [{ id: 'mem-300' }], false)).toBe(full);
  });

  it('入力配列を変更しない', () => {
    const full = [{ id: 'cmt-300', text: '元のコメント' }];
    const mem = [{ id: 'mem-300', text: '表示用コメント' }];
    pickCommentsForExport(full, mem, true);
    expect(full).toEqual([{ id: 'cmt-300', text: '元のコメント' }]);
    expect(mem).toEqual([{ id: 'mem-300', text: '表示用コメント' }]);

    const emptyFull = [];
    const mem2 = [{ id: 'mem-301', text: '表示用２' }];
    pickCommentsForExport(emptyFull, mem2, true);
    expect(emptyFull).toEqual([]);
    expect(mem2).toEqual([{ id: 'mem-301', text: '表示用２' }]);
  });

  it('引数がすべて未指定でも例外なく空配列を返す', () => {
    expect(() => pickCommentsForExport()).not.toThrow();
    expect(pickCommentsForExport()).toEqual([]);
    expect(pickCommentsForExport(null)).toEqual([]);
    expect(pickCommentsForExport(undefined, undefined, undefined)).toEqual([]);
  });

  it('返り値は常に配列である', () => {
    const cases = [
      [null, null, false],
      [undefined, undefined, true],
      ['string', 'string', true],
      [123, 456, true],
      [{}, {}, true],
      [[], [], true],
      [[{ id: 'a' }], [{ id: 'b' }], false],
    ];
    for (const [f, m, flag] of cases) {
      expect(Array.isArray(pickCommentsForExport(f, m, flag))).toBe(true);
    }
  });
});