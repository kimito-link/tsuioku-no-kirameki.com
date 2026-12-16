import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import {
  analyzeInfluenceMoments,
  formatInfluencePace,
  INFLUENCE_MOMENT_SHOW,
  INFLUENCE_MOMENT_WINDOW_MS,
} from './influenceMomentAnalytics.js';
import { renderInfluenceMomentSection } from './influenceMomentSection.js';

const T0 = Date.parse('2026-06-01T03:00:00.000Z');
const MIN = 60_000;
const TEXT = 'SENTINEL_COMMENT_BODY_XYZ';
const NOW = T0 + 60 * MIN;

/**
 * @param {number} atMin
 * @param {string} userId
 * @param {string} [nickname]
 * @param {Record<string, unknown>} [extra]
 */
function row(atMin, userId, nickname = '', extra = {}) {
  return { capturedAt: T0 + atMin * MIN, userId, nickname, text: TEXT, ...extra };
}

/**
 * @param {string} key
 * @param {number | null} count
 */
function cache(key, count) {
  return { [key]: { count, at: NOW - 1000 } };
}

const streamer = [
  { at: T0, count: 100_000, rounded: false, source: 'page-count' },
  { at: T0 + 6 * MIN, count: 100_000, rounded: false, source: 'page-count' },
  { at: T0 + 12 * MIN, count: 100_040, rounded: false, source: 'page-count' },
];

/**
 * @param {Record<string, unknown>} [over]
 */
function run(over = {}) {
  return analyzeInfluenceMoments({
    platformId: 'niconico',
    now: NOW,
    followerSamples: streamer,
    programStartAtMs: T0,
    endedAtMs: T0 + 30 * MIN,
    influenceCache: cache('nico:42', 12_000),
    comments: [
      row(5, '1', 'A'),
      row(6, '1', 'A'),
      row(7, '2', 'B'),
      row(8, '3', 'C'),
      row(9, '4', 'D'),
      row(9.1, '5', 'E'),
      row(10, '42', '花子'),
      row(11, '6', 'F'),
      row(12, '7', 'G'),
      row(13, '8', 'H'),
    ],
    ...over,
  });
}

