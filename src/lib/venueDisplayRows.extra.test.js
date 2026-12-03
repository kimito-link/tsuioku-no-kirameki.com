import { describe, it, expect } from 'vitest';
import { resolveDisplayRows } from './venueDisplayRows.js';

describe('resolveDisplayRows - incoming が非空なら採用し lastGood も更新する', () => {
  it('通常の非空 incoming をそのまま採用し usedFallback は false', () => {
    const incoming = [{ id: 'syn-row-1', label: '合成席A' }];
    const lastGood = [{ id: 'syn-old-1', label: '合成旧席' }];
    const result = resolveDisplayRows(incoming, lastGood);
    expect(result.rows).toEqual([{ id: 'syn-row-1', label: '合成席A' }]);
    expect(result.nextLastGood).toEqual([{ id: 'syn-row-1', label: '合成席A' }]);
    expect(result.usedFallback).toBe(false);
  });

  it('返り値の rows と nextLastGood は incoming と同じ参照である', () => {
    const incoming = [{ id: 'syn-row-1' }, { id: 'syn-row-2' }];
    const result = resolveDisplayRows(incoming, []);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.rows).toBe(result.nextLastGood);
  });

  it('lastGood が非空でも incoming が非空なら incoming が優先される', () => {
    const incoming = [{ id: 'syn-new' }];
    const lastGood = [{ id: 'syn-prev-1' }, { id: 'syn-prev-2' }];
    const result = resolveDisplayRows(incoming, lastGood);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.usedFallback).toBe(false);
  });

  it('lastGood が非配列でも incoming が非空なら採用される', () => {
    const incoming = [{ id: 'syn-row-1' }];
    for (const lastGood of [null, undefined, '', 'syn-text', 0, 42, true, {}, { length: 1 }]) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toBe(incoming);
      expect(result.nextLastGood).toBe(incoming);
      expect(result.usedFallback).toBe(false);
    }
  });

  it('引数を省略しても incoming があれば採用される（lastGood は空扱い）', () => {
    const incoming = [{ id: 'syn-only' }];
    const result = resolveDisplayRows(incoming);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.usedFallback).toBe(false);
  });

  it('要素が falsy でも長さがあれば非空として採用される', () => {
    for (const incoming of [[null], [undefined], [0], [false], [''], [NaN]]) {
      const result = resolveDisplayRows(incoming, [{ id: 'syn-prev' }]);
      expect(result.rows).toBe(incoming);
      expect(result.nextLastGood).toBe(incoming);
      expect(result.usedFallback).toBe(false);
      expect(result.rows.length).toBe(1);
    }
  });

  it('疎な配列（穴だけ）でも length > 0 なら採用される', () => {
    const incoming = new Array(3);
    const result = resolveDisplayRows(incoming, [{ id: 'syn-prev' }]);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.rows.length).toBe(3);
    expect(result.usedFallback).toBe(false);
  });

  it('入れ子の配列や文字列だけの配列も中身を調べず採用される', () => {
    const incoming = [[1, 2], ['syn-a', 'syn-b'], []];
    const result = resolveDisplayRows(incoming, []);
    expect(result.rows).toBe(incoming);
    expect(result.rows).toEqual([[1, 2], ['syn-a', 'syn-b'], []]);
  });

  it('凍結された incoming でも例外なく同じ参照が返る', () => {
    const incoming = Object.freeze([{ id: 'syn-frozen' }]);
    const result = resolveDisplayRows(incoming, []);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.usedFallback).toBe(false);
  });

  it('入力配列やその要素を書き換えない', () => {
    const row = { id: 'syn-row-1', label: '合成ラベル' };
    const incoming = [row];
    const lastGood = [{ id: 'syn-prev' }];
    resolveDisplayRows(incoming, lastGood);
    expect(incoming).toEqual([{ id: 'syn-row-1', label: '合成ラベル' }]);
    expect(incoming[0]).toBe(row);
    expect(lastGood).toEqual([{ id: 'syn-prev' }]);
  });

  it('返り値は rows / nextLastGood / usedFallback の3キーだけを持つ', () => {
    const result = resolveDisplayRows([{ id: 'syn-row-1' }], []);
    expect(Object.keys(result).sort()).toEqual(['nextLastGood', 'rows', 'usedFallback']);
  });
});

