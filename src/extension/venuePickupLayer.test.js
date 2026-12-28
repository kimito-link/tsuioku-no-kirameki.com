// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { VENUE_PICKUP_CSS } from '../lib/venuePickupBanner.js';
import { createVenuePickupLayer } from './venuePickupLayer.js';

/** 会場の箱と観客の絵が入っている層(.nlsb-stage-layout)の重なり順。PICK UP はその後ろに並ぶ要素なので、同じ値なら前に出る */
const VENUE_LAYER_Z = 1;

const box = (el, left, top, width, height) => { el.getBoundingClientRect = () => new DOMRect(left, top, width, height); };

describe('会場と PICK UP の前後', () => {
  /** @type {HTMLElement} */ let root;
  /** @type {HTMLElement} */ let venue;
  /** @type {HTMLButtonElement} */ let toggle;
  /** @type {HTMLButtonElement} */ let bar;
  /** @type {ReturnType<typeof createVenuePickupLayer>} */ let layer;
  const z = () => Number(getComputedStyle(root).zIndex);

  beforeEach(() => {
    document.head.innerHTML = `<style>${VENUE_PICKUP_CSS}</style>`;
    document.body.innerHTML = '<div class="nlsb-root"><div class="nlsb-pickup"></div><div id="venue"></div></div>';
    root = document.querySelector('.nlsb-pickup');
    venue = document.getElementById('venue');
    toggle = document.createElement('button');
    bar = document.createElement('button');
    box(venue, 0, 300, 1000, 400);
    layer = createVenuePickupLayer(root, { toggle, bar, isOut: () => false, onChange: () => {} });
    layer.coverBy(venue);
  });

  it('後ろに回しても、箱の外では観客の絵より前にいる。切り抜きもしない', () => {
    box(root, 100, 50, 600, 80);
    toggle.click();
    expect(z()).toBeGreaterThanOrEqual(VENUE_LAYER_Z);
    expect(root.style.clipPath).toBe('');
    expect(bar.hidden).toBe(false);
  });

  it('箱に重なった所は切り抜き、動かしている間は会場全体の下に置く', () => {
    box(root, 100, 260, 600, 80);
    toggle.click();
    expect(root.style.clipPath).toContain('evenodd');
    layer.unclip();
    expect(root.style.clipPath).toBe('');
    expect(z()).toBeLessThan(VENUE_LAYER_Z);
    layer.sync();
    expect(root.style.clipPath).toContain('evenodd');
    bar.click();
    expect(root.style.clipPath).toBe('');
    expect(z()).toBe(6);
  });
});
