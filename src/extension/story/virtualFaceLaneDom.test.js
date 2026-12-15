/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { applyLaneWindowPadding, findScrollParent, isPageRootScrollParent, laneElLooksLikeVenue } from './virtualFaceLaneDom.js';

describe('仮想レーンのスクロール枠', () => {
  it('ページ根（documentElement / body）はスクロール枠にしない', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    expect(isPageRootScrollParent(document.documentElement)).toBe(true);
    expect(isPageRootScrollParent(document.body)).toBe(true);
    expect(findScrollParent(el)).toBe(null);
    document.body.removeChild(el);
  });

  it('会場の段の器の中だけ会場と見る', () => {
    const lane = document.createElement('div');
    expect(laneElLooksLikeVenue(lane)).toBe(false);
    const stack = document.createElement('div');
    stack.className = 'nlsb-venue-lane-stack';
    stack.appendChild(lane);
    document.body.appendChild(stack);
    expect(laneElLooksLikeVenue(lane)).toBe(true);
    document.body.removeChild(stack);
  });

  it('.nl-main があればそれをスクロール枠にする', () => {
    const main = document.createElement('div');
    main.className = 'nl-main';
    const el = document.createElement('div');
    main.appendChild(el);
    document.body.appendChild(main);
    expect(findScrollParent(el)).toBe(main);
    document.body.removeChild(main);
  });
});

describe('窓の中の見えない行の余白', () => {
  it('段が自分でスクロールする窓なら padding を使わない(箱が max-height を超えて伸びない)', () => {
    const lane = document.createElement('div');
    lane.className = 'nl-story-userlane nl-story-userlane--windowed';
    applyLaneWindowPadding(lane, 52, 1864);
    expect(lane.style.paddingTop).toBe('');
    expect(lane.style.paddingBottom).toBe('');
    expect(lane.style.getPropertyValue('--nl-vpad-top')).toBe('52px');
    expect(lane.style.getPropertyValue('--nl-vpad-bottom')).toBe('1864px');
  });

  it('窓でない段はこれまでどおり padding(外の枠がスクロールする)', () => {
    const lane = document.createElement('div');
    lane.className = 'nl-story-userlane';
    applyLaneWindowPadding(lane, 52, 434);
    expect(lane.style.paddingTop).toBe('52px');
    expect(lane.style.paddingBottom).toBe('434px');
    expect(lane.style.getPropertyValue('--nl-vpad-bottom')).toBe('');
    applyLaneWindowPadding(lane, 0, 0);
    expect(lane.style.paddingTop).toBe('');
    expect(lane.style.paddingBottom).toBe('');
  });
});
