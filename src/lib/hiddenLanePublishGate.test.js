import { describe, expect, it } from 'vitest';
import { createHiddenLanePublishGate } from './hiddenLanePublishGate.js';

describe('隠れた横の欄の作り直しの間引き', () => {
  it('材料が同じなら作り直さず、入れ物が入れ替われば作り直す', () => {
    const g = createHiddenLanePublishGate({ maxQuietMs: 10_000 });
    const rows = [1];
    expect(g.shouldRender(['lv1', rows], 0)).toBe(true);
    expect(g.shouldRender(['lv1', rows], 700)).toBe(false);
    expect(g.shouldRender(['lv1', [1]], 1400)).toBe(true);
    expect(g.shouldRender(['lv2', [1]], 1500)).toBe(true);
  });
  it('同じ材料でも10秒たてば保険で作り直す', () => {
    const g = createHiddenLanePublishGate({ maxQuietMs: 10_000 });
    const a = {};
    expect(g.shouldRender([a, 3], 0)).toBe(true);
    expect(g.shouldRender([a, 3], 9_999)).toBe(false);
    expect(g.shouldRender([a, 3], 10_000)).toBe(true);
  });
  it('数が変われば作り直す(確かめ済みの顔が増えたなど)', () => {
    const g = createHiddenLanePublishGate();
    const s = new Set();
    expect(g.shouldRender([s, s.size], 0)).toBe(true);
    s.add('1');
    expect(g.shouldRender([s, s.size], 100)).toBe(true);
  });
});
