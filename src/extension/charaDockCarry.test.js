/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { pickFaceSpot } from './charaDockCarry.js';

const FACES = { width: 212, height: 64 };
const BOX = { left: 0, right: 536, top: 400, bottom: 700 };
const pick = (box, covered, over = {}) => pickFaceSpot(box, FACES, { height: 900, now: '', first: 'right', covered, ...over });

describe('3人の顔の立ち位置', () => {
  it('何にも重ならなければ、いつもの右上', () => {
    expect(pick(BOX, () => false)).toBe('right');
    expect(pick(BOX, () => false, { first: 'center' })).toBe('center');
  });
  it('狭い YouTube: 右上にチャット欄の「︙」と「×」があれば、箱の上の空いた所へ', () => {
    expect(pick(BOX, (x, y) => x > 440 && y > 340 && y < 390)).toBe('center');
  });
  it('どこも同じだけ重なるなら、今の所から動かない', () => {
    expect(pick(BOX, () => true, { now: 'left' })).toBe('left');
  });
  it('箱が画面の上にあれば箱の下で選び、上下とも入らなければ決めない', () => {
    expect(pick({ ...BOX, top: 10 }, (x, y) => x > 440 && y > 700)).toBe('center');
    expect(pick({ ...BOX, top: 10, bottom: 890 }, () => false)).toBe('');
  });
});
