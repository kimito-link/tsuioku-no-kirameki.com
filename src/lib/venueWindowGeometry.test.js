import { describe, expect, it } from 'vitest';
import { buildVenueWindowOptions, isOutsideVenueWindow, readVenueWindowGeometry, VENUE_WINDOW_DEFAULT, VENUE_WINDOW_GRAB, venueWindowDragPosition } from './venueWindowGeometry.js';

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

describe('窓の外で離した場所に開く・窓ごと動かす', () => {
  it('離した点の下に持ち手が来る位置に開き、大きさは覚えた形のまま', () => {
    const o = buildVenueWindowOptions('u', { width: 900, height: 600, left: 10, top: 10 }, { x: 2500, y: 300 });
    expect(o).toMatchObject({ width: 900, height: 600, left: 2500 - VENUE_WINDOW_GRAB.x, top: 300 - VENUE_WINDOW_GRAB.y });
  });
  it('左のモニター(マイナスの座標)にも開ける', () => {
    const o = buildVenueWindowOptions('u', null, { x: -1500, y: 200 });
    expect(o.left).toBe(-1500 - VENUE_WINDOW_GRAB.x);
  });
  it('離した点が無いときは覚えた位置', () => {
    expect(buildVenueWindowOptions('u', { width: 900, height: 600, left: 10, top: 20 }, null)).toMatchObject({ left: 10, top: 20 });
  });
  it('窓の外かどうか', () => {
    const win = { screenX: 0, screenY: 0, outerWidth: 1920, outerHeight: 1080 };
    expect(isOutsideVenueWindow({ x: 2000, y: 100 }, win)).toBe(true);
    expect(isOutsideVenueWindow({ x: -5, y: 100 }, win)).toBe(true);
    expect(isOutsideVenueWindow({ x: 500, y: 500 }, win)).toBe(false);
    expect(isOutsideVenueWindow({ x: NaN, y: 1 }, win)).toBe(false);
  });
  it('窓ごと動かす位置はポインタの動いた分だけずれる', () => {
    expect(venueWindowDragPosition({ left: 100, top: 50, x: 300, y: 80 }, { x: 2300, y: 60 })).toEqual({ left: 2100, top: 30 });
  });
});
