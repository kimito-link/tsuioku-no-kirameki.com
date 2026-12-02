import { describe, it, expect } from 'vitest';
import {
  ytFullRefreshIntervalMs,
  YT_FULL_REFRESH_BASE_MS,
  YT_FULL_REFRESH_MAX_MS,
  YT_FULL_REFRESH_ROWS_PER_STEP,
} from './ytFullRefreshInterval.js';

describe('ytFullRefreshIntervalMs (extra) — 定数', () => {
  it('定数は固定値で、MAX は BASE の10倍', () => {
    expect(YT_FULL_REFRESH_BASE_MS).toBe(30_000);
    expect(YT_FULL_REFRESH_MAX_MS).toBe(300_000);
    expect(YT_FULL_REFRESH_ROWS_PER_STEP).toBe(5_000);
    expect(YT_FULL_REFRESH_MAX_MS).toBe(YT_FULL_REFRESH_BASE_MS * 10);
  });
});

describe('ytFullRefreshIntervalMs (extra) — 5000行以下の境界値', () => {
  it('負数・0・小さい値はすべて BASE', () => {
    expect(ytFullRefreshIntervalMs(-100_000)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(-5_001)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(-5_000)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(-1)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(-0)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(1)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(2)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(4_999)).toBe(30_000);
  });

  it('小数でも 5000 以下は BASE', () => {
    expect(ytFullRefreshIntervalMs(0.1)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(0.5)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(4_999.9)).toBe(30_000);
  });
});

describe('ytFullRefreshIntervalMs (extra) — 5000行を超えた直後の境界値', () => {
  it('5001行から比例計算が始まり、6ms刻みで増える', () => {
    expect(ytFullRefreshIntervalMs(5_001)).toBe(30_006);
    expect(ytFullRefreshIntervalMs(5_002)).toBe(30_012);
    expect(ytFullRefreshIntervalMs(5_010)).toBe(30_060);
    expect(ytFullRefreshIntervalMs(5_100)).toBe(30_600);
    expect(ytFullRefreshIntervalMs(6_000)).toBe(36_000);
    expect(ytFullRefreshIntervalMs(6_666)).toBe(39_996);
    expect(ytFullRefreshIntervalMs(6_667)).toBe(40_002);
    expect(ytFullRefreshIntervalMs(7_500)).toBe(45_000);
  });

  it('小数の行数は Math.round で丸められる', () => {
    expect(ytFullRefreshIntervalMs(5_000.1)).toBe(30_001);
    expect(ytFullRefreshIntervalMs(5_000.4)).toBe(30_002);
    expect(ytFullRefreshIntervalMs(5_000.5)).toBe(30_003);
    expect(ytFullRefreshIntervalMs(5_001.5)).toBe(30_009);
    expect(ytFullRefreshIntervalMs(7_500.5)).toBe(45_003);
    expect(ytFullRefreshIntervalMs(8_333)).toBe(49_998);
    expect(ytFullRefreshIntervalMs(8_334)).toBe(50_004);
    expect(ytFullRefreshIntervalMs(9_999)).toBe(59_994);
    expect(ytFullRefreshIntervalMs(10_000.4)).toBe(60_002);
  });

  it('比例区間の中間値', () => {
    expect(ytFullRefreshIntervalMs(10_001)).toBe(60_006);
    expect(ytFullRefreshIntervalMs(16_666)).toBe(99_996);
    expect(ytFullRefreshIntervalMs(16_667)).toBe(100_002);
    expect(ytFullRefreshIntervalMs(19_999)).toBe(119_994);
    expect(ytFullRefreshIntervalMs(20_000)).toBe(120_000);
    expect(ytFullRefreshIntervalMs(30_000)).toBe(180_000);
    expect(ytFullRefreshIntervalMs(33_333)).toBe(199_998);
    expect(ytFullRefreshIntervalMs(40_000)).toBe(240_000);
    expect(ytFullRefreshIntervalMs(45_000)).toBe(270_000);
  });

  it('返り値は常に整数', () => {
    expect(Number.isInteger(ytFullRefreshIntervalMs(5_001))).toBe(true);
    expect(Number.isInteger(ytFullRefreshIntervalMs(5_000.1))).toBe(true);
    expect(Number.isInteger(ytFullRefreshIntervalMs(12_345))).toBe(true);
    expect(ytFullRefreshIntervalMs(12_345)).toBe(74_070);
  });
});

