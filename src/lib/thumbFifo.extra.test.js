import { describe, it, expect } from 'vitest';
import { thumbIdsToDropForFifo, MAX_THUMBS_PER_LIVE } from './thumbFifo.js';

const rows3 = () => [
  { id: 1, capturedAt: 10 },
  { id: 2, capturedAt: 20 },
  { id: 3, capturedAt: 30 },
];

describe('MAX_THUMBS_PER_LIVE (extra)', () => {
  it('500 で固定されている', () => {
    expect(MAX_THUMBS_PER_LIVE).toBe(500);
    expect(Number.isInteger(MAX_THUMBS_PER_LIVE)).toBe(true);
  });
});

describe('thumbIdsToDropForFifo (extra) — 空配列と件数の境界値', () => {
  it('空配列は maxKeep の値によらず削除なし', () => {
    expect(thumbIdsToDropForFifo([], 500)).toEqual([]);
    expect(thumbIdsToDropForFifo([], 0)).toEqual([]);
    expect(thumbIdsToDropForFifo([], -1)).toEqual([]);
    expect(thumbIdsToDropForFifo([], -Infinity)).toEqual([]);
  });

  it('件数ちょうど上限なら削除なし、1件超過で最古の1件だけ', () => {
    expect(thumbIdsToDropForFifo(rows3(), 3)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), 4)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), 2)).toEqual([1]);
  });

  it('maxKeep が 0 / 負数 / -Infinity なら全件が削除対象', () => {
    expect(thumbIdsToDropForFifo(rows3(), 0)).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), -0)).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), -1)).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), -0.5)).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), -Infinity)).toEqual([1, 2, 3]);
  });

  it('maxKeep が Infinity / 巨大値なら削除なし', () => {
    expect(thumbIdsToDropForFifo(rows3(), Infinity)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), Number.MAX_SAFE_INTEGER)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), Number.MAX_VALUE)).toEqual([]);
  });

  it('上限 500 の前後（500件 / 501件 / 502件）', () => {
    const make = (count) =>
      Array.from({ length: count }, (_, i) => ({ id: i + 1, capturedAt: i }));
    expect(thumbIdsToDropForFifo(make(500), MAX_THUMBS_PER_LIVE)).toEqual([]);
    expect(thumbIdsToDropForFifo(make(501), MAX_THUMBS_PER_LIVE)).toEqual([1]);
    expect(thumbIdsToDropForFifo(make(502), MAX_THUMBS_PER_LIVE)).toEqual([1, 2]);
  });

  it('大量件数でも先頭から順に返す（1000件・上限0）', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i, capturedAt: i }));
    const result = thumbIdsToDropForFifo(rows, 0);
    expect(result).toHaveLength(1000);
    expect(result[0]).toBe(0);
    expect(result[999]).toBe(999);
  });
});

describe('thumbIdsToDropForFifo (extra) — maxKeep が小数', () => {
  it('drop 件数は slice により切り捨てられる', () => {
    // 3 - 2.5 = 0.5 → slice(0, 0.5) は空
    expect(thumbIdsToDropForFifo(rows3(), 2.5)).toEqual([]);
    // 3 - 1.5 = 1.5 → 先頭1件
    expect(thumbIdsToDropForFifo(rows3(), 1.5)).toEqual([1]);
    // 3 - 0.5 = 2.5 → 先頭2件
    expect(thumbIdsToDropForFifo(rows3(), 0.5)).toEqual([1, 2]);
  });

  it('5件での小数境界', () => {
    const rows = [1, 2, 3, 4, 5].map((id) => ({ id, capturedAt: id }));
    // 5 - 2.9 = 2.1 → 先頭2件
    expect(thumbIdsToDropForFifo(rows, 2.9)).toEqual([1, 2]);
    // 5 - 4.9 = 0.1 → slice(0, 0.1) は空
    expect(thumbIdsToDropForFifo(rows, 4.9)).toEqual([]);
  });
});

describe('thumbIdsToDropForFifo (extra) — maxKeep の異常な型', () => {
  it('NaN / undefined / 省略時は削除なし（drop が NaN になり slice が空）', () => {
    expect(thumbIdsToDropForFifo(rows3(), NaN)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), undefined)).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3())).toEqual([]);
  });

  it('null / 空文字 / false は 0 扱いで全件削除', () => {
    expect(thumbIdsToDropForFifo(rows3(), null)).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), '')).toEqual([1, 2, 3]);
    expect(thumbIdsToDropForFifo(rows3(), false)).toEqual([1, 2, 3]);
  });

  it('数値文字列は数値として解釈され、前後空白も許容される', () => {
    expect(thumbIdsToDropForFifo(rows3(), '2')).toEqual([1]);
    expect(thumbIdsToDropForFifo(rows3(), '1')).toEqual([1, 2]);
    expect(thumbIdsToDropForFifo(rows3(), ' 2 ')).toEqual([1]);
  });

  it('数値にならない文字列・全角文字・絵文字は NaN 扱いで削除なし', () => {
    expect(thumbIdsToDropForFifo(rows3(), 'abc')).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), '２')).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), '２つ')).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), '🍣')).toEqual([]);
    expect(thumbIdsToDropForFifo(rows3(), {})).toEqual([]);
  });

  it('true は 1 扱い', () => {
    expect(thumbIdsToDropForFifo(rows3(), true)).toEqual([1, 2]);
  });

  it('配列は文字列化されて解釈される', () => {
    expect(thumbIdsToDropForFifo(rows3(), [2])).toEqual([1]);
    expect(thumbIdsToDropForFifo(rows3(), [])).toEqual([1, 2, 3]);
  });

  it('valueOf を持つオブジェクトはその値で判定される', () => {
    expect(thumbIdsToDropForFifo(rows3(), { valueOf: () => 2 })).toEqual([1]);
  });

  it('BigInt / Symbol の maxKeep は TypeError', () => {
    expect(() => thumbIdsToDropForFifo(rows3(), 2n)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo(rows3(), Symbol('2'))).toThrow(TypeError);
  });
});