describe('resolveDisplayRows - incoming が空・非配列で lastGood が非空なら前回保持', () => {
  it('incoming が空配列なら lastGood を保持し usedFallback は true', () => {
    const lastGood = [{ id: 'syn-prev-1' }, { id: 'syn-prev-2' }];
    const result = resolveDisplayRows([], lastGood);
    expect(result.rows).toEqual([{ id: 'syn-prev-1' }, { id: 'syn-prev-2' }]);
    expect(result.usedFallback).toBe(true);
  });

  it('フォールバック時の rows と nextLastGood は lastGood と同じ参照である', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    const result = resolveDisplayRows([], lastGood);
    expect(result.rows).toBe(lastGood);
    expect(result.nextLastGood).toBe(lastGood);
    expect(result.rows).toBe(result.nextLastGood);
  });

  it('incoming が null / undefined でも lastGood を保持する', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    for (const incoming of [null, undefined]) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toBe(lastGood);
      expect(result.nextLastGood).toBe(lastGood);
      expect(result.usedFallback).toBe(true);
    }
  });

  it('incoming を省略した場合も lastGood を保持する', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    const result = resolveDisplayRows(undefined, lastGood);
    expect(result.rows).toBe(lastGood);
    expect(result.usedFallback).toBe(true);
  });

  it('incoming が非配列（文字列・数値・真偽値・オブジェクト）なら lastGood を保持する', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    const nonArrays = [
      '',
      'syn-text',
      '合成文字列',
      0,
      1,
      -1,
      NaN,
      Infinity,
      true,
      false,
      {},
      { length: 2, 0: { id: 'syn-a' }, 1: { id: 'syn-b' } },
      { rows: [{ id: 'syn-a' }] },
    ];
    for (const incoming of nonArrays) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toBe(lastGood);
      expect(result.nextLastGood).toBe(lastGood);
      expect(result.usedFallback).toBe(true);
    }
  });

  it('incoming が関数・Symbol・BigInt でも非配列として lastGood を保持する', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    for (const incoming of [() => [{ id: 'syn-a' }], Symbol('syn'), 10n]) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toBe(lastGood);
      expect(result.usedFallback).toBe(true);
    }
  });

  it('フォールバック時に incoming の空配列や lastGood を書き換えない', () => {
    const incoming = [];
    const lastGood = [{ id: 'syn-prev-1', label: '合成旧ラベル' }];
    const result = resolveDisplayRows(incoming, lastGood);
    expect(result.rows).not.toBe(incoming);
    expect(incoming).toEqual([]);
    expect(lastGood).toEqual([{ id: 'syn-prev-1', label: '合成旧ラベル' }]);
  });

  it('凍結された lastGood でも例外なく同じ参照で保持される', () => {
    const lastGood = Object.freeze([{ id: 'syn-prev-frozen' }]);
    const result = resolveDisplayRows([], lastGood);
    expect(result.rows).toBe(lastGood);
    expect(result.nextLastGood).toBe(lastGood);
    expect(result.usedFallback).toBe(true);
  });
});

describe('resolveDisplayRows - 両方とも空・非配列なら空を返す', () => {
  it('両方とも空配列なら空で usedFallback は false', () => {
    const result = resolveDisplayRows([], []);
    expect(result.rows).toEqual([]);
    expect(result.nextLastGood).toEqual([]);
    expect(result.usedFallback).toBe(false);
  });

  it('両方とも空の場合、rows と nextLastGood は入力と異なる新しい配列で互いにも異なる', () => {
    const incoming = [];
    const lastGood = [];
    const result = resolveDisplayRows(incoming, lastGood);
    expect(result.rows).not.toBe(incoming);
    expect(result.rows).not.toBe(lastGood);
    expect(result.nextLastGood).not.toBe(incoming);
    expect(result.nextLastGood).not.toBe(lastGood);
    expect(result.rows).not.toBe(result.nextLastGood);
  });

  it('呼び出しごとに新しい空配列が返る', () => {
    const a = resolveDisplayRows([], []);
    const b = resolveDisplayRows([], []);
    expect(a.rows).not.toBe(b.rows);
    expect(a.nextLastGood).not.toBe(b.nextLastGood);
    expect(a.rows).toEqual([]);
    expect(b.rows).toEqual([]);
  });

  it('両方とも null / undefined / 省略でも空で usedFallback は false', () => {
    for (const [incoming, lastGood] of [
      [null, null],
      [undefined, undefined],
      [null, undefined],
      [undefined, null],
    ]) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toEqual([]);
      expect(result.nextLastGood).toEqual([]);
      expect(result.usedFallback).toBe(false);
    }
    const noArgs = resolveDisplayRows();
    expect(noArgs.rows).toEqual([]);
    expect(noArgs.nextLastGood).toEqual([]);
    expect(noArgs.usedFallback).toBe(false);
  });

  it('incoming が空で lastGood が非配列（文字列・数値・オブジェクト等）なら空を返す', () => {
    for (const lastGood of ['', 'syn-text', 0, 42, true, false, NaN, {}, { length: 3 }, null, undefined]) {
      const result = resolveDisplayRows([], lastGood);
      expect(result.rows).toEqual([]);
      expect(result.nextLastGood).toEqual([]);
      expect(result.usedFallback).toBe(false);
    }
  });

  it('incoming が非配列で lastGood が空配列でも空を返す', () => {
    for (const incoming of ['', 'syn', 0, -0, true, {}, { length: 1 }, null, undefined]) {
      const result = resolveDisplayRows(incoming, []);
      expect(result.rows).toEqual([]);
      expect(result.nextLastGood).toEqual([]);
      expect(result.usedFallback).toBe(false);
    }
  });
});

