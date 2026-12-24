import { describe, expect, it } from 'vitest';
import { appendLateLaneItems } from './venueLaneMirrorSupply.js';
import { isLaneMirrorStopped, LANE_MIRROR_WRITE_FLOOR_MS } from './laneMirrorWriteGate.js';

const p = (userId, title = userId) => ({ entry: { userId }, title });
const lanes = (o = {}) => ({ link: [], gift: [], ad: [], konta: [], tanu: [], ...o });
const names = (items) => items.map((it) => it.title);

describe('横の欄を閉じたあとの会場の段(2026-12-24)', () => {
  it('あとから来た人・贈った人が末尾に出る。先にいた人の段と順番は変わらない', () => {
    const out = appendLateLaneItems(
      lanes({ link: [p('2'), p('1')], gift: [p('1')], tanu: [p('a:x')] }),
      lanes({ link: [p('1'), p('2'), p('3')], gift: [p('1'), p('9')], ad: [p('', '広告の人')], konta: [p('a:x'), p('4')], tanu: [p('a:y')] }),
    );
    expect(names(out.link)).toEqual(['2', '1', '3']);
    expect(names(out.gift)).toEqual(['1', '9']);
    expect(names(out.ad)).toEqual(['広告の人']);
    expect(names(out.konta)).toEqual(['4']);
    expect(names(out.tanu)).toEqual(['a:x', 'a:y']);
  });

  it('横の欄が開いている間に書かれる鏡は、閉じた扱いにならない', () => {
    const now = 1_800_000_000_000;
    expect(isLaneMirrorStopped({ capturedAt: now - LANE_MIRROR_WRITE_FLOOR_MS }, now)).toBe(false);
    expect(isLaneMirrorStopped({ capturedAt: now - 180_000 }, now)).toBe(true);
  });
});