describe('thumbIdsToDropForFifo (extra) — 第1引数の異常な入力', () => {
  it('null / undefined / 引数なしは length 参照で TypeError', () => {
    expect(() => thumbIdsToDropForFifo(null, 2)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo(undefined, 2)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo()).toThrow(TypeError);
  });

  it('文字列は上限以下なら削除なし、超過すると map がなく TypeError', () => {
    expect(thumbIdsToDropForFifo('', 500)).toEqual([]);
    expect(thumbIdsToDropForFifo('ab', 500)).toEqual([]);
    expect(() => thumbIdsToDropForFifo('abc', 2)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo('🍣🍣🍣', 2)).toThrow(TypeError);
  });

  it('数値・真偽値は上限判定を通過せず slice がなく TypeError', () => {
    expect(() => thumbIdsToDropForFifo(123, 1)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo(true, 1)).toThrow(TypeError);
  });

  it('length だけを持つオブジェクトは上限以下なら削除なし、超過すると TypeError', () => {
    expect(thumbIdsToDropForFifo({ length: 1 }, 500)).toEqual([]);
    expect(() => thumbIdsToDropForFifo({ length: 5 }, 2)).toThrow(TypeError);
  });
});

describe('thumbIdsToDropForFifo (extra) — 要素と id の扱い', () => {
  it('capturedAt は一切見ず、配列の並び順そのままで返す', () => {
    const rows = [
      { id: 1, capturedAt: 999 },
      { id: 2, capturedAt: 1 },
      { id: 3, capturedAt: 50 },
    ];
    expect(thumbIdsToDropForFifo(rows, 1)).toEqual([1, 2]);
  });

  it('capturedAt が欠落・NaN・文字列・絵文字でも id だけが返る', () => {
    const rows = [
      { id: 1 },
      { id: 2, capturedAt: NaN },
      { id: 3, capturedAt: '🍣' },
      { id: 4, capturedAt: 'あ' },
    ];
    expect(thumbIdsToDropForFifo(rows, 2)).toEqual([1, 2]);
  });

  it('id は型を問わずそのまま返る（全角文字・絵文字・0・負数・巨大値）', () => {
    const rows = [
      { id: 'あ', capturedAt: 1 },
      { id: '🍣', capturedAt: 2 },
      { id: 0, capturedAt: 3 },
      { id: -1, capturedAt: 4 },
    ];
    expect(thumbIdsToDropForFifo(rows, 2)).toEqual(['あ', '🍣']);
    expect(
      thumbIdsToDropForFifo(
        [
          { id: Number.MAX_SAFE_INTEGER, capturedAt: 1 },
          { id: 2, capturedAt: 2 },
          { id: 3, capturedAt: 3 },
        ],
        2,
      ),
    ).toEqual([Number.MAX_SAFE_INTEGER]);
  });

  it('id が欠落した要素は undefined として返る', () => {
    const rows = [{ capturedAt: 1 }, { id: 2, capturedAt: 2 }, { id: 3, capturedAt: 3 }];
    expect(thumbIdsToDropForFifo(rows, 2)).toEqual([undefined]);
  });

  it('重複した id も重複したまま返る', () => {
    const rows = [
      { id: 7, capturedAt: 1 },
      { id: 7, capturedAt: 2 },
      { id: 7, capturedAt: 3 },
    ];
    expect(thumbIdsToDropForFifo(rows, 1)).toEqual([7, 7]);
  });

  it('削除範囲内の null / undefined 要素は TypeError、範囲外なら影響しない', () => {
    expect(() => thumbIdsToDropForFifo([null, { id: 2 }, { id: 3 }], 2)).toThrow(TypeError);
    expect(() => thumbIdsToDropForFifo([undefined, { id: 2 }], 1)).toThrow(TypeError);
    expect(thumbIdsToDropForFifo([{ id: 1 }, { id: 2 }, null], 2)).toEqual([1]);
  });

  it('疎な配列では削除範囲の穴は詰められず長さだけ残る', () => {
    const rows = new Array(3);
    rows[2] = { id: 3, capturedAt: 3 };
    const result = thumbIdsToDropForFifo(rows, 2);
    expect(result).toHaveLength(1);
    expect(0 in result).toBe(false);
  });

  it('元の配列を変更せず、凍結した配列でも動作する', () => {
    const rows = rows3();
    expect(thumbIdsToDropForFifo(rows, 1)).toEqual([1, 2]);
    expect(rows).toEqual(rows3());
    expect(rows).toHaveLength(3);

    const frozen = Object.freeze(rows3());
    expect(thumbIdsToDropForFifo(frozen, 1)).toEqual([1, 2]);
  });
});
