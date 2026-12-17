import { describe, expect, it } from 'vitest';
import { VENUE_TEXT_BAND_ALPHA, VENUE_TEXT_BAND_CSS } from './venueTextBand.js';

const lum = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const over = (fg, bg, a) => fg.map((v, i) => v * a + bg[i] * (1 - a));
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('半透明の会場の文字の後ろの暗い帯', () => {
  it('地の濃さは変えない(動画が見える半透明のまま)', () => {
    expect(VENUE_TEXT_BAND_CSS).not.toMatch(/\.nlsb-seating\s*\{/);
  });
  it('見出し・名前・案内・数字の段・発言欄の後ろに帯を敷く', () => {
    for (const sel of ['.nlsb-title', '.nl-story-userlane-meta', '.nlsb-vgrid-feed', '.nlsb-seating > .nlsb-header', '.nlsb-seating > .nlsb-compose']) {
      expect(VENUE_TEXT_BAND_CSS).toContain(sel);
    }
  });
  it('真っ白な動画の上でも、帯の上の白い字は WCAG AA(4.5:1)以上', () => {
    const band = [9, 13, 19];
    const white = [255, 255, 255];
    const text = [242, 246, 251];
    for (const a of [VENUE_TEXT_BAND_ALPHA.label, VENUE_TEXT_BAND_ALPHA.bar]) {
      expect(ratio(text, over(band, white, a))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
