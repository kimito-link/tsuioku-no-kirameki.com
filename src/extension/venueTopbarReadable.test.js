import { describe, expect, it } from 'vitest';
import { VENUE_DOCK_LAYOUT_CSS as css } from './venueDockLayout.js';

describe("会場の上の固定の文字", () => {
  it('「場の空気」と今の空気は縮めず、長い話題だけを省略する', () => {
    const labels = css.split("  .nlsb-seating[data-controls='wide'] .nlsb-bar .nlsb-atm > :is(.nlsb-atm-slim__tag, .nlsb-atm__temp) {")[1] || '';
    expect(labels.split('}')[0]).toContain('flex: 0 0 auto;');
    const voice = css.split("  .nlsb-seating[data-controls='wide'] .nlsb-bar .nlsb-atm > .nlsb-atm-slim__voice {")[1] || '';
    expect(voice.split('}')[0]).toContain('min-width: 0;');
    const thermo = css.split('  .nlsb-bar .nlsb-atm__thermo {')[1] || '';
    expect(thermo.split('}')[0]).toContain('flex: 0 1 120px;');
  });
});
