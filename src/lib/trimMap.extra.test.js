import { describe, it, expect } from 'vitest';
import { trimMapToMax } from './trimMap.js';

describe('trimMapToMax (extra) — 戻り値と順序', () => {
  it('戻り値は常に undefined で、残った要素の値と順序は保持される', () => {
    const m = new Map([['c', 30], ['a', 10], ['b', 20], ['d', 40]]);
    expect(trimMapToMax(m, 2)).toBe(undefined);
    expect([...m.entries()]).toEqual([['b', 20], ['d', 40]]);
  });

  it('削除はキー順や値順ではなく挿入順（最古から）', () => {
    const m = new Map([[3, '三'], [1, '一'], [2, '二']]);
    trimMapToMax(m, 1);
    expect([...m.entries()]).toEqual([[2, '二']]);
  });

  it('重複キーで構築された Map は最後の値で 1 件として数える', () => {
    const m = new Map([['a', 1], ['a', 2], ['b', 3]]);
    expect(m.size).toBe(2);
    trimMapToMax(m, 1);
    expect([...m.entries()]).toEqual([['b', 3]]);
  });

  it('max がサイズより 1 だけ小さい境界では先頭 1 件だけ削除する', () => {
    const m = new Map([['a', 1], ['b', 2], ['c', 3]]);
    trimMapToMax(m, 2);
    expect([...m.keys()]).toEqual(['b', 'c']);
  });
});

describe('trimMapToMax (extra) — max の境界値・異常値', () => {
  it('負の max では全件削除され、反復が尽きてもエラーにならない', () => {
    const m1 = new Map([['a', 1], ['b', 2]]);
    trimMapToMax(m1, -1);
    expect(m1.size).toBe(0);

    const m2 = new Map([['a', 1], ['b', 2]]);
    trimMapToMax(m2, -100);
    expect(m2.size).toBe(0);
  });

  it('max = -0 は 0 と同じく全削除', () => {
    const m = new Map([['a', 1], ['b', 2]]);
    trimMapToMax(m, -0);
    expect(m.size).toBe(0);
  });

  it('小数の max は excess の回数だけ切り上げ方向に削除する', () => {
    const m1 = new Map([['a', 1], ['b', 2], ['c', 3], ['d', 4]]);
    trimMapToMax(m1, 2.5);
    expect([...m1.keys()]).toEqual(['c', 'd']);

    const m2 = new Map([['a', 1], ['b', 2], ['c', 3]]);
    trimMapToMax(m2, 2.9);
    expect([...m2.keys()]).toEqual(['b', 'c']);

    const m3 = new Map([['a', 1], ['b', 2]]);
    trimMapToMax(m3, 0.5);
    expect(m3.size).toBe(0);
  });

  it('max = NaN / undefined / 数値化できない文字列では何も削除しない', () => {
    for (const max of [NaN, undefined, 'abc', 'あ', '😀']) {
      const m = new Map([['a', 1], ['b', 2]]);
      trimMapToMax(m, max);
      expect([...m.keys()]).toEqual(['a', 'b']);
    }
  });

  it('max 省略（undefined）でも何も削除しない', () => {
    const m = new Map([['a', 1]]);
    trimMapToMax(m);
    expect(m.size).toBe(1);
  });

  it('max = Infinity / 巨大な数では何もしない', () => {
    for (const max of [Infinity, Number.MAX_SAFE_INTEGER, 1e100]) {
      const m = new Map([['a', 1], ['b', 2]]);
      trimMapToMax(m, max);
      expect(m.size).toBe(2);
    }
  });

  it('max = null / 空文字 / false は 0 扱いで全削除', () => {
    for (const max of [null, '', false]) {
      const m = new Map([['a', 1], ['b', 2]]);
      trimMapToMax(m, max);
      expect(m.size).toBe(0);
    }
    const empty = new Map();
    trimMapToMax(empty, null);
    expect(empty.size).toBe(0);
  });

  it('max が数値文字列や true の場合は数値化されて判定される', () => {
    const m1 = new Map([['a', 1], ['b', 2], ['c', 3], ['d', 4]]);
    trimMapToMax(m1, '2');
    expect([...m1.keys()]).toEqual(['c', 'd']);

    const m2 = new Map([['a', 1], ['b', 2], ['c', 3]]);
    trimMapToMax(m2, true);
    expect([...m2.keys()]).toEqual(['c']);
  });
});