describe('影響力のある人のコメント前後', () => {
  it('窓は5分で、この定数だけ', () => {
    expect(INFLUENCE_MOMENT_WINDOW_MS).toBe(5 * 60 * 1000);
    expect(formatInfluencePace(0)).toBe('0');
    expect(formatInfluencePace(5)).toBe('1');
    expect(formatInfluencePace(7)).toBe('1.4');
    expect(formatInfluencePace(1.2)).toBe('');
    expect(formatInfluencePace(-1)).toBe('');
  });

  it('前5分と後5分の件数・人数・配信者の人数を、記録どおり出す', () => {
    const result = run();
    expect(result.moments).toHaveLength(1);
    const moment = result.moments[0];
    expect(moment.nickname).toBe('花子');
    expect(moment.followerCount).toBe(12_000);
    expect(moment.at).toBe(T0 + 10 * MIN);
    expect(moment.change).toEqual({
      commentsBefore: 6,
      commentsAfter: 4,
      peopleBefore: 5,
      peopleAfter: 4,
      streamerBefore: 100_000,
      streamerAfter: 100_040,
    });
    expect(JSON.stringify(result)).not.toContain(TEXT);
  });

  it('コメントの瞬間は後の窓に入り、前の窓には入らない', () => {
    const result = run({
      comments: [row(10, '42', '花子'), row(10, '9', '同時')],
    });
    expect(result.moments[0].change?.commentsBefore).toBe(0);
    expect(result.moments[0].change?.commentsAfter).toBe(2);
  });

  it('配信が窓より短いときは人は出して、前後は出さない', () => {
    const result = run({
      programStartAtMs: T0,
      endedAtMs: T0 + 3 * MIN,
      followerSamples: [{ at: T0, count: 100_000, rounded: false }],
      comments: [row(1, '42', '花子'), row(2, '2', 'B')],
    });
    expect(result.moments).toHaveLength(1);
    expect(result.moments[0].change).toBeNull();
  });

  it('コメントが端に近く窓が揃わないときは前後を出さない', () => {
    const result = run({
      comments: [row(2, '42', '花子'), row(3, '2', 'B')],
    });
    expect(result.moments[0].followerCount).toBe(12_000);
    expect(result.moments[0].change).toBeNull();
  });

  it('配信者の人数が前後の両方に無いときは、その欄だけ空', () => {
    const result = run({
      followerSamples: [
        { at: T0, count: 100_000, rounded: false },
        { at: T0 + 6 * MIN, count: 100_000, rounded: false },
      ],
    });
    expect(result.moments[0].change?.commentsBefore).toBe(6);
    expect(result.moments[0].change?.streamerBefore).toBe(100_000);
    expect(result.moments[0].change?.streamerAfter).toBeNull();
  });

  it('概数の標本では印も増減も付けない', () => {
    const result = run({
      followerSamples: [{ at: T0, count: 100_000, rounded: true, raw: '10万' }],
    });
    expect(result.moments).toEqual([]);
  });

  it('5,000未満、10%未満、人数が無い人、期限切れは出さない', () => {
    expect(run({ influenceCache: cache('nico:42', 4999) }).moments).toEqual([]);
    expect(run({ influenceCache: cache('nico:42', 9999) }).moments).toEqual([]);
    expect(run({ influenceCache: cache('nico:42', null) }).moments).toEqual([]);
    expect(run({ influenceCache: { 'nico:42': { count: 12_000, at: NOW - 25 * 60 * 60 * 1000 } } }).moments).toEqual([]);
    expect(run({ influenceCache: {} }).moments).toEqual([]);
    expect(run({ comments: [] }).moments).toEqual([]);
  });

  it('識別できないコメントが窓にあると、人数の欄は出さない', () => {
    const result = run({
      comments: [
        row(5, '1', 'A'),
        { capturedAt: T0 + 6 * MIN, text: TEXT },
        row(10, '42', '花子'),
      ],
    });
    expect(result.moments[0].change?.commentsBefore).toBe(2);
    expect(result.moments[0].change?.peopleBefore).toBeNull();
    expect(result.moments[0].change?.peopleAfter).toBe(1);
  });

  it('同じ人の5分以内のコメントは1件にまとめる', () => {
    const once = run({
      comments: [row(10, '42', '花子'), row(12, '42', '花子')],
    });
    expect(once.moments).toHaveLength(1);
    const twice = run({
      comments: [row(10, '42', '花子'), row(16, '42', '花子')],
      followerSamples: [
        { at: T0, count: 100_000, rounded: false },
        { at: T0 + 6 * MIN, count: 100_000, rounded: false },
        { at: T0 + 12 * MIN, count: 100_000, rounded: false },
      ],
    });
    expect(twice.moments.map((m) => m.at)).toEqual([T0 + 10 * MIN, T0 + 16 * MIN]);
  });

  it('配信者本人は対象にせず、前後の件数にも入れない', () => {
    const result = run({
      broadcasterUserId: '42',
      comments: [row(10, '42', '配信者'), row(11, '6', 'F')],
      influenceCache: { ...cache('nico:42', 12_000), ...cache('nico:6', 12_000) },
    });
    expect(result.moments.map((m) => m.userId)).toEqual(['6']);
    expect(result.moments[0].change?.commentsAfter).toBe(1);
  });

  it('載せるのは人数の多い12件まで', () => {
    const comments = [];
    /** @type {Record<string, { count: number, at: number }>} */
    const influenceCache = {};
    for (let i = 0; i < INFLUENCE_MOMENT_SHOW + 1; i += 1) {
      const id = String(1000 + i);
      comments.push(row(10 + i * 0.01, id, `人${i}`));
      influenceCache[`nico:${id}`] = { count: 5000 + i, at: NOW - 1000 };
    }
    const result = run({
      comments,
      influenceCache,
      followerSamples: [{ at: T0, count: 50_000, rounded: false }],
    });
    expect(result.moments).toHaveLength(INFLUENCE_MOMENT_SHOW);
    expect(result.omitted).toBe(1);
    expect(result.moments.some((m) => m.followerCount === 5000)).toBe(false);
    expect(result.moments.some((m) => m.followerCount === 5000 + INFLUENCE_MOMENT_SHOW)).toBe(true);
  });

  it('印の無いサービスは空。YouTube は本人の登録者数だけ使う', () => {
    expect(run({ platformId: 'kick' }).moments).toEqual([]);
    expect(run({ platformId: 'tiktok' }).moments).toEqual([]);
    expect(run({ platformId: 'abema' }).moments).toEqual([]);
    expect(run({ platformId: 'twitcasting' }).moments).toEqual([]);
    const marked = [
      ['twitch', 'tw:99', { userId: '99', ytChannelId: 'tw:99', login: 'fan' }],
      ['whowatch', 'ww:8', { userId: '8', ytChannelId: 'ww:8' }],
      ['showroom', 'sr:8', { userId: '8', ytChannelId: 'sr:8' }],
      ['mixch', 'mx:8', { userId: '8', ytChannelId: 'mx:8' }],
    ];
    for (const [platformId, key, comment] of marked) {
      const result = analyzeInfluenceMoments({
        platformId,
        now: NOW,
        programStartAtMs: T0,
        endedAtMs: T0 + 3 * MIN,
        followerSamples: [{ at: T0, count: 10_000, rounded: false }],
        influenceCache: { [key]: { count: 8000, at: NOW - 1000 } },
        comments: [{ ...comment, capturedAt: T0 + MIN, text: TEXT, nickname: '花', ytKind: 'text' }],
      });
      expect(result.moments).toHaveLength(1);
      expect(result.moments[0].followerCount).toBe(8000);
      expect(result.moments[0].change).toBeNull();
    }
    const id = `UC${'a'.repeat(22)}`;
    const yt = analyzeInfluenceMoments({
      platformId: 'youtube',
      now: NOW,
      programStartAtMs: T0,
      endedAtMs: T0 + 30 * MIN,
      followerSamples: [{ at: T0, count: 80_000, rounded: false }],
      influenceCache: { [`yt:${id}`]: { count: 20_000, at: NOW - 1000 }, 'nico:999': { count: 99_999, at: NOW - 1000 } },
      comments: [{
        capturedAt: T0 + 10 * MIN,
        userId: '999',
        ytChannelId: id,
        ytKind: 'text',
        nickname: '花',
        text: TEXT,
      }],
    });
    expect(yt.moments).toHaveLength(1);
    expect(yt.moments[0].followerCount).toBe(20_000);
    expect(yt.noun).toBe('チャンネル登録者');
  });
});

