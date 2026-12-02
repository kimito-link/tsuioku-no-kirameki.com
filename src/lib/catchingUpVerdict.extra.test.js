import { describe, it, expect } from 'vitest';
import { isCatchingUp, anyCatchingUp } from './catchingUpVerdict.js';

describe('isCatchingUp (extra) — endedAt の境界値', () => {
  it('endedAt が 0 / NaN / true / 文字列なら終了済みとして false', () => {
    // != null を通過し、false でも '' でもない値はすべて「終了済み」
    expect(isCatchingUp({ endedAt: 0, recordedCount: 0, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: NaN, recordedCount: 0, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: true, recordedCount: 0, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: '2026-01-01T00:00:00.000Z', recordedCount: 0, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: ' ', recordedCount: 0, officialCount: 100 })).toBe(false);
  });

  it('endedAt が false / "" / null / undefined なら終了扱いせず通常判定する', () => {
    expect(isCatchingUp({ endedAt: false, recordedCount: 100, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: false, recordedCount: 50, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ endedAt: '', recordedCount: 100, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: '', recordedCount: 50, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ endedAt: null, recordedCount: 100, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ endedAt: undefined, recordedCount: 99, officialCount: 100 })).toBe(true);
  });

  it('終了済みなら公式・記録が壊れていても false が優先される', () => {
    expect(isCatchingUp({ endedAt: 1, recordedCount: 'x', officialCount: 'y' })).toBe(false);
    expect(isCatchingUp({ endedAt: 1 })).toBe(false);
  });
});

describe('isCatchingUp (extra) — 率の境界値', () => {
  it('100% 未満の端数・直前値は true、100% 超は false', () => {
    expect(isCatchingUp({ recordedCount: 99, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 99.9, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 999, officialCount: 1000 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 1, officialCount: 3 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100.1, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ recordedCount: 200, officialCount: 100 })).toBe(false);
    expect(isCatchingUp({ recordedCount: 101, officialCount: 100 })).toBe(false);
  });

  it('公式が小数でも通常判定する', () => {
    expect(isCatchingUp({ recordedCount: 0, officialCount: 0.5 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 0.5, officialCount: 0.5 })).toBe(false);
  });

  it('巨大な値でも比率で判定する', () => {
    expect(
      isCatchingUp({
        recordedCount: Number.MAX_SAFE_INTEGER,
        officialCount: Number.MAX_SAFE_INTEGER,
      }),
    ).toBe(false);
    expect(
      isCatchingUp({
        recordedCount: Number.MAX_SAFE_INTEGER - 1,
        officialCount: Number.MAX_SAFE_INTEGER,
      }),
    ).toBe(true);
    expect(isCatchingUp({ recordedCount: 1e308, officialCount: 1e308 })).toBe(false);
    expect(isCatchingUp({ recordedCount: 5e307, officialCount: 1e308 })).toBe(true);
  });
});

describe('isCatchingUp (extra) — 異常な件数', () => {
  it('公式が 0 以下・負数・NaN・±Infinity なら true', () => {
    expect(isCatchingUp({ recordedCount: 100, officialCount: -5 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100, officialCount: NaN })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100, officialCount: Infinity })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100, officialCount: -Infinity })).toBe(true);
  });

  it('記録が負数・NaN・Infinity なら true、-0 は 0 として true', () => {
    expect(isCatchingUp({ recordedCount: -1, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: -100, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: NaN, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: Infinity, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: -Infinity, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: -0, officialCount: 100 })).toBe(true);
  });

  it('null は Number(null)=0、undefined は NaN として扱われる', () => {
    // rec=null は 0件扱い → 率0%で true
    expect(isCatchingUp({ recordedCount: null, officialCount: 100 })).toBe(true);
    // off=null は 0扱い → 公式不明として true
    expect(isCatchingUp({ recordedCount: 100, officialCount: null })).toBe(true);
    expect(isCatchingUp({ recordedCount: undefined, officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100, officialCount: undefined })).toBe(true);
    expect(isCatchingUp({ recordedCount: null, officialCount: null })).toBe(true);
  });
});