describe('trimMapToMax (extra) — キーの種類', () => {
  it('null キーは key != null 判定でスキップされ、max 以下にならないことがある', () => {
    const m = new Map([[null, 1], ['a', 2], ['b', 3]]);
    trimMapToMax(m, 2);
    expect(m.size).toBe(3);
    expect([...m.keys()]).toEqual([null, 'a', 'b']);
  });

  it('undefined キーもスキップされる', () => {
    const m = new Map([[undefined, 1], ['a', 2], ['b', 3]]);
    trimMapToMax(m, 1);
    expect(m.size).toBe(2);
    expect([...m.keys()]).toEqual([undefined, 'b']);
  });

  it('null と undefined が先頭に並ぶと後続だけが削除対象になる', () => {
    const m = new Map([[null, 1], [undefined, 2], ['a', 3], ['b', 4]]);
    trimMapToMax(m, 1);
    expect(m.size).toBe(3);
    expect([...m.keys()]).toEqual([null, undefined, 'b']);
  });

  it('0 / false / 空文字 / NaN キーは null ではないので削除できる', () => {
    const m1 = new Map([[0, 1], [false, 2], ['', 3], ['d', 4]]);
    trimMapToMax(m1, 1);
    expect([...m1.keys()]).toEqual(['d']);

    const m2 = new Map([[NaN, 1], ['a', 2], ['b', 3]]);
    trimMapToMax(m2, 2);
    expect([...m2.keys()]).toEqual(['a', 'b']);
    expect(m2.has(NaN)).toBe(false);
  });

  it('空文字キー単体も max=0 で削除される', () => {
    const m = new Map([['', 1]]);
    trimMapToMax(m, 0);
    expect(m.size).toBe(0);
  });

  it('オブジェクトキーと Symbol キーは参照同一性で削除される', () => {
    const o1 = { id: '作り物1' };
    const o2 = { id: '作り物2' };
    const o3 = { id: '作り物3' };
    const m1 = new Map([[o1, 1], [o2, 2], [o3, 3]]);
    trimMapToMax(m1, 2);
    expect(m1.has(o1)).toBe(false);
    expect(m1.has(o2)).toBe(true);
    expect(m1.has(o3)).toBe(true);

    const sym = Symbol('作り物');
    const m2 = new Map([[sym, 1], ['a', 2]]);
    trimMapToMax(m2, 1);
    expect(m2.has(sym)).toBe(false);
    expect([...m2.keys()]).toEqual(['a']);
  });

  it('全角文字・絵文字キーは通常の文字列キーとして挿入順に削除される', () => {
    const m1 = new Map([['Ａ', 1], ['Ｂ', 2], ['Ｃ', 3]]);
    trimMapToMax(m1, 2);
    expect([...m1.entries()]).toEqual([['Ｂ', 2], ['Ｃ', 3]]);

    const m2 = new Map([['😀', 1], ['🎉', 2], ['あ', 3]]);
    trimMapToMax(m2, 1);
    expect([...m2.entries()]).toEqual([['あ', 3]]);
  });

  it('値が null / undefined / オブジェクトでもキー側だけで判定される', () => {
    const v = { text: '作り物の値' };
    const m = new Map([['a', null], ['b', undefined], ['c', v]]);
    trimMapToMax(m, 1);
    expect([...m.keys()]).toEqual(['c']);
    expect(m.get('c')).toBe(v);
  });
});

describe('trimMapToMax (extra) — 異常な map 引数と大量データ', () => {
  it('map が null / undefined だと TypeError', () => {
    expect(() => trimMapToMax(null, 5)).toThrow(TypeError);
    expect(() => trimMapToMax(undefined, 5)).toThrow(TypeError);
  });

  it('size や keys を持たないオブジェクト・文字列・WeakMap は TypeError', () => {
    expect(() => trimMapToMax({}, 5)).toThrow(TypeError);
    expect(() => trimMapToMax('abc', 1)).toThrow(TypeError);
    expect(() => trimMapToMax(new WeakMap(), 1)).toThrow(TypeError);
  });

  it('空 Map に max=0 / 負数でも何も起きない範囲では空のまま', () => {
    const m = new Map();
    trimMapToMax(m, 0);
    expect(m.size).toBe(0);
  });

  it('大量の要素でも先頭から excess 件だけを削除する', () => {
    const m = new Map();
    for (let i = 0; i < 10000; i++) m.set(i, i);
    trimMapToMax(m, 9990);
    expect(m.size).toBe(9990);
    expect(m.has(0)).toBe(false);
    expect(m.has(9)).toBe(false);
    expect(m.has(10)).toBe(true);
    expect(m.has(9999)).toBe(true);
  });

  it('trim 後に追加した要素は新しい挿入順として末尾になる', () => {
    const m = new Map([['a', 1], ['b', 2], ['c', 3]]);
    trimMapToMax(m, 2);
    m.set('a', 99);
    expect([...m.entries()]).toEqual([['b', 2], ['c', 3], ['a', 99]]);
    trimMapToMax(m, 2);
    expect([...m.entries()]).toEqual([['c', 3], ['a', 99]]);
  });
});
