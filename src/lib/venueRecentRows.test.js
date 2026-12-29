import { describe, expect, it } from 'vitest';
import { createVenueRecentRows } from './venueRecentRows.js';
import { resolveVenueHeatLevel } from './venueHeat.js';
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
  const lane = (pulse) => ({ konta: [{ entry: { userId: 'u1' }, stats: { commentCount: 3, giftPt: 50, adPt: null }, ...(pulse ? { pulse } : {}) }] });
  const mirror = (capturedAt, no, at = capturedAt) => ({ capturedAt, countedThrough: { no, at } });
  const no = (n, at) => row(`c${n}`, 'u1', at, { commentNo: String(n) });
  it('直送の後に保存時刻が届いた発言も席の件数と直近の札に一度だけ足す', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, undefined)], T);
    recent.note([no(11, T + 5)], T + 10);
    recent.note([no(11, T + 5)], T + 20);
    const item = recent.attachOverMirror(lane(), T + 30, null, mirror(T, 10)).buckets.konta[0];
    expect(item).toMatchObject({ stats: { commentCount: 4, giftPt: 50 }, pulse: { heat: 1 } });
    expect(heatOf(recent, T + 30)).toEqual({ u1: 1 });
  });

  it('鏡が数えた番号より後の分の札と件数を足し、ギフトの pt は鏡のまま', () => {
    const recent = createVenueRecentRows();
    recent.note([no(10, T), no(11, T + 5000), no(12, T + 5000)], T + 5000);
    const { buckets, hot } = recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10));
    expect(buckets.konta[0]).toMatchObject({ stats: { commentCount: 5, giftPt: 50 }, pulse: { heat: 3 } });
    expect(hot).toBe(true);
  });
  it('ギフトや加入の行は、本文があっても件数に足さない(鏡・保存の集計・レポートと同じ)', () => {
    const recent = createVenueRecentRows();
    const support = (/** @type {number} */ n, /** @type {string} */ ytKind, extra = {}) => ({ ...no(n, T + 5000), ytKind, ...extra });
    recent.note([
      support(11, 'text'),
      support(12, 'paid'),
      support(13, 'membership'),
      support(14, 'text', { ytGiftName: '花束', ytPlatform: 'showroom' }),
    ], T + 5000);
    expect(recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10)).buckets.konta[0].stats.commentCount).toBe(4);
    const stored = [{ userId: 'u1', commentCount: 7 }];
    expect(recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10), stored, 10).buckets.konta[0].stats.commentCount).toBe(8);
  });
  it('札が消えたあとも件数は残り、横の欄が書き直した鏡には足さない', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, T + 5000), no(12, T + 5000)], T + 5000);
    recent.note([], T + 400_000);
    const at = (m) => recent.attachOverMirror(lane(), T + 400_000, null, m).buckets.konta[0];
    expect(at(mirror(T, 10)).stats.commentCount).toBe(5);
    expect(at(mirror(T, 10)).pulse).toBeUndefined();
    expect(at(mirror(T + 399_000, 12)).stats.commentCount).toBe(3);
  });
  it('端末の時計が10秒遅れていても、鏡が数えた行を二重に足さない(2026-12-23 会社PC で席の件数が1件多く出た)', () => {
    const recent = createVenueRecentRows();
    const lanes = lane();
    recent.note([no(10, T + 10_000)], T + 500); // 行の時刻は配信サーバー
    expect(recent.attachOverMirror(lanes, T + 1500, null, mirror(T + 1000, 10))).toEqual({ buckets: lanes, hot: false });
  });
  it('番号のある配信で、番号の無い行は足さない', () => {
    const recent = createVenueRecentRows();
    recent.note([row('x', 'u1', T + 5000)], T + 5000);
    expect(recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10)).buckets.konta[0].stats.commentCount).toBe(3);
  });
  it('番号の無いサービスは、鏡が数えた一番新しい行の時刻より後だけ足す', () => {
    const recent = createVenueRecentRows();
    recent.note([row('a', 'u1', T), row('b', 'u1', T + 1)], T + 1);
    expect(recent.attachOverMirror(lane(), T + 1000, null, mirror(T + 500, 0, T)).buckets.konta[0].stats.commentCount).toBe(4);
  });
  it('どこまで数えたかの無い鏡(前の版が書いたもの)には足さない', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, T + 5000)], T + 5000);
    const lanes = lane();
    expect(recent.attachOverMirror(lanes, T + 6000, null, { capturedAt: T })).toEqual({ buckets: lanes, hot: false });
  });
  it('会場が過去ログの行しか持っていなくても、鏡が知っている放送の位置で見て札を付けない', () => {
    const recent = createVenueRecentRows();
    recent.note([{ ...no(11, T + 5000), vpos: 1000 }], T + 5000);
    const m = mirror(T, 10);
    m.countedThrough.vposBaseMs = T - 3600_000;
    const item = recent.attachOverMirror(lane(), T + 6000, null, m).buckets.konta[0];
    expect(item.stats.commentCount).toBe(4);
    expect(item.pulse).toBeUndefined();
  });
  it('鏡のあとに過去のコメントを取り込んだら、保存から集計した件数を出す。少ない集計では下げない', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, T + 5000)], T + 5000);
    const at = (stored) => recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10), stored).buckets.konta[0].stats;
    expect(at([{ userId: 'u1', commentCount: 12 }])).toEqual({ commentCount: 12, giftPt: 50, adPt: null });
    expect(at([{ userId: 'u1', commentCount: 2 }]).commentCount).toBe(4);
    const lanes = lane();
    expect(createVenueRecentRows().attachOverMirror(lanes, T + 1000, null, mirror(T, 10), [{ userId: 'u1', commentCount: 3 }]).buckets).toBe(lanes);
  });
  it('保存の集計の方が多いときも、集計した最後の番号より後の新着はすぐ足す', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, T + 5000), no(21, T + 5000)], T + 5000);
    const at = (through) => recent.attachOverMirror(lane(), T + 6000, null, mirror(T, 10), [{ userId: 'u1', commentCount: 12 }], through).buckets.konta[0].stats.commentCount;
    expect(at(20)).toBe(13);
    expect(at(21)).toBe(12);
  });
  it('直近の控えから落ちた後に同じ行がもう一度来ても、2件足さない', () => {
    const recent = createVenueRecentRows();
    recent.note([no(11, T + 5000)], T + 5000);
    recent.note([], T + 5000 + 3 * 60_000);
    recent.note([no(11, T + 5000)], T + 5000 + 3 * 60_000);
    expect(recent.attachOverMirror(lane(), T + 190_000, null, mirror(T, 10)).buckets.konta[0].stats.commentCount).toBe(4);
  });
  it('横の欄が動いていて新着が無ければ、件数を直しても鏡の札を小さくしない', () => {
    const recent = createVenueRecentRows();
    recent.note([no(9, T)], T);
    const item = recent.attachOverMirror(lane({ heat: 5 }), T + 1000, null, mirror(T + 500, 10), [{ userId: 'u1', commentCount: 12 }], 9).buckets.konta[0];
    expect(item).toMatchObject({ stats: { commentCount: 12 }, pulse: { heat: 5 } });
  });
  it('止まった鏡の札は消える', () => {
    const { buckets, hot } = createVenueRecentRows().attachOverMirror(lane({ heat: 2 }), T + 71_000, null, mirror(T, 10));
    expect(buckets.konta[0].pulse).toBeUndefined();
    expect(hot).toBe(false);
  });
});

