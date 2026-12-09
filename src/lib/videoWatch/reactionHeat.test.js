// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { applyReactionHeat, createReactionHeatStepper, reactionHeatCss, reactionHeatScore } from './reactionHeat.js';

describe('reactionHeat', () => {
  it('返信は いいね 3 つ分に数え、壊れた値は 0', () => {
    expect(reactionHeatScore({ likes: 4, replies: 2 })).toBe(10);
    expect(reactionHeatScore({ likes: -1, replies: NaN })).toBe(0);
    expect(reactionHeatScore(null)).toBe(0);
  });

  it('反応のある人が 4 人未満なら、反応があれば段 1 だけ', () => {
    const step = createReactionHeatStepper([0, 5, 100]);
    expect(step(0)).toBe(0);
    expect(step(5)).toBe(1);
    expect(step(100)).toBe(1);
  });

  it('画面に出ている人の数から段を決める(上位 20% が段 2・上位 5% が段 3)', () => {
    const scores = Array.from({ length: 20 }, (_, i) => i + 1); // 1..20
    const step = createReactionHeatStepper(scores);
    expect(step(1)).toBe(1);
    expect(step(15)).toBe(1);
    expect(step(16)).toBe(2);
    expect(step(19)).toBe(3);
    expect(step(20)).toBe(3);
  });

  it('全員が同じ数なら段 2・3 を作らない', () => {
    const step = createReactionHeatStepper([3, 3, 3, 3, 3]);
    expect(step(3)).toBe(1);
  });

  it('タイルに段と説明を付け、0 なら外す', () => {
    const el = document.createElement('div');
    el.setAttribute('title', 'りんく');
    applyReactionHeat(el, 3);
    expect(el.getAttribute('data-heat')).toBe('3');
    expect(el.getAttribute('title')).toBe('りんく / 反応がとても多い');
    applyReactionHeat(el, 3);
    expect(el.getAttribute('title')).toBe('りんく / 反応がとても多い');
    applyReactionHeat(el, 0);
    expect(el.hasAttribute('data-heat')).toBe(false);
  });

  it('CSS は枠だけ(ぼかし・影を使わない)', () => {
    const css = reactionHeatCss('#b');
    expect(css).toContain('#b .nl-story-userlane-cell[data-heat="3"] img');
    expect(css).not.toMatch(/blur|box-shadow|filter/);
  });
});