describe('ytFullRefreshIntervalMs (extra) — 上限 300000 の境界値', () => {
  it('50000行でちょうど MAX に達する', () => {
    expect(ytFullRefreshIntervalMs(49_998)).toBe(299_988);
    expect(ytFullRefreshIntervalMs(49_999)).toBe(299_994);
    expect(ytFullRefreshIntervalMs(50_000)).toBe(300_000);
  });

  it('50001行以上はすべて MAX で頭打ち', () => {
    expect(ytFullRefreshIntervalMs(50_001)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(60_000)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(100_000)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(1_000_000)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(55_000_000)).toBe(300_000);
  });

  it('巨大な有限値でも MAX を超えない', () => {
    expect(ytFullRefreshIntervalMs(1e9)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(1e12)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(1e15)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(Number.MAX_SAFE_INTEGER)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(1e308)).toBe(300_000);
    expect(ytFullRefreshIntervalMs(Number.MAX_VALUE)).toBe(300_000);
  });
});

describe('ytFullRefreshIntervalMs (extra) — 非有限値 / 異常な入力', () => {
  it('Infinity / -Infinity は BASE', () => {
    expect(ytFullRefreshIntervalMs(Infinity)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(-Infinity)).toBe(30_000);
  });

  it('null / 引数なしは Number 変換で BASE', () => {
    expect(ytFullRefreshIntervalMs(null)).toBe(30_000);
    expect(ytFullRefreshIntervalMs()).toBe(30_000);
  });

  it('真偽値は Number 変換され BASE', () => {
    expect(ytFullRefreshIntervalMs(true)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(false)).toBe(30_000);
  });

  it('オブジェクト・配列は Number 変換の結果に従う', () => {
    expect(ytFullRefreshIntervalMs({})).toBe(30_000);
    expect(ytFullRefreshIntervalMs([])).toBe(30_000);
    expect(ytFullRefreshIntervalMs([10_000])).toBe(60_000);
    expect(ytFullRefreshIntervalMs([10_000, 20_000])).toBe(30_000);
    expect(ytFullRefreshIntervalMs({ valueOf: () => 10_000 })).toBe(60_000);
    expect(ytFullRefreshIntervalMs({ valueOf: () => 0 })).toBe(30_000);
  });

  it('BigInt は Number 変換される', () => {
    expect(ytFullRefreshIntervalMs(5_000n)).toBe(30_000);
    expect(ytFullRefreshIntervalMs(10_000n)).toBe(60_000);
    expect(ytFullRefreshIntervalMs(60_000n)).toBe(300_000);
  });

  it('Symbol は Number 変換で TypeError を投げる', () => {
    expect(() => ytFullRefreshIntervalMs(Symbol('rows'))).toThrow(TypeError);
  });
});

describe('ytFullRefreshIntervalMs (extra) — 文字列入力', () => {
  it('空文字・空白のみは 0 扱いで BASE', () => {
    expect(ytFullRefreshIntervalMs('')).toBe(30_000);
    expect(ytFullRefreshIntervalMs(' ')).toBe(30_000);
    expect(ytFullRefreshIntervalMs(' \t\n ')).toBe(30_000);
  });

  it('数値文字列はその数値として扱われる', () => {
    expect(ytFullRefreshIntervalMs('0')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('5000')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('5001')).toBe(30_006);
    expect(ytFullRefreshIntervalMs('10000')).toBe(60_000);
    expect(ytFullRefreshIntervalMs(' 10000 ')).toBe(60_000);
    expect(ytFullRefreshIntervalMs('1e4')).toBe(60_000);
    expect(ytFullRefreshIntervalMs('0x2710')).toBe(60_000);
    expect(ytFullRefreshIntervalMs('-100')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('Infinity')).toBe(30_000);
  });

  it('数値に変換できない文字列は BASE', () => {
    expect(ytFullRefreshIntervalMs('abc')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('10000行')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('10,000')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('NaN')).toBe(30_000);
  });

  it('全角文字・絵文字は NaN 扱いで BASE', () => {
    expect(ytFullRefreshIntervalMs('１００００')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('５００１')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('あいうえお')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('😀')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('😀10000')).toBe(30_000);
    expect(ytFullRefreshIntervalMs('１００００行')).toBe(30_000);
  });
});
