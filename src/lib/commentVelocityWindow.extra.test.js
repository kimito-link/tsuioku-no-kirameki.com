import { describe, expect, it, vi } from 'vitest';
import { countCommentsInWindowMs } from './commentVelocityWindow.js';

describe('countCommentsInWindowMs: 両端・欠損・大量の合成データ', () => {
  it('窓の開始と現在は含み、その直前と未来は含めない', () => {
    const entries = Object.freeze([8999, 9000, 10000, 10001].map(capturedAt => Object.freeze({ capturedAt })));
    expect(countCommentsInWindowMs(entries, 10000, 1000)).toBe(2);
    expect(entries.map(e => e.capturedAt)).toEqual([8999, 9000, 10000, 10001]);
  });
  it.each([null, undefined, {}, 'bad', []])('配列が無いか空なら0件 (%#)', entries => {
    expect(countCommentsInWindowMs(/** @type {any} */ (entries), 10000, 1000)).toBe(0);
  });
  it.each([0, -1])('非正の窓幅 %s では数えない', width => {
    expect(countCommentsInWindowMs([{ capturedAt: 10000 }], 10000, width)).toBe(0);
  });
  it('不正な行・非数値の時刻・非有限の時刻を窓内の行として数えない', () => {
    const entries = [null, undefined, {}, false, { capturedAt: '10000' }, { capturedAt: NaN }, { capturedAt: Infinity }, { capturedAt: 10000 }];
    expect(countCommentsInWindowMs(/** @type {any} */ (entries), 10000, 1000)).toBe(1);
  });
  it.each([undefined, NaN, Infinity, '10000'])('現在時刻が非有限・非数値なら固定した時計を使う (%#)', now => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(10000);
    try {
      expect(countCommentsInWindowMs([{ capturedAt: 9000 }, { capturedAt: 10000 }, { capturedAt: 10001 }], /** @type {any} */ (now), 1000)).toBe(2);
      expect(clock).toHaveBeenCalledOnce();
    } finally { clock.mockRestore(); }
  });
  it('5万行でも境界の1件を落とさず、入力の順番を変えない', () => {
    const entries = Array.from({ length: 50_000 }, (_, capturedAt) => ({ capturedAt }));
    expect(countCommentsInWindowMs(entries, 49999, 1000)).toBe(1001);
    expect(entries[0]).toEqual({ capturedAt: 0 });
    expect(entries.at(-1)).toEqual({ capturedAt: 49999 });
  });
  it('巨大な窓でも未来の行は含めない', () => {
    expect(countCommentsInWindowMs([1, 5000, 10000, 10001].map(capturedAt => ({ capturedAt })), 10000, Number.MAX_SAFE_INTEGER)).toBe(3);
  });
});