describe('会場の熱量を数える行', () => {
  it('時刻の無い数行だけが届いても、前に届いた行を忘れない', () => {
    const recent = createVenueRecentRows();
    const many = Array.from({ length: 30 }, (_, i) => ({ userId: `u${i}`, text: `c${i}`, commentNo: i + 1, capturedAt: T + i }));
    recent.note(many, T + 100);
    recent.note([{ userId: 'u99', text: 'new', commentNo: 99 }], T + 1000);
    const level = resolveVenueHeatLevel(recent.captured(T + 1000), { now: T + 1000 });
    expect(level).toBe(resolveVenueHeatLevel(many, { now: T + 1000 }));
    expect(level).toBeGreaterThan(0.45);
  });
  it('時刻が後から分かった行は、その時刻で数える', () => {
    const recent = createVenueRecentRows();
    recent.note([{ userId: 'u1', text: 'a', commentNo: 1 }], T);
    recent.note([{ userId: 'u1', text: 'a', commentNo: 1, capturedAt: T + 5 }], T + 1000);
    expect(recent.captured(T + 1000).map((r) => r.capturedAt)).toEqual([T + 5]);
  });
  it('渡すのは熱量の窓の中の行だけで、数えた結果は控えの全部から数えたときと同じ', () => {
    const recent = createVenueRecentRows();
    const all = Array.from({ length: 100 }, (_, i) => ({ userId: `u${i}`, text: `c${i}`, commentNo: i + 1, capturedAt: T + i * 1000 }));
    recent.note(all, T + 99_000);
    const rows = recent.captured(T + 99_000);
    expect(rows).toEqual(all.slice(79));
    expect(rows[0]).toBe(all[79]); // 写さない
    expect(resolveVenueHeatLevel(rows, { now: T + 99_000 })).toBe(resolveVenueHeatLevel(all, { now: T + 99_000 }));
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
