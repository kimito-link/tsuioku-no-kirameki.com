/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import {
  reattachVenueOverlayHost,
  venueOverlayHostNeedsReattach,
} from './venueOverlayHost.js';

describe('venueOverlayHostNeedsReattach', () => {
  it('html または body の直下なら動かさない', () => {
    const root = document.createElement('div');
    document.documentElement.append(root);
    expect(venueOverlayHostNeedsReattach(root, document)).toBe(false);
    root.remove();
    document.body.append(root);
    expect(venueOverlayHostNeedsReattach(root, document)).toBe(false);
    root.remove();
  });

  it('映像列など、html/body 以外の下にいると戻す必要がある', () => {
    const col = document.createElement('div');
    const root = document.createElement('div');
    col.id = 'player-column';
    document.body.append(col);
    col.append(root);
    expect(venueOverlayHostNeedsReattach(root, document)).toBe(true);
    col.remove();
  });

  it('全画面の要素の中にいる間は戻さず、全画面が終わったら戻す', () => {
    const player = document.createElement('div');
    const root = document.createElement('div');
    document.body.append(player);
    player.append(root);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: player });
    expect(venueOverlayHostNeedsReattach(root, document)).toBe(false);
    Reflect.deleteProperty(document, 'fullscreenElement');
    expect(venueOverlayHostNeedsReattach(root, document)).toBe(true);
    player.remove();
  });

  it('根が無い・document が無ければ false', () => {
    expect(venueOverlayHostNeedsReattach(null, document)).toBe(false);
    expect(venueOverlayHostNeedsReattach(document.createElement('div'), null)).toBe(false);
  });
});

describe('reattachVenueOverlayHost', () => {
  it('映像列から html 直下へ移し、2回目は触らない', () => {
    const col = document.createElement('div');
    const root = document.createElement('div');
    root.id = 'nlsb-venue-root';
    document.body.append(col);
    col.append(root);
    expect(reattachVenueOverlayHost(root, document)).toBe(true);
    expect(root.parentElement).toBe(document.documentElement);
    expect(reattachVenueOverlayHost(root, document)).toBe(false);
    root.remove();
    col.remove();
  });
});
