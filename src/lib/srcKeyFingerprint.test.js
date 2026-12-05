import { describe, expect, it } from 'vitest';
import { srcCompareKey } from './srcKeyFingerprint.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';

describe('見た目の鍵に長い data: URL を入れない(2026-12-05)', () => {
  it('短い src・http(s) はそのまま', () => {
    expect(srcCompareKey('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(srcCompareKey('')).toBe('');
    expect(srcCompareKey(undefined)).toBe('');
  });
  it('SVG の顔は短い鍵になり、同じ顔は同じ鍵・違う顔は違う鍵', () => {
    const a = anonymousIdenticonDataUrl('a:1');
    const b = anonymousIdenticonDataUrl('a:2');
    expect(a.length).toBeGreaterThan(1000);
    expect(srcCompareKey(a).length).toBeLessThan(40);
    expect(srcCompareKey(a)).toBe(srcCompareKey(`${a}`));
    expect(srcCompareKey(a)).not.toBe(srcCompareKey(b));
  });
});