describe('影響力のある人のコメント章', () => {
  it('名前と前後の変化を出し、本文と原因は出さない', () => {
    const html = renderInfluenceMomentSection(run(), {});
    expect(html).toContain('花子');
    expect(html).toContain('さんがコメントした');
    expect(html).toContain('前後の変化');
    expect(html).toContain('前5分 1.2件/分 → 後5分 0.8件/分');
    expect(html).toContain('コメントした人 前5分 5人 → 後5分 4人');
    expect(html).toContain('配信者のフォロワー 100,000 → 100,040 (+40)');
    expect(html).toContain('フォロワー 12,000');
    expect(html).not.toContain(TEXT);
    expect(html).not.toContain('原因');
  });

  it('揃わない欄は行ごと出さない', () => {
    const short = renderInfluenceMomentSection(run({
      programStartAtMs: T0,
      endedAtMs: T0 + 3 * MIN,
      followerSamples: [{ at: T0, count: 100_000, rounded: false }],
      comments: [row(1, '42', '花子')],
    }), {});
    expect(short).toContain('花子さんがコメントした');
    expect(short).toContain('フォロワー 12,000');
    expect(short).not.toContain('件/分');
    expect(short.match(/class="mkt-gm-delta"/g)).toHaveLength(1);
    expect(short).not.toContain('配信者のフォロワー');

    const noPeople = renderInfluenceMomentSection(run({
      comments: [
        { capturedAt: T0 + 6 * MIN, text: TEXT },
        row(10, '42', '花子'),
      ],
      followerSamples: [{ at: T0, count: 100_000, rounded: false }],
    }), {});
    expect(noPeople).toContain('件/分');
    expect(noPeople).not.toContain('コメントした人');
    expect(noPeople).not.toContain('配信者のフォロワー');
  });

  it('共有用に伏せるときは名前を出さない', () => {
    const html = renderInfluenceMomentSection(run(), { maskShare: true });
    expect(html).not.toContain('花子');
    expect(html).toContain('視聴者さんがコメントした');
    expect(html).not.toContain('nicovideo.jp/user/42');
  });

  it('ライブのマーケHTMLに章が入る', () => {
    const comments = [row(10, '42', '花子')];
    for (let m = 0; m <= 20; m += 1) comments.push(row(m, String(500 + m), `人${m}`));
    const report = aggregateMarketingReport(comments, 'lv351735139', { broadcasterUserId: '1' });
    const html = buildMarketingDashboardHtml(report, {
      commentsForAnalytics: comments,
      influenceCache: { 'nico:42': { count: 12_000, at: Date.now() - 1000 } },
      followerSamples: streamer,
      programStartAtMs: T0,
      followerEndedAtMs: T0 + 30 * MIN,
      broadcasterUserId: '1',
      broadcastTitle: 'テスト放送',
    });
    const start = html.indexOf('id="mkt-influence-moments"');
    const section = html.slice(start, html.indexOf('</section>', start));
    expect(start).toBeGreaterThan(-1);
    expect(section).toContain('花子さんがコメントした');
    expect(section).toContain('前後の変化');
    expect(section).not.toContain(TEXT);
  });
});
