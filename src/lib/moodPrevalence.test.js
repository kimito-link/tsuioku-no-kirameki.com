import { describe, expect, it } from 'vitest';
import { buildConfusion, correctCounts } from './moodPrevalence.js';

describe('moodPrevalence', () => {
  it('間違え方の表は行ごとに割合になる', () => {
    const c = buildConfusion([
      ['positive', 'positive'],
      ['positive', 'neutral'],
      ['negative', 'negative'],
      ['neutral', 'neutral'],
    ]);
    expect(c[0]).toEqual([0.5, 0, 0.5]);
    expect(c[1]).toEqual([0, 1, 0]);
    expect(c[2]).toEqual([0, 0, 1]);
  });

  it('赤の半分を灰と判定する癖があれば、判定の割合から本当の割合に戻す', () => {
    const c = [
      [0.5, 0, 0.5],
      [0, 1, 0],
      [0, 0, 1],
    ];
    // 本当は 赤40・青10・灰50 → 判定は 赤20・青10・灰70
    const fixed = correctCounts([20, 10, 70], c);
    expect(fixed[0]).toBeCloseTo(40);
    expect(fixed[1]).toBeCloseTo(10);
    expect(fixed[2]).toBeCloseTo(50);
  });

  it('解けない表では判定の件数をそのまま返す', () => {
    const c = [
      [0, 0, 1],
      [0, 0, 1],
      [0, 0, 1],
    ];
    expect(correctCounts([0, 0, 10], c)).toEqual([0, 0, 10]);
  });

  it('負になった分は0にして合計を保つ', () => {
    const c = [
      [0.9, 0, 0.1],
      [0, 0.9, 0.1],
      [0.1, 0.1, 0.8],
    ];
    const fixed = correctCounts([0, 5, 95], c);
    expect(Math.min(...fixed)).toBeGreaterThanOrEqual(0);
    expect(fixed[0] + fixed[1] + fixed[2]).toBeCloseTo(100);
  });
});