describe('resolveDisplayRows - 境界値・巨大な値・文字種', () => {
  it('要素1件が境界として採用され、要素0件はフォールバックになる', () => {
    const one = [{ id: 'syn-single' }];
    const kept = [{ id: 'syn-kept' }];
    expect(resolveDisplayRows(one, kept).rows).toBe(one);
    expect(resolveDisplayRows(one, kept).usedFallback).toBe(false);
    expect(resolveDisplayRows([], kept).rows).toBe(kept);
    expect(resolveDisplayRows([], kept).usedFallback).toBe(true);
  });

  it('巨大な incoming（100000件）でもそのまま同じ参照で採用される', () => {
    const incoming = Array.from({ length: 100000 }, (_, i) => ({ id: `syn-big-${i}` }));
    const result = resolveDisplayRows(incoming, [{ id: 'syn-prev' }]);
    expect(result.rows).toBe(incoming);
    expect(result.nextLastGood).toBe(incoming);
    expect(result.rows.length).toBe(100000);
    expect(result.rows[0]).toEqual({ id: 'syn-big-0' });
    expect(result.rows[99999]).toEqual({ id: 'syn-big-99999' });
    expect(result.usedFallback).toBe(false);
  });

  it('巨大な lastGood（100000件）でも incoming が空なら同じ参照で保持される', () => {
    const lastGood = Array.from({ length: 100000 }, (_, i) => ({ id: `syn-old-${i}` }));
    const result = resolveDisplayRows([], lastGood);
    expect(result.rows).toBe(lastGood);
    expect(result.nextLastGood).toBe(lastGood);
    expect(result.rows.length).toBe(100000);
    expect(result.usedFallback).toBe(true);
  });

  it('巨大な文字列を要素に含む incoming も中身を変えず採用される', () => {
    const longText = '合'.repeat(10000);
    const incoming = [{ id: 'syn-long', label: longText }];
    const result = resolveDisplayRows(incoming, []);
    expect(result.rows).toBe(incoming);
    expect(result.rows[0].label).toBe(longText);
    expect(result.rows[0].label.length).toBe(10000);
  });

  it('全角文字・半角カナ・絵文字を含む行もそのまま保持・採用される', () => {
    const incoming = [
      { id: 'syn-zenkaku', label: 'ゼンカク　モジ１２３' },
      { id: 'syn-emoji', label: '合成席 🎉✨🪑' },
      { id: 'syn-mixed', label: 'ｱｲｳｴｵ ABC 123 あいうえお' },
    ];
    const adopted = resolveDisplayRows(incoming, []);
    expect(adopted.rows).toBe(incoming);
    expect(adopted.rows).toEqual([
      { id: 'syn-zenkaku', label: 'ゼンカク　モジ１２３' },
      { id: 'syn-emoji', label: '合成席 🎉✨🪑' },
      { id: 'syn-mixed', label: 'ｱｲｳｴｵ ABC 123 あいうえお' },
    ]);
    const kept = resolveDisplayRows([], incoming);
    expect(kept.rows).toBe(incoming);
    expect(kept.usedFallback).toBe(true);
  });

  it('空文字列や空白だけの文字列は incoming としては非配列なので空扱いになる', () => {
    const lastGood = [{ id: 'syn-prev-1' }];
    for (const incoming of ['', ' ', '　', '\n\t']) {
      const result = resolveDisplayRows(incoming, lastGood);
      expect(result.rows).toBe(lastGood);
      expect(result.usedFallback).toBe(true);
    }
    expect(resolveDisplayRows('', '').rows).toEqual([]);
    expect(resolveDisplayRows('　', null).usedFallback).toBe(false);
  });

  it('連続呼び出しで nextLastGood を次回の lastGood に渡すと保持が続く', () => {
    const first = [{ id: 'syn-row-1', label: '合成席A' }];
    const step1 = resolveDisplayRows(first, []);
    expect(step1.nextLastGood).toBe(first);
    const step2 = resolveDisplayRows([], step1.nextLastGood);
    expect(step2.rows).toBe(first);
    expect(step2.usedFallback).toBe(true);
    const step3 = resolveDisplayRows(null, step2.nextLastGood);
    expect(step3.rows).toBe(first);
    expect(step3.nextLastGood).toBe(first);
    expect(step3.usedFallback).toBe(true);
    const fresh = [{ id: 'syn-row-2', label: '合成席B' }];
    const step4 = resolveDisplayRows(fresh, step3.nextLastGood);
    expect(step4.rows).toBe(fresh);
    expect(step4.nextLastGood).toBe(fresh);
    expect(step4.usedFallback).toBe(false);
  });

  it('lastGood を [] にリセットした後は空 incoming で前回を持ち越さない', () => {
    const first = [{ id: 'syn-row-1' }];
    const step1 = resolveDisplayRows(first, []);
    expect(step1.nextLastGood).toBe(first);
    const reset = resolveDisplayRows([], []);
    expect(reset.rows).toEqual([]);
    expect(reset.nextLastGood).toEqual([]);
    expect(reset.usedFallback).toBe(false);
  });
});