import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from './formatDateTime.js';
import { formatLastBroadcastIndicator } from './loadLastBroadcastSummary.js';
import { buildSessionSummaryCompareTableHtml } from './sessionSummaryCompareTableHtml.js';
import { buildWeekdayHourHeatmap } from './broadcastCrossCompare.js';
import { viewerSurgeSentence } from './viewerSurge.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildOperatorReportModel, commentPeakBuckets, findMissedRegulars } from './marketingOperatorReport.js';
import { renderOperatorReportHtml } from './marketingOperatorReportHtml.js';
import { followerKpiTexts } from './platform/followerCountSample.js';
import { sectionSupportFlowHtml } from './platform/marketingPlatformChapters.js';
import { renderInfluenceMomentSection } from './influenceMomentSection.js';

/**
 * 配信の時刻は日本時間で出す(#1858 の CSV・#1851 の番組名・#2112 のレポートの表と同じ)。
 * 日本時間 12/22 23:30 に始まり 12/23 01:10 に終わる配信を、日本以外(UTC・アメリカ西海岸)の PC で見ても、
 * マーケ分析・運営向けレポート・「前回」・記録の推移の表が同じ日本時間の日と時刻を出すことを確かめる。
 * 日本時間の PC では今までと1文字も変わらないことも、同じ試験で確かめる(期待は日本時間の文字そのもの)。
 */
const START = Date.parse('2026-12-22T23:30:00+09:00');
const MID = Date.parse('2026-12-23T00:00:00+09:00');
const END = Date.parse('2026-12-23T01:10:00+09:00');
const MIN = 60_000;
const PREV_TZ = process.env.TZ;

