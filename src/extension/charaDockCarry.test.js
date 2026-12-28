/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { pickFaceSpot } from './charaDockCarry.js';

const FACES = { width: 212, height: 64 };
const BOX = { left: 0, right: 800, top: 400, bottom: 700 };
const pick = (box, covered) => pickFaceSpot(box, FACES, { height: 900, covered });

describe('3人の顔の立ち位置', () => {
  it('重なりが同じなら中央', () => {
    expect(pick(BOX, () => false)).toBe('center');
    expect(pick(BOX, () => true)).toBe('center');
  });
  it('中央にボタンがあれば、空いた所へ', () => {
    expect(pick(BOX, (x, y) => x > 300 && x < 500 && y < 400)).toBe('left');
    expect(pick(BOX, (x, y) => x < 500 && y < 400)).toBe('right');
  });
  it('箱が画面の上にあれば箱の下で選び、上下とも入らなければ決めない', () => {
    expect(pick({ ...BOX, top: 10 }, (x, y) => x > 300 && y > 700)).toBe('left');
    expect(pick({ ...BOX, top: 10, bottom: 890 }, () => false)).toBe('');
  });
});
