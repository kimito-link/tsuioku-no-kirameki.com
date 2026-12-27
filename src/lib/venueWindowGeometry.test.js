import { describe, expect, it } from 'vitest';
import { buildVenueWindowOptions, isOutsideVenueWindow, isVenueWindowRescaled, PICKUP_WINDOW_SHAPE, readVenueWindowGeometry, VENUE_WINDOW_DEFAULT, VENUE_WINDOW_GRAB, venueWindowDragPosition, venueWindowPlacements } from './venueWindowGeometry.js';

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
  it('最大化した窓の下のタスクバーは外に数えない。となりのモニターは外', () => {
    const win = { screenX: -8, screenY: -8, outerWidth: 1936, outerHeight: 1048, screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1032, availLeft: 0, availTop: 0 } };
    expect(isOutsideVenueWindow({ x: 900, y: 1060 }, win)).toBe(false);
    expect(isOutsideVenueWindow({ x: 1930, y: 1060 }, win)).toBe(true);
    expect(isOutsideVenueWindow({ x: -300, y: 1060 }, win)).toBe(true);
    expect(isOutsideVenueWindow({ x: 900, y: 1100 }, win)).toBe(true);
  });
  it('横の欄(サイドパネル)の上は、窓の内側でも外に数える。ふちへ寄せただけなら数えない', () => {
    const win = { screenX: 0, screenY: 0, outerWidth: 1600, outerHeight: 900, innerWidth: 1200 };
    expect(isOutsideVenueWindow({ x: 1400, y: 300, pageX: 1400 }, win)).toBe(true);
    expect(isOutsideVenueWindow({ x: 1220, y: 300, pageX: 1220 }, win)).toBe(false);
    expect(isOutsideVenueWindow({ x: 700, y: 300, pageX: 700 }, win)).toBe(false);
    // 横の欄を左に置いているとき
    expect(isOutsideVenueWindow({ x: 200, y: 300, pageX: -200 }, win)).toBe(true);
  });
  it('離した点に置けないときの候補も、最後の1つを除いて全部その点の上', () => {
    const at = { x: -100, y: 1000 };
    const list = venueWindowPlacements(buildVenueWindowOptions('u', { width: 1000, height: 720 }, at), at);
    expect(list.at(-1)).toEqual({ url: 'u', type: 'popup', width: 1000, height: 720 });
    for (const w of list.slice(0, -1)) {
      expect(at.x).toBeGreaterThanOrEqual(w.left);
      expect(at.x).toBeLessThan(w.left + w.width);
      expect(at.y).toBeGreaterThanOrEqual(w.top);
      expect(at.y).toBeLessThan(w.top + w.height);
    }
  });
  it('窓ごと動かす位置はポインタの動いた分だけずれる', () => {
    expect(venueWindowDragPosition({ left: 100, top: 50, x: 300, y: 80 }, { x: 2300, y: 60 })).toEqual({ left: 2100, top: 30 });
  });
});

describe('PICK UP だけの別ウィンドウ', () => {
  it('横長の小さい窓も覚えた大きさで開く(会場の窓の下限では既定に戻ってしまう)', () => {
    const small = { width: 420, height: 160, left: 10, top: 20 };
    expect(buildVenueWindowOptions('u', small, null, PICKUP_WINDOW_SHAPE)).toMatchObject(small);
    expect(readVenueWindowGeometry({ outerWidth: 420, outerHeight: 160, screenX: 10, screenY: 20 }, PICKUP_WINDOW_SHAPE)).toEqual(small);
    expect(readVenueWindowGeometry({ outerWidth: 420, outerHeight: 160, screenX: 10, screenY: 20 })).toBeNull();
    expect(buildVenueWindowOptions('u', null, null, PICKUP_WINDOW_SHAPE)).toMatchObject({ width: PICKUP_WINDOW_SHAPE.width, height: PICKUP_WINDOW_SHAPE.height });
  });
  it('置けないときの候補で、小さい窓を大きくしない', () => {
    const at = { x: -100, y: 1000 };
    for (const w of venueWindowPlacements(buildVenueWindowOptions('u', { width: 420, height: 160 }, at, PICKUP_WINDOW_SHAPE), at)) {
      expect([w.width, w.height]).toEqual([420, 160]);
    }
  });
});

it('表示倍率で変わった大きさだけを見分ける(ふちを引いた・1〜2pxの丸めは対象外)', () => {
  const size = { width: 560, height: 220 };
  expect(isVenueWindowRescaled(size, { width: 840, height: 331 })).toBe(true); // 100%→150% の実測
  expect(isVenueWindowRescaled(size, { width: 373, height: 147 })).toBe(true); // 150%→100% の実測
  expect(isVenueWindowRescaled(size, { width: 562, height: 223 })).toBe(false);
  expect(isVenueWindowRescaled(size, { width: 840, height: 220 })).toBe(false);
});
