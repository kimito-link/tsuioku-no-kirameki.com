// src/lib/nlMainScrollReveal.extra.test.js
// Synthetic fixtures only.
import { describe, it, expect } from 'vitest';
import { computeScrollDeltaToRevealInParent } from './nlMainScrollReveal.js';

const parent = { top: 0, bottom: 100 };

describe('computeScrollDeltaToRevealInParent: inside / default pad 12', () => {
  it('returns 0 when fully inside with margin', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 80 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 50, bottom: 50 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12, bottom: 88 })).toBe(0);
  });

  it('returns 0 for a zero-size element at the exact inner edges', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12, bottom: 12 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 88, bottom: 88 })).toBe(0);
  });
});

describe('computeScrollDeltaToRevealInParent: top boundary (pad 12)', () => {
  it('top 11 is just above the pad and returns -1', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11, bottom: 50 })).toBe(-1);
  });

  it('top 12 is exactly at the pad and does not scroll up', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12, bottom: 50 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12, bottom: 88 })).toBe(0);
  });

  it('top 12 with bottom 89 falls through to the bottom rule and returns 1', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12, bottom: 89 })).toBe(1);
  });

  it('top 13 stays 0 when the bottom is inside', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 13, bottom: 50 })).toBe(0);
  });

  it('top 0 returns -12 and a negative top returns deltaTop - pad', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 50 })).toBe(-12);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -1, bottom: 50 })).toBe(-13);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -100, bottom: -50 })).toBe(-112);
  });
});

describe('computeScrollDeltaToRevealInParent: bottom boundary (pad 12)', () => {
  it('bottom 88 is exactly at -pad and returns 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 88 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 87 })).toBe(0);
  });

  it('bottom 89 is just past -pad and returns 1', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 89 })).toBe(1);
  });

  it('bottom 100 returns 12 and bottom 101 returns 13', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 100 })).toBe(12);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 101 })).toBe(13);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 200 })).toBe(112);
  });
});

describe('computeScrollDeltaToRevealInParent: both sides overflow, top wins', () => {
  it('prefers the top rule when top and bottom both overflow', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 200 })).toBe(-12);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 5, bottom: 150 })).toBe(-7);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11, bottom: 89 })).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -10, bottom: 300 })).toBe(-22);
  });
});

describe('computeScrollDeltaToRevealInParent: non-zero parent origin', () => {
  it('uses deltas relative to parentRect, not absolute coordinates', () => {
    const p = { top: 100, bottom: 300 };
    expect(computeScrollDeltaToRevealInParent(p, { top: 111, bottom: 200 })).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(p, { top: 112, bottom: 200 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(p, { top: 150, bottom: 288 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(p, { top: 150, bottom: 289 })).toBe(1);
  });

  it('handles negative coordinates', () => {
    const p = { top: -200, bottom: -100 };
    expect(computeScrollDeltaToRevealInParent(p, { top: -210, bottom: -150 })).toBe(-22);
    expect(computeScrollDeltaToRevealInParent(p, { top: -180, bottom: -95 })).toBe(17);
    expect(computeScrollDeltaToRevealInParent(p, { top: -180, bottom: -120 })).toBe(0);
  });

  it('handles an inverted / zero-height parent as plain arithmetic', () => {
    const p = { top: 50, bottom: 50 };
    expect(computeScrollDeltaToRevealInParent(p, { top: 50, bottom: 50 })).toBe(-12);
    expect(computeScrollDeltaToRevealInParent(p, { top: 62, bottom: 38 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(p, { top: 62, bottom: 39 })).toBe(1);
  });
});

describe('computeScrollDeltaToRevealInParent: pad variations', () => {
  it('explicit undefined pad uses the default 12', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11, bottom: 50 }, undefined)).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 89 }, undefined)).toBe(1);
  });

  it('pad 0: only strictly outside scrolls, by the exact overflow', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 100 }, 0)).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -1, bottom: 50 }, 0)).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 10, bottom: 101 }, 0)).toBe(1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 10, bottom: 100 }, 0)).toBe(0);
  });

  it('negative pad shrinks the required margin', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 100 }, -5)).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -4, bottom: 104 }, -5)).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -6, bottom: 50 }, -5)).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 106 }, -5)).toBe(1);
  });

  it('large pad is applied literally', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 80 }, 100)).toBe(-80);
    // 上端分岐は deltaTop < pad のときだけ。150 は pad 100 以上なので下端側
    // (deltaBottom 60 + pad 100 = 160)。
    expect(computeScrollDeltaToRevealInParent(parent, { top: 150, bottom: 160 }, 100)).toBe(160);
  });

  it('fractional pad is applied literally', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11, bottom: 50 }, 11.5)).toBe(-0.5);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 89 }, 11.5)).toBe(0.5);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 88 }, 11.5)).toBe(0);
  });
});

