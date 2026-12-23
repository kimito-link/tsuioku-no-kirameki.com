import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { VENUE_DOCK_LAYOUT_CSS } from '../extension/venueDockLayout.js';
import { comeviewWindowPlacement } from './comeviewWindowPlacement.js';
import { VENUE_SCALE_CSS } from './venueScale.js';

const read = (p) => readFileSync(path.resolve(p), 'utf8');

describe('会場の下の段の見た目', () => {
  it('並べ替えでは会場の地を塗りつぶさない(動画の上の半透明は文字の後ろの暗い帯で読ませる・12/17 会議)', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).not.toContain('background: rgb(9 13 19 / 94%);');
  });
  it('「小」でも箱が窓より広くならず、縦スクロールバーの場所を空ける', () => {
    expect(VENUE_SCALE_CSS).toContain('width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)));');
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('scrollbar-gutter: stable;');
    const seats = read('src/extension/venueBar.js');
    expect(seats).toContain('overflow-y: auto;');
  });
});

describe('コメビュの別窓は会場の下の操作に重ねない', () => {
  it('元の窓の右上に寄せ、下の操作の段を空ける', () => {
    const p = comeviewWindowPlacement({ left: 0, top: 0, width: 1280, height: 760 });
    expect(p.width).toBe(400);
    expect(p.left).toBe(880);
    expect(p.top).toBe(0);
    expect(p.height).toBeLessThanOrEqual(760 - 190);
  });

  it('元の窓が取れなければ今までの大きさ', () => {
    expect(comeviewWindowPlacement(null)).toEqual({ width: 400, height: 640 });
  });

  it('ニコ生版と YouTube 版の受け口が同じ置き方を使う', () => {
    expect(read('extension/background.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
    expect(read('extension-youtube/src/background-nico-relay.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
  });
});

describe('顔の段の下の名前', () => {
  it('白い字・下線なし・暗い札・省略', async () => {
    const { VENUE_DOCK_LAYOUT_CSS: css } = await import('../extension/venueDockLayout.js');
    expect(css).toContain('.nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {');
    expect(css).toContain('color: #f2f6fb;');
    expect(css).toContain('text-decoration: none;');
    expect(css).toContain('background: rgb(9 13 19 / 92%);');
    expect(css).toContain('text-overflow: ellipsis;');
  });
});
