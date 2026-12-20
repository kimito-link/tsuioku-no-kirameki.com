import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { VENUE_SCALE_CSS } from './venueScale.js';
import { VENUE_DOCK_LAYOUT_CSS } from '../extension/venueDockLayout.js';

describe('大きさを「小」にしてもコメントの縦スクロールバーが画面の外に出ない', () => {
  it('「小」(0.85) では箱の幅を広げない', () => {
    expect(VENUE_SCALE_CSS).toContain('width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)));');
  });
  it('どの大きさでも縦スクロールバーの場所を空け、コメントの所は縦にスクロールできる', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('scrollbar-gutter: stable;');
    expect(readFileSync('src/extension/venueBar.js', 'utf8')).toMatch(/\.nlsb-seats \{[^}]*overflow-y: auto;/);
  });
});
