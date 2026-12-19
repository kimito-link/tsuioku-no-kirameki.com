import { describe, expect, it } from 'vitest';
import { buildVenueWindowOptions, readVenueWindowGeometry, VENUE_WINDOW_DEFAULT } from './venueWindowGeometry.js';

describe('venueWindowGeometry', () => {
  it('覚えた形が無ければ今までの大きさで、位置は Chrome 任せ', () => {
    expect(buildVenueWindowOptions('u', null)).toEqual({ url: 'u', type: 'popup', ...VENUE_WINDOW_DEFAULT });
  });
  it('別のモニター(負の位置)も覚えた所に出す', () => {
    expect(buildVenueWindowOptions('u', { width: 800, height: 600, left: -1900, top: 40 })).toEqual({ url: 'u', type: 'popup', width: 800, height: 600, left: -1900, top: 40 });
  });
  it('壊れた値では開かない', () => {
    expect(buildVenueWindowOptions('u', { width: 10, height: 'x', left: 1e9, top: 0 })).toEqual({ url: 'u', type: 'popup', ...VENUE_WINDOW_DEFAULT });
  });
  it('今の窓の形を読む', () => {
    expect(readVenueWindowGeometry({ outerWidth: 900, outerHeight: 700, screenX: 2560, screenY: 10 })).toEqual({ width: 900, height: 700, left: 2560, top: 10 });
    expect(readVenueWindowGeometry({ outerWidth: 0, outerHeight: 0, screenX: 0, screenY: 0 })).toBeNull();
  });
});
