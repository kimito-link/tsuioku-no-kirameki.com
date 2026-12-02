/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { findScrollParent, isPageRootScrollParent, laneElLooksLikeVenue } from './virtualFaceLaneDom.js';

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
