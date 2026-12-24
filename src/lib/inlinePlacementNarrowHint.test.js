import { describe, expect, it } from 'vitest';
import { placementNarrowHint } from './inlinePlacementNarrowHint.js';

describe('placementNarrowHint', () => {
  it('横付きを選んだのに下に出ているときだけ、理由と直し方を出す', () => {
    const hint = placementNarrowHint('beside', 'below');
    expect(hint).toContain('1100px');
    expect(hint).toContain('広げる');
  });
  it('選んだとおりに出ているとき・ほかの位置・不明のときは出さない', () => {
    for (const [p, e] of [['beside', 'beside'], ['below', 'below'], ['floating', 'below'], ['beside', ''], ['', '']]) {
      expect(placementNarrowHint(p, e)).toBe('');
    }
  });
});
