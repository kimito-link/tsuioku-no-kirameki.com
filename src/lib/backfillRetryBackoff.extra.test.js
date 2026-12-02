import { describe, expect, it, vi } from 'vitest';
import { calculateBackfillRetryDelayMs } from './backfillRetryBackoff.js';

// Expected outputs were measured by executing the existing exports with synthetic inputs.
describe('calculateBackfillRetryDelayMs: 欠損・不正な乱数・巨大値', () => {
  it.each([null, undefined, '', '１２', '😀', Infinity])('試行回数が不正なら初回として扱う (%#)', attempt => {
    expect(calculateBackfillRetryDelayMs(/** @type {any} */ (attempt), { rng: () => 0.5 })).toBe(500);
  });
  it.each([-1, 1, NaN, Infinity, '0.5', null, undefined])('乱数が範囲外か非数値なら待機0にする (%#)', value => {
    expect(calculateBackfillRetryDelayMs(2, /** @type {any} */ ({ rng: () => value }))).toBe(0);
  });
  it('小数の試行回数を切り下げる', () => {
    expect(calculateBackfillRetryDelayMs(2.9, { rng: () => 0.5 })).toBe(2000);
  });
  it('巨大な試行回数でも上限内の有限な待機時間を返す', () => {
    expect(calculateBackfillRetryDelayMs(Number.MAX_SAFE_INTEGER, { rng: () => 0.5 })).toBe(22500);
    expect(calculateBackfillRetryDelayMs(Number.MAX_SAFE_INTEGER, { base: Number.MAX_VALUE, cap: Number.MAX_VALUE, factor: Number.MAX_VALUE, rng: () => 0.5 })).toBe(8.988465674311579e307);
  });
  it('baseより小さなcapにも従う', () => {
    expect(calculateBackfillRetryDelayMs(100, { base: 100, cap: 3, factor: 2, rng: () => 0.5 })).toBe(1.5);
  });
  it('nullのオプションでは既定値と固定したMath.randomを使う', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    try { expect(calculateBackfillRetryDelayMs(1, /** @type {any} */ (null))).toBe(500); }
    finally { random.mockRestore(); }
  });
});
