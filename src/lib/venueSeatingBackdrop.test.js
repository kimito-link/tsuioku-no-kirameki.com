import { describe, it, expect } from 'vitest';
import { seatingNeedsSolidBackdrop } from './venueSeatingBackdrop.js';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

describe('seatingNeedsSolidBackdrop', () => {
  it('席の箱が映像の下半分に重なっている(ニコ生などの放送ページ)なら薄いまま', () => {
    expect(seatingNeedsSolidBackdrop(box(0, 500, 1000, 900), box(0, 0, 1000, 950))).toBe(false);
  });
  it('映像が上にあり、席の箱の下がページの文字(YouTube 動画ページの狭い窓)なら濃くする', () => {
    expect(seatingNeedsSolidBackdrop(box(20, 640, 495, 1160), box(8, 180, 505, 460))).toBe(true);
  });
  it('映像が少しだけ重なる程度でも、半分未満なら濃くする', () => {
    expect(seatingNeedsSolidBackdrop(box(0, 400, 1000, 800), box(0, 0, 1000, 550))).toBe(true);
  });
  it('映像が見つからないページは濃くする', () => {
    expect(seatingNeedsSolidBackdrop(box(0, 400, 1000, 800), null)).toBe(true);
  });
  it('席の箱がまだ無い・大きさ0なら何もしない', () => {
    expect(seatingNeedsSolidBackdrop(null, box(0, 0, 10, 10))).toBe(false);
    expect(seatingNeedsSolidBackdrop(box(0, 0, 0, 0), null)).toBe(false);
  });
});
