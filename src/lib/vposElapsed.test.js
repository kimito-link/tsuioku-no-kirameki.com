import { describe, expect, it } from 'vitest';
import { vposToElapsedSinceBeginMs } from './vposBase.js';
import { commentTimeOf, computeAtmosphereTimeline } from './atmosphereBalance.js';
import { buildNicoTimeshiftModel, nicoTimeshiftSnapshotFields } from './niconico/nicoTimeshift.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

// 「配信開始から何分」を vpos から出す所は、配信開始(beginTime)から数える。
//   vpos は program.vposBaseTime から数える(#1506)。公式番組では vposBaseTime が開始より前(開場)なので、
//   vpos をそのまま経過にすると開場〜開始の差(多くは10分)だけ長く見える。
//   実測: docs/handoff/timeshift-sidepanel-symptoms-MAP.md §1.1（lv342383970）
//   beginTime=1695034800 / vposBaseTime=1695034200（600 秒前）。

const BEGIN_SEC = 1695034800;
const BEGIN_MS = BEGIN_SEC * 1000;
const VPOS_BASE_MS = BEGIN_MS - 600_000;
/** 公式番組（開場が開始の10分前） */
const official = { vposBaseAtMs: VPOS_BASE_MS, programBeginAtMs: BEGIN_MS };
/** ユーザー番組（vposBaseTime = beginTime） */
const user = { vposBaseAtMs: BEGIN_MS, programBeginAtMs: BEGIN_MS };

describe('vposToElapsedSinceBeginMs', () => {
  it('公式番組: vpos 60000（開場から10分＝開始ちょうど）は 0、120000 は 10分', () => {
    expect(vposToElapsedSinceBeginMs(60000, VPOS_BASE_MS, BEGIN_MS)).toBe(0);
    expect(vposToElapsedSinceBeginMs(120000, VPOS_BASE_MS, BEGIN_MS)).toBe(600_000);
  });
  it('開始前（開場中）の書き込みは 0 に寄せる（負の経過は出さない）', () => {
    expect(vposToElapsedSinceBeginMs(30000, VPOS_BASE_MS, BEGIN_MS)).toBe(0);
    expect(vposToElapsedSinceBeginMs(0, VPOS_BASE_MS, BEGIN_MS)).toBe(0);
  });
  it('ユーザー番組（基準が同じ）は今までどおり vpos × 10ms', () => {
    expect(vposToElapsedSinceBeginMs(60000, BEGIN_MS, BEGIN_MS)).toBe(600_000);
  });
  it('どちらかの基準が分からなければ今までどおり vpos × 10ms', () => {
    expect(vposToElapsedSinceBeginMs(60000, null, BEGIN_MS)).toBe(600_000);
    expect(vposToElapsedSinceBeginMs(60000, VPOS_BASE_MS, null)).toBe(600_000);
    expect(vposToElapsedSinceBeginMs(60000, undefined, undefined)).toBe(600_000);
    expect(vposToElapsedSinceBeginMs('6000', 0, '')).toBe(60_000);
  });
  it('vpos が無い・負・数でなければ null', () => {
    expect(vposToElapsedSinceBeginMs(null, VPOS_BASE_MS, BEGIN_MS)).toBeNull();
    expect(vposToElapsedSinceBeginMs('', VPOS_BASE_MS, BEGIN_MS)).toBeNull();
    expect(vposToElapsedSinceBeginMs(-1, VPOS_BASE_MS, BEGIN_MS)).toBeNull();
    expect(vposToElapsedSinceBeginMs('abc', VPOS_BASE_MS, BEGIN_MS)).toBeNull();
  });
});

