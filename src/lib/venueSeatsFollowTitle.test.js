import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { appendLateLaneItems, laneMirrorMissesSeats } from './venueLaneMirrorSupply.js';
import { buildVenueSeatsDiagSnapshot } from './venueSeatsDiag.js';

const venueSrc = fs.readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
const p = (userId) => ({ entry: { userId }, title: userId, _venueSeatIndex: 0 });
const lanes = (o = {}) => ({ link: [], gift: [], ad: [], konta: [], tanu: [], ...o });

describe('見出しの人数に入る人は席にも出る', () => {
  it('鏡が生きていても、鏡に足りない席は記録の段から足す', () => {
expect(venueSrc).toContain('laneMirrorMissesSeats(lanePaintSnap, visibleSeats)');
    expect(venueSrc).toMatch(/lanePaintSnap && !mirrorMissesSeats && !isLaneMirrorStopped\(lanePaintSnap, Date\.now\(\)\) \? null : bucketVenueLaneSeats\(/);
  });

  it('鏡20人のあとに記録が120人になっても、先の20人の順を保ったまま残りを足す', () => {
    const mirror = lanes({ tanu: Array.from({ length: 20 }, (_, i) => p('u' + i)) });
    const own = lanes({ tanu: Array.from({ length: 120 }, (_, i) => p('u' + i)) });
    const out = appendLateLaneItems(mirror, own);
    expect(out.tanu).toHaveLength(120);
    expect(out.tanu.slice(0, 20).map((it) => it.entry.userId)).toEqual(mirror.tanu.map((it) => it.entry.userId));
  });

  it('同じ人数でも、鏡にいない人がいれば足りないと見る。全員いれば足りている', () => {
    const snap = { link: [{ userId: 'a' }], tanu: [{ userId: 'b' }] };
    const seats = (...ids) => ids.map((userId) => ({ participant: { userId } }));
    expect(laneMirrorMissesSeats(snap, seats('a', 'c'))).toBe(true);
    expect(laneMirrorMissesSeats(snap, seats('a', 'b'))).toBe(false);
    expect(laneMirrorMissesSeats(snap, seats('a', ''))).toBe(false);
  });

  it('見せるはずの席と描いた席がずれたら、既存の席の計器に差を残す', () => {
    const snap = buildVenueSeatsDiagSnapshot({ seatsShown: 120, paintedSeatCount: 20 }, 1);
    expect(snap.unpaintedSeatCount).toBe(100);
    const same = buildVenueSeatsDiagSnapshot({ seatsShown: 120, paintedSeatCount: 120 }, 1);
    expect(same.unpaintedSeatCount).toBe(0);
  });
});
