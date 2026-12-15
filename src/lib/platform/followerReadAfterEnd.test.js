import { describe, it, expect, vi, afterEach } from 'vitest';
import { getFollowerSeries, followerKpiTexts } from './followerCountSample.js';
import {
  followerEndedAtForExport,
  followerSeriesForPlatform,
  followerSamplesStorageKey,
  saveBroadcasterProfileAndFollowerSample,
} from './followerSampleStore.js';
import { sectionSupportArrivalHtml } from './marketingPlatformChapters.js';
import { buildMediaKitStats } from '../mediaKitStats.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { normalizeNicoUserProfileResponse } from '../nicoUserProfileApi.js';
import { normalizeBroadcasterProfileModel } from '../broadcasterProfileCard.js';

const START = Date.parse('2026-12-01T11:00:00.000Z'); // 20:00 JST
const END = START + 60 * 60 * 1000; // 21:00 JST
const DAYS_LATER = END + 3 * 24 * 60 * 60 * 1000;

/** @param {number} at @param {number} count */
const row = (at, count) => ({ at, count, rounded: false, source: 'page-count', noun: 'フォロワー' });

/** #1406 より前に保存された標本: 配信中の2件のあとに、3日後に開いた日の人数が足されている */
const STORED_BEFORE_FIX = [row(START, 1000), row(END - 60_000, 1050), row(DAYS_LATER, 1300)];

describe('すでに保存された標本: 終わって10分を過ぎた人数は、増えた人数に使わない(保存は書き換えない)', () => {
  it('終わりの時刻が分かれば、配信中の標本だけで始まりと終わりを決める', () => {
    const copy = STORED_BEFORE_FIX.map((s) => ({ ...s }));
    const series = getFollowerSeries(copy, { endedAtMs: END });
    expect(series?.end.count).toBe(1050);
    expect(series?.delta).toBe(50);
    expect(copy).toEqual(STORED_BEFORE_FIX);
  });

  it('終わった直後(10分以内)の読みは終わりの人数として使う', () => {
    const series = getFollowerSeries([row(START, 1000), row(END + 5 * 60_000, 1060)], { endedAtMs: END });
    expect(series?.end.count).toBe(1060);
  });

  it('配信中の標本が無い・終わりの時刻が分からないときは、いままでどおり', () => {
    expect(getFollowerSeries([row(DAYS_LATER, 1300), row(DAYS_LATER + 600_000, 1301)], { endedAtMs: END })?.delta).toBe(1);
    expect(getFollowerSeries(STORED_BEFORE_FIX)?.delta).toBe(300);
    expect(getFollowerSeries(STORED_BEFORE_FIX, { endedAtMs: null })?.delta).toBe(300);
  });

  it('能力表の系列・章・メディアキット・分析レポートが同じ終わりの時刻で読む', () => {
    const series = followerSeriesForPlatform('niconico', STORED_BEFORE_FIX, { endedAtMs: END });
    expect(series?.delta).toBe(50);
    const texts = followerKpiTexts(/** @type {NonNullable<typeof series>} */ (series));
    expect(texts.gainedText).toBe('＋50人');

    const chapter = sectionSupportArrivalHtml({ platformId: 'niconico', followerSamples: STORED_BEFORE_FIX, followerEndedAtMs: END });
    expect(chapter).toContain(texts.gainedText);
    expect(chapter).not.toContain('＋300人');

    const stats = buildMediaKitStats({
      summaryRows: [],
      profileSnapshots: [],
      followerSamples: STORED_BEFORE_FIX,
      followerEndedAtMs: END,
      platformId: 'niconico',
      nowMs: DAYS_LATER + 60_000,
      windowsDays: [30],
    });
    expect(stats.windows[0].followersGainedText).toBe('＋50人');

    const report = aggregateMarketingReport([], 'lv1234567');
    const html = buildMarketingDashboardHtml(report, { followerSamples: STORED_BEFORE_FIX, followerEndedAtMs: END });
    expect(html).toContain('＋50人');
    expect(html).not.toContain('＋300人');
  });
});

describe('書き出しが使う配信の終わった時刻', () => {
  it('ニコ生: その番組の埋め込みデータが ENDED と言ったときの endTime', () => {
    const snap = { liveId: 'lv1234567', nicoTimeshift: { liveId: 'lv1234567', status: 'ENDED', source: 'embedded.program.status', endAtMs: END } };
    expect(followerEndedAtForExport('lv1234567', snap, undefined)).toBe(END);
    expect(followerEndedAtForExport('lv7654321', snap, undefined)).toBeNull();
    expect(followerEndedAtForExport('lv1234567', { liveId: 'lv1234567' }, undefined)).toBeNull();
    expect(followerEndedAtForExport('lv1234567', null, undefined)).toBeNull();
  });

  it('YouTube などの疑似 lv: 配信要約の endedAt', () => {
    expect(followerEndedAtForExport('lv9000000001', null, END)).toBe(END);
    expect(followerEndedAtForExport('lv9000000001', null, 0)).toBeNull();
    expect(followerEndedAtForExport('lv9000000001', null, null)).toBeNull();
  });
});

describe('フォロワー数が分からない(null・欠け)ときは 0 人の標本にしない', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('nvapi の followerCount: null は、フォロワー数なしとして読む', () => {
    const p = normalizeNicoUserProfileResponse({ data: { user: { id: 1, nickname: 'a', followerCount: null, followeeCount: null } } });
    expect(p).not.toBeNull();
    expect(p).not.toHaveProperty('followerCount');
    expect(p).not.toHaveProperty('followeeCount');
    const q = normalizeNicoUserProfileResponse({ data: { followerCount: null, user: { id: 1, nickname: 'a', followerCount: 1234 } } });
    expect(q?.followerCount).toBe(1234);
  });

  it('プロフィールの別名が null でも 0 にしない', () => {
    const m = normalizeBroadcasterProfileModel({ userId: '1', nickname: 'a', followersCount: null });
    expect(m?.followerCount).toBeNull();
  });

  it('フォロワー数の無いプロフィールは保存するが、標本には足さない', async () => {
    const lid = 'lv1234569';
    const key = followerSamplesStorageKey(lid);
    /** @type {Record<string, unknown>} */
    const data = { [key]: [row(START, 1000)] };
    const storage = {
      get: async (/** @type {string} */ k) => ({ [k]: data[k] }),
      set: async (/** @type {Record<string, unknown>} */ bag) => {
        Object.assign(data, bag);
      },
    };
    vi.useFakeTimers();
    vi.setSystemTime(START + 10 * 60_000);
    await saveBroadcasterProfileAndFollowerSample(storage, lid, { userId: '1', nickname: 'a', followerCount: null });
    expect(/** @type {any[]} */ (data[key]).map((s) => s.count)).toEqual([1000]);
    expect(data[`nls_broadcaster_profile_${lid}`]).toMatchObject({ userId: '1' });
  });
});
