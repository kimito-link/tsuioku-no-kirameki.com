import { describe, it, expect } from 'vitest';
import { seatingBackdropPlan } from './venueSeatingBackdrop.js';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

describe('seatingBackdropPlan', () => {
  it('席の箱がまるごと映像の上なら、今までどおり薄いまま', () => {
    expect(seatingBackdropPlan(box(0, 500, 1000, 900), box(0, 0, 1000, 950))).toEqual({ solid: false, hole: null });
  });
  it('映像が上にあり、席の箱の下がページの文字(狭い窓の YouTube 動画ページ)なら全部濃くする', () => {
    expect(seatingBackdropPlan(box(20, 640, 495, 1160), box(8, 180, 505, 460))).toEqual({ solid: true, hole: null });
  });
  it('席の箱の上半分だけ映像に重なるなら、重なる所は薄いまま(穴)・残りを濃くする', () => {
    expect(seatingBackdropPlan(box(100, 400, 1500, 900), box(0, 0, 1100, 620))).toEqual({
      solid: true,
      hole: { left: 0, top: 0, right: 1000, bottom: 220 },
    });
  });
  it('映像が見つからないページは全部濃くする', () => {
    expect(seatingBackdropPlan(box(0, 400, 1000, 800), null)).toEqual({ solid: true, hole: null });
  });
  it('席の箱がまだ無い・大きさ0なら何もしない', () => {
    expect(seatingBackdropPlan(null, box(0, 0, 10, 10))).toEqual({ solid: false, hole: null });
    expect(seatingBackdropPlan(box(0, 0, 0, 0), null)).toEqual({ solid: false, hole: null });
  });
});
