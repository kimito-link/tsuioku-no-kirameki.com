import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  FOLLOWER_AFTER_END_GRACE_MS,
  appendFollowerSample,
  getFollowerSeries,
  isFollowerSampleLongAfterEnd,
} from './followerCountSample.js';
import { mergeYtStreamSummary } from '../youtube/ytStreamStorePolicy.js';
import { saveBroadcasterProfileAndFollowerSample, followerSamplesStorageKey } from './followerSampleStore.js';
import { pickEndedProgramEndAt, pickEndedProgramTimes } from '../embeddedDataExtract.js';

const START = Date.parse('2026-12-01T11:00:00.000Z'); // 20:00 JST
const END = START + 60 * 60 * 1000; // 21:00 JST
const DAYS_LATER = END + 3 * 24 * 60 * 60 * 1000; // 3日後にタイムシフト・アーカイブを開いた

/** @param {number} at @param {number} count */
const row = (at, count) => ({ at, count, rounded: false, source: 'page-count', noun: 'フォロワー' });

describe('配信が終わったあとの人数を、その配信の増えた人数に混ぜない', () => {
  it('配信中の標本があれば、終わって10分を過ぎた標本は足さない', () => {
    const live = [row(START, 1000), row(END - 60_000, 1050)];
    const next = appendFollowerSample(live, row(DAYS_LATER, 1300), DAYS_LATER, { endedAtMs: END });
    expect(next).toBe(live);
    const series = getFollowerSeries(next);
    expect(series?.end.count).toBe(1050);
    expect(series?.delta).toBe(50);
  });

  it('終わった直後(10分以内)の読みは、終わりの人数として足す', () => {
    const live = [row(START, 1000), row(END - 5 * 60_000, 1050)];
    const at = END + FOLLOWER_AFTER_END_GRACE_MS - 1000;
    const next = appendFollowerSample(live, row(at, 1060), at, { endedAtMs: END });
    expect(next.map((s) => s.count)).toEqual([1000, 1050, 1060]);
  });

  it('配信中の標本が無いとき(あとから初めて開いた)は、いままでどおり足す', () => {
    const next = appendFollowerSample([], row(DAYS_LATER, 1300), DAYS_LATER, { endedAtMs: END });
    expect(next.map((s) => s.count)).toEqual([1300]);
    expect(isFollowerSampleLongAfterEnd([], DAYS_LATER, END)).toBe(false);
  });

  it('終わりの時刻が分からなければ判定しない', () => {
    const live = [row(START, 1000)];
    expect(isFollowerSampleLongAfterEnd(live, DAYS_LATER, null)).toBe(false);
    expect(isFollowerSampleLongAfterEnd(live, DAYS_LATER, Number.NaN)).toBe(false);
    expect(appendFollowerSample(live, row(DAYS_LATER, 1300), DAYS_LATER).map((s) => s.count)).toEqual([1000, 1300]);
  });

  it('YouTube などの要約: 終わった時刻のある配信に、アーカイブを見た日の人数を足さない', () => {
    const base = mergeYtStreamSummary(null, { videoId: 'vid1', followerSample: row(START, 1000) }, START);
    const mid = mergeYtStreamSummary(base, { videoId: 'vid1', followerSample: row(END - 60_000, 1050), endedAt: END }, END - 60_000);
    const later = mergeYtStreamSummary(mid, { videoId: 'vid1', followerSample: row(DAYS_LATER, 1300) }, DAYS_LATER);
    expect(later.followerSamples?.map((s) => s.count)).toEqual([1000, 1050]);
  });
});

describe('ニコ生: 終わった番組のページを開き直したときの標本', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** @param {Record<string, unknown>} initial */
  function memoryStorage(initial) {
    /** @type {Record<string, unknown>} */
    const data = { ...initial };
    return {
      data,
      get: async (/** @type {string} */ key) => ({ [key]: data[key] }),
      set: async (/** @type {Record<string, unknown>} */ bag) => {
        Object.assign(data, bag);
      },
    };
  }

  it('終わって3日後に開いたタイムシフトの人数は、配信の標本に足さない(プロフィールは書く)', async () => {
    const lid = 'lv1234567';
    const key = followerSamplesStorageKey(lid);
    const storage = memoryStorage({ [key]: [row(START, 1000), row(END - 60_000, 1050)] });
    vi.useFakeTimers();
    vi.setSystemTime(DAYS_LATER);
    await saveBroadcasterProfileAndFollowerSample(storage, lid, { userId: '1', followerCount: 1300 }, undefined, { programEndAtMs: END });
    expect(/** @type {any[]} */ (storage.data[key]).map((s) => s.count)).toEqual([1000, 1050]);
    expect(storage.data[`nls_broadcaster_profile_${lid}`]).toMatchObject({ followerCount: 1300 });
  });

  it('配信中(終わりの時刻なし)は、いままでどおり足す', async () => {
    const lid = 'lv1234568';
    const key = followerSamplesStorageKey(lid);
    const storage = memoryStorage({ [key]: [row(START, 1000)] });
    vi.useFakeTimers();
    vi.setSystemTime(START + 10 * 60_000);
    await saveBroadcasterProfileAndFollowerSample(storage, lid, { userId: '1', followerCount: 1010 });
    expect(/** @type {any[]} */ (storage.data[key]).map((s) => s.count)).toEqual([1000, 1010]);
  });
});

describe('終わった番組の終了時刻', () => {
  it('ENDED のときだけ endTime を返す(配信中の予定の終了時刻は使わない)', () => {
    expect(pickEndedProgramEndAt({ program: { status: 'ENDED', endTime: END / 1000 } })).toBe(END);
    expect(pickEndedProgramEndAt({ program: { status: 'ONAIR', endTime: END / 1000 } })).toBeNull();
    expect(pickEndedProgramEndAt({ program: { status: 'ENDED' } })).toBeNull();
    expect(pickEndedProgramEndAt(null)).toBeNull();
  });

  it('終わった番組の開始と終了は、埋め込みデータがその番組のもののときだけ使う', () => {
    const program = { nicoliveProgramId: 'lv200', status: 'ENDED', beginTime: END / 1000 - 1800, endTime: END / 1000 };
    expect(pickEndedProgramTimes({ program }, 'lv200')).toEqual({ beginAtMs: END - 1_800_000, endAtMs: END });
    // 配信を移った直後に残っている前の番組のデータ
    expect(pickEndedProgramTimes({ program }, 'lv201')).toEqual({ beginAtMs: null, endAtMs: null });
    expect(pickEndedProgramTimes(null, 'lv200')).toEqual({ beginAtMs: null, endAtMs: null });
  });
});