describe('computeScrollDeltaToRevealInParent: decimals and huge values', () => {
  it('handles fractional coordinates', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11.5, bottom: 50 })).toBe(-0.5);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 88.5 })).toBe(0.5);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 12.25, bottom: 87.75 })).toBe(0);
  });

  it('handles huge values as plain arithmetic', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 1e15, bottom: 1e15 })).toBe(999999999999912);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -1e15, bottom: -1e15 })).toBe(-1000000000000012);
    expect(
      computeScrollDeltaToRevealInParent(
        { top: 1e15, bottom: 1e15 + 100 },
        { top: 1e15 + 20, bottom: 1e15 + 80 },
      ),
    ).toBe(0);
  });

  it('handles Infinity', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: Infinity, bottom: Infinity })).toBe(Infinity);
    expect(computeScrollDeltaToRevealInParent(parent, { top: -Infinity, bottom: 0 })).toBe(-Infinity);
  });

  it('NaN coordinates make both comparisons false and return 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: NaN, bottom: 50 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: NaN })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: NaN, bottom: NaN })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 89 }, NaN)).toBe(0);
  });
});

describe('computeScrollDeltaToRevealInParent: null / undefined rects throw (no guard)', () => {
  it('throws TypeError when parentRect is null or undefined', () => {
    expect(() => computeScrollDeltaToRevealInParent(null, { top: 0, bottom: 0 })).toThrow(TypeError);
    expect(() => computeScrollDeltaToRevealInParent(undefined, { top: 0, bottom: 0 })).toThrow(TypeError);
  });

  it('throws TypeError when elRect is null or undefined', () => {
    expect(() => computeScrollDeltaToRevealInParent(parent, null)).toThrow(TypeError);
    expect(() => computeScrollDeltaToRevealInParent(parent, undefined)).toThrow(TypeError);
  });

  it('throws TypeError with no arguments or both rects missing', () => {
    expect(() => computeScrollDeltaToRevealInParent()).toThrow(TypeError);
    expect(() => computeScrollDeltaToRevealInParent(undefined, undefined)).toThrow(TypeError);
    expect(() => computeScrollDeltaToRevealInParent(null, null)).toThrow(TypeError);
  });
});

describe('computeScrollDeltaToRevealInParent: missing / non-numeric fields coerce via subtraction', () => {
  it('missing properties give NaN deltas and return 0', () => {
    expect(computeScrollDeltaToRevealInParent({}, {})).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, {})).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: undefined, bottom: 50 })).toBe(0);
  });

  it('a non-object rect such as an empty string or emoji string does not throw and returns 0', () => {
    expect(computeScrollDeltaToRevealInParent('', { top: 20, bottom: 80 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, '')).toBe(0);
    expect(computeScrollDeltaToRevealInParent('😀', { top: 20, bottom: 80 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, '合成テキスト')).toBe(0);
  });

  it('null fields coerce to 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: null, bottom: 50 })).toBe(-12);
  });

  it('boolean fields coerce to 1 / 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: true, bottom: 50 })).toBe(-11);
    expect(computeScrollDeltaToRevealInParent(parent, { top: false, bottom: 50 })).toBe(-12);
  });

  it('numeric strings are coerced', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: '20', bottom: '89' })).toBe(1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: '11', bottom: '50' })).toBe(-1);
  });

  it('empty-string fields coerce to 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: '', bottom: 50 })).toBe(-12);
    // bottom '' は減算で 0。deltaBottom = -100 は -pad より小さく、上端も pad 内ではないので 0。
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: '' })).toBe(0);
  });

  it('full-width digits and emoji / text strings coerce to NaN and return 0 when the other side is inside', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: '１２', bottom: '５０' })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: '😀', bottom: 50 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: '合成', bottom: 50 })).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: '８９' })).toBe(0);
  });

  it('a text / emoji bottom still yields to a valid top overflow', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: '😀' })).toBe(-12);
  });
});

describe('computeScrollDeltaToRevealInParent: non-numeric pad coercion', () => {
  it('string pad is coerced numerically', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 11, bottom: 50 }, '12')).toBe(-1);
  });

  it('empty-string pad coerces to 0', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: -1, bottom: 50 }, '')).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 100 }, '')).toBe(0);
  });

  it('null pad is not the default: it coerces to 0 in comparisons and addition', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: -1, bottom: 50 }, null)).toBe(-1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 101 }, null)).toBe(1);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 0, bottom: 100 }, null)).toBe(0);
  });

  it('full-width / emoji pad coerces to NaN and returns 0 when both deltas are otherwise inside', () => {
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 80 }, '１２')).toBe(0);
    expect(computeScrollDeltaToRevealInParent(parent, { top: 20, bottom: 80 }, '😀')).toBe(0);
  });
});