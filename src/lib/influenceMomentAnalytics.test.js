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
      row(15, '9', '端'),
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
      comments: [
        row(5 - 1 / 60, '1', '端'),
        row(10, '42', '花子'),
        row(10, '9', '同時'),
        row(15, '2', '端'),
      ],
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

  it('5,000未満、10%未満、人数が無い人、30日より前の人数は出さない', () => {
    expect(run({ influenceCache: cache('nico:42', 4999) }).moments).toEqual([]);
    expect(run({ influenceCache: cache('nico:42', 9999) }).moments).toEqual([]);
    expect(run({ influenceCache: cache('nico:42', null) }).moments).toEqual([]);
    expect(run({ influenceCache: { 'nico:42': { count: 12_000, at: NOW - 31 * 24 * 60 * 60 * 1000 } } }).moments).toEqual([]);
    expect(run({ influenceCache: {} }).moments).toEqual([]);
    expect(run({ comments: [] }).moments).toEqual([]);
  });

  it('識別できないコメントが窓にあると、人数の欄は出さない', () => {
    const result = run({
      comments: [
        row(5, '1', 'A'),
        { capturedAt: T0 + 6 * MIN, text: TEXT },
        row(10, '42', '花子'),
        row(15, '9', '端'),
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
      comments: [
        row(5 - 1 / 60, '1', '端'),
        row(10, '42', '配信者'),
        row(11, '6', 'F'),
        row(16, '2', '端'),
      ],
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
      ['kick', 'kk:8', { userId: '8', ytChannelId: 'kk:8', login: 'kick_fan' }],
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
    expect(yt.moments[0].serviceId).toBe(id);
    expect(yt.moments[0].userId).toBe('999');
    expect(yt.noun).toBe('チャンネル登録者');
  });

  it('番組の長さとフォロワー標本では、コメントの記録より窓を広げない', () => {
    const result = run({
      programStartAtMs: T0,
      endedAtMs: T0 + 120 * MIN,
      followerSamples: [
        { at: T0, count: 100_000, rounded: false },
        { at: T0 + 40 * MIN, count: 100_040, rounded: false },
      ],
      comments: [row(10, '42', '花子'), row(12, '2', 'B')],
    });
    expect(result.moments).toHaveLength(1);
    expect(result.moments[0].followerCount).toBe(12_000);
    expect(result.moments[0].change).toBeNull();
  });

  it('記録の端にあるコメントは前後を出さない', () => {
    const comments = [row(0, '1', '始'), row(30, '2', '終')];
    const nearStart = run({ comments: [...comments, row(2, '42', '花子')] });
    expect(nearStart.moments[0].at).toBe(T0 + 2 * MIN);
    expect(nearStart.moments[0].change).toBeNull();
    const nearEnd = run({ comments: [...comments, row(27, '42', '花子')] });
    expect(nearEnd.moments[0].change).toBeNull();
    const middle = run({ comments: [...comments, row(10, '42', '花子')] });
    expect(middle.moments[0].change?.commentsBefore).toBe(0);
    expect(middle.moments[0].change?.commentsAfter).toBe(1);
  });

  it('近い別の人は、それぞれの窓で境界を1回数える', () => {
    const result = run({
      influenceCache: { ...cache('nico:42', 12_000), ...cache('nico:43', 15_000) },
      comments: [
        row(0, '1', '始'),
        row(10, '42', 'A'),
        row(12, '43', 'B'),
        row(15, '2', '境'),
        row(30, '3', '終'),
      ],
    });
    const a = result.moments.find((m) => m.userId === '42');
    const b = result.moments.find((m) => m.userId === '43');
    expect(a?.change).toMatchObject({ commentsBefore: 0, commentsAfter: 2 });
    expect(b?.change).toMatchObject({ commentsBefore: 1, commentsAfter: 2 });
  });

  it('同じ人の端のコメントのあとに窓が揃えば、揃う方を出す', () => {
    const result = run({
      comments: [row(0, '1', '始'), row(2, '42', '花子'), row(6, '42', '花子'), row(30, '2', '終')],
    });
    expect(result.moments).toHaveLength(1);
    expect(result.moments[0].at).toBe(T0 + 6 * MIN);
    expect(result.moments[0].change).not.toBeNull();
  });

  it('同じ人が5分未満で続くコメントは、最初の1件から離れても1件にまとめる', () => {
    const edge = run({
      comments: [
        row(0, '1', '始'),
        row(1, '42', '花子'),
        row(4, '42', '花子'),
        row(7, '42', '花子'),
        row(30, '2', '終'),
      ],
    });
    expect(edge.moments).toHaveLength(1);
    expect(edge.moments[0].at).toBe(T0 + 7 * MIN);
    expect(edge.moments[0].change).not.toBeNull();
    const inside = run({
      comments: [
        row(0, '1', '始'),
        row(10, '42', '花子'),
        row(14, '42', '花子'),
        row(18, '42', '花子'),
        row(30, '2', '終'),
      ],
    });
    expect(inside.moments).toHaveLength(1);
    expect(inside.moments[0].at).toBe(T0 + 10 * MIN);
  });

  it('配信者の人数は、前後の窓にある最後の正確な標本だけ使う', () => {
    const result = run({
      followerSamples: [
        { at: T0 + 6 * MIN, count: 100_000, rounded: false },
        { at: T0 + 10.5 * MIN, count: 100_010, rounded: false },
        { at: T0 + 14 * MIN, count: 100_050, rounded: false },
      ],
    });
    expect(result.moments[0].change?.streamerBefore).toBe(100_000);
    expect(result.moments[0].change?.streamerAfter).toBe(100_050);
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
        row(5, '1', 'A'),
        { capturedAt: T0 + 6 * MIN, text: TEXT },
        row(10, '42', '花子'),
        row(15, '9', '端'),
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

  it('他サービスの仮の数字はニコニコのページにしない', () => {
    const id = `UC${'b'.repeat(22)}`;
    const yt = renderInfluenceMomentSection(analyzeInfluenceMoments({
      platformId: 'youtube',
      now: NOW,
      followerSamples: [{ at: T0, count: 80_000, rounded: false }],
      influenceCache: { [`yt:${id}`]: { count: 20_000, at: NOW - 1000 } },
      comments: [{
        capturedAt: T0 + 10 * MIN,
        userId: '8123456789',
        ytChannelId: id,
        ytKind: 'text',
        nickname: '花',
        text: TEXT,
      }],
    }), {});
    expect(yt).toContain('>花</a>さんがコメントした');
    expect(yt).toContain(`https://www.youtube.com/channel/${id}`);
    expect(yt).not.toContain('nicovideo.jp');
    expect(yt).not.toContain('8123456789');
    expect(yt).not.toContain(TEXT);
    const tw = renderInfluenceMomentSection(analyzeInfluenceMoments({
      platformId: 'twitch',
      now: NOW,
      followerSamples: [{ at: T0, count: 10_000, rounded: false }],
      influenceCache: { 'tw:99': { count: 8000, at: NOW - 1000 } },
      comments: [{
        capturedAt: T0 + MIN,
        userId: '8123456789',
        ytChannelId: 'tw:99',
        login: 'fan',
        ytKind: 'text',
        nickname: '花',
        text: TEXT,
      }],
    }), {});
    expect(tw).toContain('https://www.twitch.tv/fan');
    expect(tw).not.toContain('nicovideo.jp');
    expect(tw).not.toContain('8123456789');
  });

  it('動画でも印のあるサービスに章が出て、印の無いサービスには出ない', () => {
    const id = `UC${'c'.repeat(22)}`;
    const comments = [];
    for (let m = 0; m <= 20; m += 1) {
      comments.push({
        capturedAt: T0 + m * MIN,
        userId: m === 10 ? '8123456789' : String(500 + m),
        ytChannelId: m === 10 ? id : '',
        ytKind: 'text',
        ytPlatform: 'youtube',
        nickname: m === 10 ? '花' : `人${m}`,
        text: TEXT,
      });
    }
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'yt-video', { contentKind: 'video' }), {
      platform: 'youtube',
      contentKind: 'video',
      commentsForAnalytics: comments,
      influenceCache: { [`yt:${id}`]: { count: 20_000, at: Date.now() - 1000 } },
      followerSamples: [
        { at: T0, count: 80_000, rounded: false },
        { at: T0 + 12 * MIN, count: 80_010, rounded: false },
      ],
      programStartAtMs: T0,
      followerEndedAtMs: T0 + 60 * MIN,
      broadcastTitle: 'テスト動画',
    });
    const start = html.indexOf('id="mkt-influence-moments"');
    const section = html.slice(start, html.indexOf('</section>', start));
    expect(start).toBeGreaterThan(-1);
    expect(section).toContain('>花</a>さんがコメントした');
    expect(section).toContain('前後の変化');
    expect(section).not.toContain(TEXT);
    expect(section).not.toContain('nicovideo.jp');
    expect(section).not.toContain('8123456789');
    const kick = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'kick-v', { contentKind: 'video' }), {
      platform: 'kick',
      contentKind: 'video',
      commentsForAnalytics: comments,
      influenceCache: { [`yt:${id}`]: { count: 20_000, at: Date.now() - 1000 } },
      followerSamples: [{ at: T0, count: 80_000, rounded: false }],
      broadcastTitle: 'kick',
    });
    expect(kick).not.toContain('id="mkt-influence-moments"');
  });
});