describe('場の空気の「時間帯ごとの空気の変化」（マーケ分析レポート）', () => {
  it('commentTimeOf: 公式番組の vpos 60000 は 0:00、120000 は 10:00', () => {
    expect(commentTimeOf({ text: 'わこつ', vpos: 60000 }, official)).toEqual({ axis: 'elapsed', ms: 0 });
    expect(commentTimeOf({ text: 'わこつ', vpos: 120000 }, official)).toEqual({ axis: 'elapsed', ms: 600_000 });
  });
  it('commentTimeOf: ユーザー番組・基準なしは今までどおり', () => {
    expect(commentTimeOf({ text: 'わこつ', vpos: 60000 }, user)).toEqual({ axis: 'elapsed', ms: 600_000 });
    expect(commentTimeOf({ text: 'わこつ', vpos: 60000 })).toEqual({ axis: 'elapsed', ms: 600_000 });
  });

  const rows = [
    { userId: 'a', text: 'わこつ', vpos: 60000 },
    { userId: 'b', text: 'きたー', vpos: 60000 },
    { userId: 'c', text: 'こんばんは', vpos: 60000 },
    { userId: 'a', text: 'おもしろい', vpos: 120000 },
    { userId: 'b', text: 'すごい', vpos: 120000 },
    { userId: 'c', text: 'がんばれ', vpos: 180000 },
  ];
  it('公式番組: 開始ちょうどの3件は「0:00〜10:00」、開始10分の行は「10:00〜20:00」', () => {
    const tl = computeAtmosphereTimeline(rows, official);
    expect(tl).not.toBeNull();
    expect(tl?.buckets.map((b) => [b.label, b.count])).toEqual([['0:00〜10:00', 3], ['10:00〜20:00', 3]]);
  });
  it('ユーザー番組・基準なしは今までどおり（vpos をそのまま経過に）', () => {
    const before = computeAtmosphereTimeline(rows);
    expect(before?.buckets.map((b) => b.label)).toEqual(['10:00〜20:00', '20:00〜30:00']);
    expect(computeAtmosphereTimeline(rows, user)?.buckets.map((b) => b.label)).toEqual(['10:00〜20:00', '20:00〜30:00']);
  });
});

describe('タイムシフトの詳細（コメントごとの再生位置）', () => {
  const url = 'https://live.nicovideo.jp/watch/lv342383970';
  /** @param {number} vposBaseSec */
  const props = (vposBaseSec) => ({
    program: { nicoliveProgramId: 'lv342383970', status: 'ENDED', beginTime: BEGIN_SEC, endTime: BEGIN_SEC + 5846, vposBaseTime: vposBaseSec }
  });
  /** @param {any} p */
  const times = (p) => {
    const snapshot = { liveId: 'lv342383970', ...nicoTimeshiftSnapshotFields(p, url) };
    const rows = [
      { liveId: 'lv342383970', commentNo: '1', text: 'わこつ', userId: '1', vpos: 60000 },
      { liveId: 'lv342383970', commentNo: '2', text: 'おもしろい', userId: '2', vpos: 120000 },
    ];
    const m = buildNicoTimeshiftModel({ snapshot, liveId: 'lv342383970', rows, readState: 'storage_ok' });
    return m?.comments.map((c) => c.timeText);
  };
  it('公式番組: vpos 60000 は「0:00」、120000 は「10:00」', () => {
    expect(times(props(BEGIN_SEC - 600))).toEqual(['0:00', '10:00']);
  });
  it('ユーザー番組（vposBaseTime = beginTime）は今までどおり「10:00」「20:00」', () => {
    expect(times(props(BEGIN_SEC))).toEqual(['10:00', '20:00']);
  });
  it('数字カードの鏡にも基準が乗る（横の欄の会場の表示も同じ数え方）', () => {
    const f = nicoTimeshiftSnapshotFields(props(BEGIN_SEC - 600), url);
    expect(f.nicoTimeshift).toMatchObject({ beginAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS });
  });
});

describe('マーケ分析レポートの「再生位置（vpos）の三分割」', () => {
  const lv = 'lv342383970';
  const cs = [60000, 90000, 120000, 150000, 240000].map((vpos, i) => ({
    liveId: lv, commentNo: String(i + 1), userId: `u${i}`, text: `こめんと${i}`, capturedAt: BEGIN_MS + i * 60_000, vpos
  }));
  it('公式番組: 配信開始から最後のコメントまでを3等分する', () => {
    // 経過 0・5・10・15・30分 → 10分ごとに早2・中2・遅1
    expect(aggregateMarketingReport(cs, lv, official).vposThirds).toEqual({ early: 2, mid: 2, late: 1 });
  });
  it('ユーザー番組・基準なしは今までどおり（最大 vpos を3等分）', () => {
    expect(aggregateMarketingReport(cs, lv).vposThirds).toEqual({ early: 1, mid: 3, late: 1 });
    expect(aggregateMarketingReport(cs, lv, user).vposThirds).toEqual({ early: 1, mid: 3, late: 1 });
  });
});
