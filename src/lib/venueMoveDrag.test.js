import { describe, expect, it } from 'vitest';
import { clampVenueMove, isVenueMoveStart, normalizeVenueMoveSaved } from './venueMoveDrag.js';

describe('会場を上の持ち手で動かす', () => {
  const view = { width: 1280, height: 680 };
  it('画面の中なら動かした分だけ動く', () => {
    const rect = { left: 38, top: 215, width: 1189, height: 449 };
    expect(clampVenueMove({ dx: 20, dy: -100 }, rect, { dx: 0, dy: 0 }, view)).toEqual({ dx: 20, dy: -100 });
  });
  it('画面の外へは出さない', () => {
    const rect = { left: 38, top: 215, width: 1189, height: 449 };
    const far = clampVenueMove({ dx: 5000, dy: 5000 }, rect, { dx: 0, dy: 0 }, view);
    expect(rect.left + far.dx + rect.width).toBeLessThanOrEqual(view.width - 4);
    expect(rect.top + far.dy + rect.height).toBeLessThanOrEqual(view.height - 4);
    const back = clampVenueMove({ dx: -5000, dy: -5000 }, rect, { dx: 0, dy: 0 }, view);
    expect(rect.left + back.dx).toBe(4);
    expect(rect.top + back.dy).toBe(4);
  });
  it('覚えた位置は数だけ読む', () => {
    expect(normalizeVenueMoveSaved({ dx: 10.4, dy: -3 })).toEqual({ dx: 10, dy: -3 });
    expect(normalizeVenueMoveSaved({ dx: 'x', dy: 1 })).toBeNull();
    expect(normalizeVenueMoveSaved(null)).toBeNull();
  });
});

/** @vitest-environment happy-dom */
describe('動かし始める場所', () => {
  it('持ち手からは始められる。顔・リンク・ボタンからは始めない', () => {
    document.body.innerHTML = '<div class="nlsb-toprow"><button class="nlsb-move-grip">⋮⋮</button><div class="nlsb-title">会場参加者</div><div class="nlsb-topbar"><div class="nlsb-topbar-list"><div class="nlsb-topbar-cell"><a href="#">名前</a></div></div></div></div>';
    const row = document.querySelector('.nlsb-toprow');
    expect(isVenueMoveStart(document.querySelector('.nlsb-move-grip'), row)).toBe(true);
    expect(isVenueMoveStart(document.querySelector('.nlsb-title'), row)).toBe(true);
    expect(isVenueMoveStart(document.querySelector('.nlsb-topbar-cell a'), row)).toBe(false);
    expect(isVenueMoveStart(document.querySelector('.nlsb-topbar-cell'), row)).toBe(false);
  });
});
