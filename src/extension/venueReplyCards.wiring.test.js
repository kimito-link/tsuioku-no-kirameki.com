// 2026-12-31: 会場の返信つきカードで「投稿者」の札が枠の外へ出て、名前が1文字分につぶれ、段の高さがばらばらだった。
//   見え方は tests/e2e/venue-reply-cards.spec.js が実際に測る。ここは、効いている指定が消えたらすぐ赤くする。
import { describe, expect, it } from 'vitest';
import { VENUE_BUBBLE_TEXT_CSS } from '../lib/venueBubbleText.js';
import { VENUE_VIDEO_GRID_CSS } from './venueVideoGrid.js';

const css = (VENUE_VIDEO_GRID_CSS + VENUE_BUBBLE_TEXT_CSS).replace(/\/\*[\s\S]*?\*\//g, '');
/** セレクタの末尾が合う規則の中身をつなげて返す @param {string} selector */
const rule = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, s]) => s.trim().endsWith(selector)).map(([, , body]) => body).join(';');

describe('会場の返信つきカード', () => {
  it('名前と札の行は折り返す', () => {
    expect(rule('.nlsb-vgrid-reply .nl-reply-author')).toMatch(/flex-wrap:\s*wrap/);
  });
  it('長い名前とハンドルは枠の幅で止まる', () => {
    expect(rule('.nl-reply-author__name')).toMatch(/max-width:\s*100%/);
    const handle = rule('.nl-reply-author__handle');
    for (const part of [/max-width:\s*100%/, /overflow:\s*hidden/, /text-overflow:\s*ellipsis/]) expect(handle).toMatch(part);
  });
  it('返信の本文を行数で切らず、枠の幅いっぱいに出す', () => {
    const body = rule('.nlsb-vgrid-reply-text');
    expect(body).toMatch(/display:\s*block/);
    expect(body).not.toMatch(/line-clamp|padding-left/);
  });
  it('同じ段のカードは高さをそろえる', () => {
    const lane = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => selector.includes('.nlsb-vgrid') && /display:\s*grid/.test(body) && /align-items/.test(body));
    expect(lane.length).toBeGreaterThan(0);
    for (const [, , body] of lane) expect(body).toMatch(/align-items:\s*stretch/);
    expect(rule('.nlsb-vgrid-bubble')).toMatch(/flex:\s*1 0 auto/);
  });
});
