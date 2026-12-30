/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { pickFaceSpot, placeFaces } from './charaDockCarry.js';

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

describe('PICK UP があるときの立ち位置', () => {
  const place = (box, pickup, covered = () => false) => placeFaces(box, FACES, { height: 900, covered }, pickup);
  const TOP = { ...BOX, top: 10, bottom: 300 };

  it('横が空いていれば、よける', () => {
    expect(place(TOP, { left: 0, right: 520, top: 310, bottom: 380 })).toEqual({ spot: 'right', under: false });
  });
  it('箱の幅いっぱいなら、PICK UP の下へ', () => {
    expect(place(TOP, { left: 0, right: 800, top: 310, bottom: 380 })).toEqual({ spot: 'center', under: true });
  });
  it('箱の上がふさがっていれば、箱の下へ', () => {
    expect(place(BOX, { left: 0, right: 800, top: 300, bottom: 390 })).toEqual({ spot: 'center', under: true });
  });
  it('下に入る所が無いとき・PICK UP が出ていないときは、今までどおり', () => {
    expect(place({ ...BOX, bottom: 880 }, { left: 0, right: 800, top: 300, bottom: 390 }).under).toBe(false);
    expect(place(TOP, { left: 0, right: 0, top: 0, bottom: 0 })).toEqual({ spot: 'center', under: false });
    expect(place(TOP, undefined)).toEqual({ spot: 'center', under: false });
  });
});
