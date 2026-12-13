import { describe, expect, it } from 'vitest';
import {
  findVenueOverlaps,
  resolveVenueBoxMaxHeightPx,
  resolveVenueFit,
  venueBoxMaxHeightCss,
  VENUE_FIT_CSS
} from './venueFit.js';

describe('resolveVenueFit', () => {
  it('狭い窓・低い窓は詰めた形、広くて高い窓はそのまま', () => {
    expect(resolveVenueFit({ width: 580, height: 1100 })).toBe('compact'); // 横の欄を開いたツイキャス(りんくのスクショ)
    expect(resolveVenueFit({ width: 1280, height: 600 })).toBe('compact');
    expect(resolveVenueFit({ width: 800, height: 900 })).toBe('compact');
    expect(resolveVenueFit({ width: 1280, height: 800 })).toBe('roomy');
    expect(resolveVenueFit({ width: 1920, height: 1080 })).toBe('roomy');
  });
  it('CSS のしきい値と同じ数を使う', () => {
    expect(VENUE_FIT_CSS).toContain('(width <= 800px) or (height <= 720px)');
  });
});

describe('会場の箱の高さ', () => {
  it('高い窓は 48vh のまま(映像を守る決まり)', () => {
    expect(resolveVenueBoxMaxHeightPx(1080)).toBeCloseTo(518.4);
    expect(resolveVenueBoxMaxHeightPx(1000)).toBeCloseTo(480);
  });
  it('低い窓は 460px の床、とても低い窓は窓の 66% まで', () => {
    expect(resolveVenueBoxMaxHeightPx(800)).toBe(460); // Twitch 実ページで席が見えなかった高さ
    expect(resolveVenueBoxMaxHeightPx(600)).toBeCloseTo(396);
  });
  it('CSS の式も同じ決まり', () => {
    expect(venueBoxMaxHeightCss()).toBe('max(48vh, min(460px, 66vh))');
  });
});

describe('findVenueOverlaps', () => {
  const box = (name, x, y, width, height) => ({ name, rect: { x, y, width, height } });
  it('重なった組だけ返す', () => {
    const out = findVenueOverlaps([box('a', 0, 0, 100, 50), box('b', 90, 10, 50, 20), box('c', 200, 0, 10, 10)]);
    expect(out).toEqual([{ a: 'a', b: 'b', overlapPx: 200 }]);
  });
  it('接しているだけ・大きさ0は重なりではない', () => {
    expect(findVenueOverlaps([box('a', 0, 0, 100, 50), box('b', 100, 0, 50, 50), box('c', 10, 10, 0, 0)])).toEqual([]);
  });
});
