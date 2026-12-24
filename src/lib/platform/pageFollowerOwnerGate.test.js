import { describe, it, expect } from 'vitest';
import { createPageFollowerOwnerGate } from './pageFollowerOwnerGate.js';

const s = (/** @type {number} */ count) => ({ count, rounded: false, source: 'page-count' });

describe('createPageFollowerOwnerGate', () => {
  it('ふつうに開いたページの数は受け取る', () => {
    expect(createPageFollowerOwnerGate().accept(s(10), 'alpha')).toEqual(s(10));
  });

  it('別の配信者へ移った直後、前の配信者の数のままなら受け取らず、変わったら受け取る', () => {
    const g = createPageFollowerOwnerGate();
    g.accept(s(1234), 'alpha');
    expect(g.accept(s(1234), 'bravo')).toBeNull();
    expect(g.accept(s(56), 'bravo')).toEqual(s(56));
    expect(g.accept(s(1234), 'bravo')).toEqual(s(1234));
  });

  it('同じ配信者なら同じ数を受け取る', () => {
    const g = createPageFollowerOwnerGate();
    g.accept(s(1234), 'alpha');
    expect(g.accept(s(1234), 'ALPHA')).toEqual(s(1234));
  });

  it('欄のそばの印が別の配信者を指していたら受け取らない', () => {
    const g = createPageFollowerOwnerGate();
    expect(g.accept(s(7), 'bravo', ['alpha'])).toBeNull();
    expect(g.accept(s(7), 'c:bravo', ['C:Bravo', ''])).toEqual(s(7));
  });
});
