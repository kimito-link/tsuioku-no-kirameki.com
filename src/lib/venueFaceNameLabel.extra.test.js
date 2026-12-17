import { describe, expect, it } from 'vitest';
import { VENUE_DOCK_LAYOUT_CSS } from '../extension/venueDockLayout.js';

describe('会場の顔の段の下の名前が読める', () => {
  it('白い字・下線なし・暗い札・札の幅で省略', () => {
    const css = VENUE_DOCK_LAYOUT_CSS;
    expect(css).toContain('.nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {');
    expect(css).toContain('color: #f2f6fb;');
    expect(css).toContain('text-decoration: none;');
    expect(css).toContain('background: rgb(9 13 19 / 92%);');
    expect(css).toContain('text-overflow: ellipsis;');
  });
  it('白っぽい字と暗い札の明るさの差は WCAG AA(4.5:1)以上', () => {
    const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const a = lum('#f2f6fb'); const b = lum('#090d13');
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