describe('isCatchingUp (extra) — 型変換される入力', () => {
  it('数値文字列は Number 変換されて判定される', () => {
    expect(isCatchingUp({ recordedCount: '50', officialCount: '100' })).toBe(true);
    expect(isCatchingUp({ recordedCount: '100', officialCount: '100' })).toBe(false);
    expect(isCatchingUp({ recordedCount: ' 100 ', officialCount: '100' })).toBe(false);
    // 空文字列は 0 に変換される
    expect(isCatchingUp({ recordedCount: '', officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: 100, officialCount: '' })).toBe(true);
  });

  it('boolean は 1 / 0 に変換される', () => {
    expect(isCatchingUp({ recordedCount: true, officialCount: true })).toBe(false);
    expect(isCatchingUp({ recordedCount: false, officialCount: true })).toBe(true);
    expect(isCatchingUp({ recordedCount: true, officialCount: false })).toBe(true);
  });

  it('配列は Number 変換される', () => {
    expect(isCatchingUp({ recordedCount: [], officialCount: 100 })).toBe(true);
    expect(isCatchingUp({ recordedCount: [100], officialCount: 100 })).toBe(false);
  });

  it('input 自体がオブジェクトでなくても throw せず true', () => {
    expect(isCatchingUp(undefined)).toBe(true);
    expect(isCatchingUp('x')).toBe(true);
    expect(isCatchingUp(42)).toBe(true);
    expect(isCatchingUp(true)).toBe(true);
    expect(isCatchingUp([])).toBe(true);
  });
});

describe('anyCatchingUp (extra)', () => {
  it('配列でない入力はすべて false', () => {
    expect(anyCatchingUp(undefined)).toBe(false);
    expect(anyCatchingUp('x')).toBe(false);
    expect(anyCatchingUp(123)).toBe(false);
    expect(anyCatchingUp({})).toBe(false);
    expect(anyCatchingUp({ recordedCount: 0, officialCount: 100 })).toBe(false);
    // 配列風オブジェクトも Array.isArray で false
    expect(anyCatchingUp({ 0: { recordedCount: 0, officialCount: 100 }, length: 1 })).toBe(false);
  });

  it('要素が null / undefined / false なら {} として扱われ true になる', () => {
    expect(anyCatchingUp([null])).toBe(true);
    expect(anyCatchingUp([undefined])).toBe(true);
    expect(anyCatchingUp([false])).toBe(true);
    expect(anyCatchingUp([{ recordedCount: 100, officialCount: 100 }, null])).toBe(true);
  });

  it('疎な配列の穴は some にスキップされる', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(anyCatchingUp([, { recordedCount: 100, officialCount: 100 }])).toBe(false);
    // eslint-disable-next-line no-sparse-arrays
    expect(anyCatchingUp([,])).toBe(false);
  });

  it('全部終了済みなら未完了でも false', () => {
    expect(
      anyCatchingUp([
        { endedAt: 1, recordedCount: 0, officialCount: 100 },
        { endedAt: 2, recordedCount: 0, officialCount: 100 },
      ]),
    ).toBe(false);
  });

  it('1件だけ 100% 未満・公式不明・記録異常のいずれかがあれば true', () => {
    expect(
      anyCatchingUp([
        { recordedCount: 100, officialCount: 100 },
        { recordedCount: 99, officialCount: 100 },
      ]),
    ).toBe(true);
    expect(
      anyCatchingUp([
        { recordedCount: 100, officialCount: 100 },
        { recordedCount: 100 },
      ]),
    ).toBe(true);
    expect(
      anyCatchingUp([
        { recordedCount: 100, officialCount: 100 },
        { recordedCount: 'x', officialCount: 100 },
      ]),
    ).toBe(true);
  });

  it('100% 以上だけの配列は false', () => {
    expect(
      anyCatchingUp([
        { recordedCount: 100, officialCount: 100 },
        { recordedCount: 200, officialCount: 100 },
      ]),
    ).toBe(false);
  });
});
