import { describe, expect, it } from 'vitest';
import { createVenueRecentRows } from './venueRecentRows.js';
import { bucketVenueLaneSeats } from './venueLaneBuckets.js';

const T = 1_800_000_000_000;
const row = (id, userId, capturedAt, extra = {}) => ({ id, userId, text: `こんにちは ${id}`, capturedAt, ...extra });

const heatOf = (recent, now) => {
  const { buckets, hot } = recent.attach({ konta: ['u1', 'u2'].map((userId) => ({ entry: { userId } })) }, now);
  const got = Object.fromEntries(buckets.konta.filter((i) => i.pulse).map((i) => [i.entry.userId, i.pulse.heat]));
  expect(hot).toBe(Object.keys(got).length > 0);
  return got;
};

describe('venueRecentRows(会場だけのときの +N件)', () => {
  it('同じ行が何度届いても1件・60秒で消える', () => {
    const recent = createVenueRecentRows();
    const rows = [row('a', 'u1', T), row('b', 'u1', T), row('c', 'u2', T)];
    recent.note(rows, T);
    recent.note(rows, T + 1000);
    expect(heatOf(recent, T + 1000)).toEqual({ u1: 2, u2: 1 });
    expect(heatOf(recent, T + 61_000)).toEqual({});
  });
  it('過去ログの読み足し(受け取りは今・vpos は昔)は数えない', () => {
    const recent = createVenueRecentRows();
    recent.note([row('new', 'u1', T, { vpos: 360_000 }), row('old', 'u2', T, { vpos: 1000 })], T);
    expect(heatOf(recent, T)).toEqual({ u1: 1 });
  });
  it('配信が替わったら空にする', () => {
    const recent = createVenueRecentRows();
    recent.note([row('a', 'u1', T)], T);
    recent.clear();
    expect(heatOf(recent, T)).toEqual({});
  });
});

describe('横の欄を閉じて鏡が止まったとき', () => {
  const mirrorOf = (pulse) => ({ konta: [{ entry: { userId: 'u1' }, stats: { commentCount: 3, giftPt: 50, adPt: null }, ...(pulse ? { pulse } : {}) }] });
  it('鏡より後に書いた分の札と件数を足し、ギフトの pt は鏡のまま', () => {
    const recent = createVenueRecentRows();
    recent.note([row('a', 'u1', T + 5000), row('b', 'u1', T + 5000)], T + 5000);
    const { buckets, hot } = recent.attachOverMirror(mirrorOf(), T + 6000, null, T);
    expect(buckets.konta[0]).toMatchObject({ stats: { commentCount: 5, giftPt: 50 }, pulse: { heat: 2 } });
    expect(hot).toBe(true);
  });
  it('札が消えたあとも件数は残り、横の欄が書き直した鏡には足さない', () => {
    const recent = createVenueRecentRows();
    recent.note([row('a', 'u1', T + 5000), row('b', 'u1', T + 5000)], T + 5000);
    recent.note([], T + 400_000);
    const at = (mirrorAt) => recent.attachOverMirror(mirrorOf(), T + 400_000, null, mirrorAt).buckets.konta[0];
    expect(at(T).stats.commentCount).toBe(5);
    expect(at(T).pulse).toBeUndefined();
    expect(at(T + 399_000).stats.commentCount).toBe(3);
  });
  it('鏡のほうが新しければ、鏡のまま', () => {
    const recent = createVenueRecentRows();
    recent.note([row('a', 'u1', T - 5000)], T - 5000);
    const mirror = mirrorOf({ heat: 1 });
    expect(recent.attachOverMirror(mirror, T + 1000, null, T)).toEqual({ buckets: mirror, hot: false });
  });
  it('止まった鏡の札は消える', () => {
    const { buckets, hot } = createVenueRecentRows().attachOverMirror(mirrorOf({ heat: 2 }), T + 71_000, null, T);
    expect(buckets.konta[0].pulse).toBeUndefined();
    expect(hot).toBe(false);
  });
});

describe('会場だけのときの席のコメント数', () => {
  it('席の人の記録件数を載せ、分からない人には付けない', () => {
    const b = bucketVenueLaneSeats([
      { seatIndex: 0, participant: { userId: '100001', name: 'A', count: 12 } },
      { seatIndex: 1, participant: { userId: '100002', name: 'B', count: 0 } }
    ]);
    const all = [...b.link, ...b.konta, ...b.tanu];
    expect(all.find((i) => i.entry.userId === '100001').stats.commentCount).toBe(12);
    expect(all.find((i) => i.entry.userId === '100002').stats).toBeUndefined();
  });
});