afterAll(() => {
  if (PREV_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = PREV_TZ;
});

/** @param {Record<string, unknown>} over */
function viewerComment(over) {
  return { liveId: 'lv351735139', text: 'わこつ', userId: '100001', nickname: 'viewer-1', avatarUrl: '', ...over };
}

describe.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo'])('配信の時刻は日本時間 (TZ=%s)', (tz) => {
  beforeEach(() => {
    process.env.TZ = tz;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('レポートの表(formatDateTime)は日本時間(#2112 の前提の確認)', () => {
    expect(formatDateTime(START)).toBe('2026/12/22 23:30:00');
    expect(formatDateTime(END)).toBe('2026/12/23 01:10:00');
  });

  it('「前回」は日本時間の日付で今日/別日を分け、レポートの表と同じ時刻を出す', () => {
    expect(formatLastBroadcastIndicator(START, START + 2 * 60 * MIN, END)).toBe('前回（12/22 23:30 〜 12/23 01:10）');
    expect(formatLastBroadcastIndicator(MID, MID + 30 * MIN, END)).toBe('前回（00:00 〜 01:10）');
    expect(formatLastBroadcastIndicator(MID, MID + 10 * 24 * 60 * MIN, END)).toBe('前回（2026/12/23 〜）');
  });

  it('記録の推移の表の時刻は日本時間', () => {
    const html = buildSessionSummaryCompareTableHtml([
      { capturedAt: MID, commentStorageCount: 1, uniqueKnownCommenters: 1, giftUserCount: 0, peakConcurrentEstimate: null, officialCommentCount: null }
    ]);
    expect(html).toContain('<td>2026/12/23 0:00:00</td>');
  });

  it('曜日×時間は日本時間の曜日・時で数える(12/22 は火・12/23 は水)', () => {
    const { matrix } = buildWeekdayHourHeatmap({
      broadcasts: [{ comments: [{ capturedAt: START }, { capturedAt: MID }, { capturedAt: END }] }]
    });
    expect(matrix[2][23]).toBe(1);
    expect(matrix[3][0]).toBe(1);
    expect(matrix[3][1]).toBe(1);
  });

  it('視聴者数が増えた時間帯の文は日本時間', () => {
    const s = /** @type {any} */ ({ startAt: START, endAt: END, from: 10, to: 30, reason: 'raid', raidViewers: 5 });
    expect(viewerSurgeSentence(s).startsWith('23:30〜01:10 に')).toBe(true);
  });

  it('マーケ分析の時間帯ヒートマップは日本時間の時で数える', () => {
    const report = aggregateMarketingReport(
      [START, MID, END].map((t, i) => viewerComment({ id: `c${i}`, commentNo: String(i + 1), capturedAt: t })),
      'lv351735139'
    );
    expect(report.hourDistribution[23]).toBe(1);
    expect(report.hourDistribution[0]).toBe(1);
    expect(report.hourDistribution[1]).toBe(1);
    expect(report.hourDistribution.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('マーケ分析の書き出し時刻は、上の行と下の行で同じ日本時間', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(START));
    const comments = [START, MID, END].map((t, i) => viewerComment({ id: `c${i}`, commentNo: String(i + 1), capturedAt: t }));
    const report = aggregateMarketingReport(comments, 'lv351735139');
    const html = buildMarketingDashboardHtml(report, {
      commentsForAnalytics: comments,
      programStartAtMs: START,
      adObservations: {
        '100002': { firstAt: START + 5 * MIN, firstTotal: 100, lastAt: END, lastDelta: 50, lastTotal: 150, n: 2 }
      },
      officialEventDomBundle: {
        adContributionRanking: [{ rank: 1, name: '広告主サンプル', contribution: 150, isAnonymous: false, userId: '100002' }]
      }
    });
    expect(html).toContain('2026/12/22 23:30:00 出力');
    expect(html).toMatch(/23:30:00 書き出し<\/footer>/);
    expect(html).toContain('初めて検知 23:35:00');
    expect(html).toContain('最後に増えたのを検知 01:10:00');
    expect(html).toContain('title="23時: 1件"');
    expect(html).toContain('title="0時: 1件"');
  });

  it('運営向けレポートの山・最後に見た日・動画の日ごとは日本時間', () => {
    const buckets = commentPeakBuckets([{ capturedAt: START }, { capturedAt: END }]);
    expect(buckets[0].label).toBe('23:30');

    const missed = findMissedRegulars({
      currentLiveId: 'lv3',
      currentComments: [],
      pastBroadcasts: [
        { liveId: 'lv1', comments: [viewerComment({ capturedAt: START - 24 * 60 * MIN })] },
        { liveId: 'lv2', comments: [viewerComment({ capturedAt: MID })] }
      ]
    });
    expect(missed.rows[0].lastSeenText).toBe('12月23日');

    const model = buildOperatorReportModel({
      liveId: 'yt_abc',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [START, END].map((t, i) => viewerComment({ id: `v${i}`, userId: `u${i}`, capturedAt: t }))
    });
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('12月22日');
    expect(html).toContain('12月23日');
  });

  it('フォロワー数を読んだ時刻・応援の流れ・コメントした時刻のカードは日本時間', () => {
    const kpi = followerKpiTexts(/** @type {any} */ ({
      start: { count: 100, at: START, text: '100人' },
      end: { count: 120, at: END, text: '120人' },
      delta: 20,
      rounded: false,
      noun: 'フォロワー'
    }));
    expect(kpi.countText).toContain('（01:10）');

    const flow = sectionSupportFlowHtml(
      [viewerComment({ capturedAt: START }), viewerComment({ capturedAt: END, ytKind: 'gift', text: '花' })],
      { giftWord: 'ギフト' }
    );
    expect(flow).toContain('01:10 · viewer-1');
    expect(flow).toContain('最初のコメントは 23:30');

    const card = renderInfluenceMomentSection(/** @type {any} */ ({
      platformId: 'niconico',
      moments: [{ at: END, userId: '100001', nickname: 'viewer-1', followerCount: 10 }]
    }));
    expect(card).toContain('<div class="mkt-gm-time">01:10:00</div>');
  });
});

describe('日本時間の PC では今までと1文字も変わらない (TZ=Asia/Tokyo)', () => {
  beforeEach(() => {
    process.env.TZ = 'Asia/Tokyo';
  });

  /** 直す前の書き方(PC の時間帯で書く)をそのまま写したもの。日本時間の PC では新しい書き方と同じになるはず。 */
  /** @param {number} capturedAt @param {number} now @param {number} endAt */
  function legacyIndicator(capturedAt, now, endAt) {
    const d = new Date(capturedAt);
    const nd = new Date(now);
    const sameDay = d.getFullYear() === nd.getFullYear() && d.getMonth() === nd.getMonth() && d.getDate() === nd.getDate();
    const ageMs = Math.max(0, now - capturedAt);
    /** @param {Date} x */
    const hm = (x) => `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
    /** @param {Date} x */
    const md = (x) => `${x.getMonth() + 1}/${x.getDate()}`;
    let endText = '';
    if (endAt > capturedAt) {
      const e = new Date(endAt);
      endText = e.toDateString() === d.toDateString() ? ` ${hm(e)}` : ` ${md(e)} ${hm(e)}`;
    }
    if (sameDay) return `前回（${hm(d)} 〜${endText}）`;
    if (ageMs < 7 * 24 * 60 * MIN) return `前回（${md(d)} ${hm(d)} 〜${endText}）`;
    return `前回（${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} 〜）`;
  }

  /** 2024〜2027 年を素数の分おきに歩く(0 時・年またぎ・月末を含む) */
  const SAMPLES = [];
  for (let t = Date.parse('2024-12-31T22:00:00+09:00'); t < Date.parse('2027-01-02T00:00:00+09:00'); t += 7919 * MIN + 13_000) {
    SAMPLES.push(t);
  }
  SAMPLES.push(Date.parse('2025-12-31T23:59:59+09:00'), Date.parse('2026-01-01T00:00:00+09:00'), START, MID, END);

  it('「前回」の文字', () => {
    for (const t of SAMPLES) {
      for (const [now, end] of [[t + 30 * MIN, t + 100 * MIN], [t + 26 * 60 * MIN, t + 3 * MIN], [t + 9 * 24 * 60 * MIN, t + 60 * MIN]]) {
        expect(formatLastBroadcastIndicator(t, now, end)).toBe(legacyIndicator(t, now, end));
      }
    }
  });

  it('時間帯・曜日×時間・山の時刻・最後に見た日・推移の表・増えた時間帯の文', () => {
    const report = aggregateMarketingReport(
      SAMPLES.map((t, i) => viewerComment({ id: `c${i}`, commentNo: String(i + 1), userId: String(100000 + (i % 50)), capturedAt: t })),
      'lv351735139'
    );
    const legacyHours = new Array(24).fill(0);
    const legacyMatrix = Array.from({ length: 7 }, () => new Array(24).fill(0));
    for (const t of SAMPLES) {
      legacyHours[new Date(t).getHours()] += 1;
      legacyMatrix[new Date(t).getDay()][new Date(t).getHours()] += 1;
    }
    expect(report.hourDistribution).toEqual(legacyHours);
    expect(buildWeekdayHourHeatmap({ broadcasts: [{ comments: SAMPLES.map((t) => ({ capturedAt: t })) }] }).matrix).toEqual(legacyMatrix);

    const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
    for (const t of SAMPLES) {
      const d = new Date(t);
      expect(commentPeakBuckets([{ capturedAt: t }])[0].label).toBe(`${p2(d.getHours())}:${p2(d.getMinutes())}`);
      const row = { capturedAt: t, commentStorageCount: 1, uniqueKnownCommenters: 1, giftUserCount: 0, peakConcurrentEstimate: null, officialCommentCount: null };
      expect(buildSessionSummaryCompareTableHtml([row])).toContain(`<td>${d.toLocaleString('ja-JP')}</td>`);
      const hm = (/** @type {number} */ ms) => new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
      const s = /** @type {any} */ ({ startAt: t, endAt: t + 7 * MIN, from: 1, to: 2, reason: 'pending' });
      expect(viewerSurgeSentence(s).startsWith(`${hm(t)}〜${hm(t + 7 * MIN)} に`)).toBe(true);
      const missed = findMissedRegulars({
        currentLiveId: 'lv3',
        pastBroadcasts: [
          { liveId: 'lv1', comments: [viewerComment({ capturedAt: t - 1000 })] },
          { liveId: 'lv2', comments: [viewerComment({ capturedAt: t })] }
        ]
      });
      expect(missed.rows[0].lastSeenText).toBe(`${d.getMonth() + 1}月${d.getDate()}日`);
    }
  });
});
