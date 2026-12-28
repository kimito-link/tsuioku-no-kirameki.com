// @vitest-environment happy-dom
// マーケ分析レポートの影響力ランキング。全サービス × 配信・動画・録画で、同じ部品が同じ数を出すこと。
import { describe, expect, it } from 'vitest';
import { buildOperatorReportModel } from './marketingOperatorReport.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { INFLUENCE_PLATFORM_CODES } from './influentialViewer.js';
import { INFLUENCE_RANKING_SHOW, REPORT_INFLUENCE_PLATFORM, buildInfluenceRanking, reportFollowerNoun, withReportFollowCounts } from './reportInfluence.js';

const T0 = Date.now() - 60 * 60_000;
const yt = (/** @type {string} */ c) => `UC${c.repeat(22)}`;
/** サービスごとの本物の ID の形。a が一番人数が多い */
const IDS = {
  niconico: ['100001', '100002', '100003'],
  youtube: [yt('a'), yt('b'), yt('c')],
  twitch: ['tw:alice', 'tw:bobby', 'tw:carol'],
  whowatch: ['ww:11', 'ww:12', 'ww:13'],
  showroom: ['sr:21', 'sr:22', 'sr:23'],
  mixch: ['mx:31', 'mx:32', 'mx:33'],
  kick: ['kk:41', 'kk:42', 'kk:43'],
  twitcasting: ['tc:alice', 'tc:bobby', 'tc:carol'],
  tiktok: ['tt:51', 'tt:52', 'tt:53'],
  instagram: ['ig:aoi.sample', 'ig:budou.sample', 'ig:chimaki.sample'],
};
/** @param {string} platform @param {string} id */
const cacheKey = (platform, id) => (platform === 'niconico' ? `nico:${id}` : platform === 'youtube' ? `yt:${id}` : id);

/** a が1件、b が3件、c は人数を読めていない */
function commentsFor(/** @type {string[]} */ ids) {
  return [0, 1, 1, 1, 2].map((p, i) => ({
    id: `c${i}`, liveId: 'lv1', commentNo: String(i + 1), text: 'こんにちは',
    userId: ids[p], nickname: ['あおい', 'ぶどう', 'ちまき'][p], capturedAt: T0 + i * 1000,
  }));
}
/** @param {string} platform */
function inputFor(platform) {
  const ids = IDS[/** @type {keyof typeof IDS} */ (platform)];
  return {
    liveId: 'lv1',
    platformId: platform,
    comments: commentsFor(ids),
    influenceCache: {
      [cacheKey(platform, ids[0])]: { count: 32_145, at: Date.now() - 1000 },
      [cacheKey(platform, ids[1])]: { count: 120, at: Date.now() - 1000 },
      [cacheKey(platform, ids[2])]: { count: null, at: Date.now() - 1000 },
    },
    followerSamples: [{ at: T0, count: 10_000, rounded: false, source: 'page-count' }],
  };
}
/** @param {any} input */
const chapter = (input) => buildOperatorReportModel(input).sections.find((/** @type {any} */ s) => s.key === 'influence');
/** @param {any} input @param {object} [opts] */
function html(input, opts = {}) {
  const r = aggregateMarketingReport(input.comments, 'lv1');
  const root = document.createElement('div');
  root.innerHTML = buildMarketingDashboardHtml(r, {
    ...(input.platformId === 'niconico' ? {} : { platform: input.platformId }),
    commentsForAnalytics: input.comments, influenceCache: input.influenceCache, followerSamples: input.followerSamples, ...opts,
  });
  return root;
}

describe('影響力ランキング', () => {
  it('人数を読めるサービスは、レポートの表とこの試験に全部ある', () => {
    expect(Object.values(REPORT_INFLUENCE_PLATFORM).sort()).toEqual([...INFLUENCE_PLATFORM_CODES].sort());
    expect(Object.keys(IDS).sort()).toEqual(Object.keys(REPORT_INFLUENCE_PLATFORM).sort());
  });

  for (const platform of Object.keys(IDS)) for (const contentKind of ['live', 'video', 'live_replay']) {
    it(`${platform}/${contentKind}: 人数の多い順に並び、読めなかった人は入らない`, () => {
      const input = inputFor(platform);
      const root = html(input, { contentKind }).querySelector('#mkt-op-influence');
      const rows = [...(root?.querySelectorAll('[data-influence-rank]') || [])];
      expect(rows.map((tr) => tr.querySelector('.mkt-op-name')?.textContent)).toEqual(['あおい', 'ぶどう']);
      expect(rows[0].textContent).toContain('32,145人');
      expect(rows[0].textContent).toContain('影響力が大きい');
      expect(rows[1].textContent).not.toContain('影響力が大きい');
      expect(root?.textContent).toContain(`コメントした 3人のうち、${reportFollowerNoun(platform)}数を読めたのは 2人です。`);
    });
  }

  it('誰の人数も読めていないとき・人のページが無い ABEMA では、章ごと出さない', () => {
    expect(chapter({ ...inputFor('niconico'), influenceCache: {} })).toBeUndefined();
    const abema = { ...inputFor('niconico'), platformId: 'abema', comments: commentsFor(['ab:1', 'ab:2', 'ab:3']) };
    expect(chapter(abema)).toBeUndefined();
  });

  it('配信者・投稿者本人は並べない(ID の頭の付き方が違っても・投稿者の印だけでも)', () => {
    const input = inputFor('twitch');
    expect(chapter({ ...input, broadcasterUserId: 'alice' }).data.rows.map((/** @type {any} */ p) => p.name)).toEqual(['ぶどう']);
    const video = inputFor('youtube');
    video.comments = video.comments.map((c, i) => (i === 0 ? { ...c, isCreator: true } : c));
    expect(chapter(video).data.rows.map((/** @type {any} */ p) => p.name)).toEqual(['ぶどう']);
  });

  it('配信者の人数が分からないときは、大きいと言わない', () => {
    expect(chapter({ ...inputFor('niconico'), followerSamples: [] }).data.rows.some((/** @type {any} */ p) => p.gold)).toBe(false);
  });

  it('同じ人数は同じ順位。上位だけ載せ、読めた人数は全員ぶん数える', () => {
    const people = Array.from({ length: INFLUENCE_RANKING_SHOW + 5 }, (_, i) => ({ uid: String(200_000 + i), comments: [], commentCount: i }));
    const influenceCache = Object.fromEntries(people.map((p, i) => [`nico:${p.uid}`, { count: i < 2 ? 900 : 800 - i, at: 1000 }]));
    const out = buildInfluenceRanking({ people, influenceCache, platformId: 'niconico', now: 2000 });
    expect(out.rows.slice(0, 3).map((p) => [p.rank, p.commentCount])).toEqual([[1, 1], [1, 0], [3, 2]]);
    expect(out.rows).toHaveLength(INFLUENCE_RANKING_SHOW);
    expect(out.known).toBe(people.length);
  });

  it('ほかのサービスの、同じログイン名の別の人の人数を出さない', () => {
    const input = inputFor('kick');
    input.comments = input.comments.map((c) => ({ ...c, login: 'alice' }));
    input.influenceCache = { 'tw:@alice': { count: 99_999, at: Date.now() - 1000 } };
    expect(chapter(input)).toBeUndefined();
  });

  it('ニコニコ動画の保存の形(ytKind あり)でも、ニコニコの番号で引ける', () => {
    const input = inputFor('niconico');
    input.comments = input.comments.map((c) => ({ ...c, channelId: c.userId, ytKind: 'text', ytPlatform: 'niconico' }));
    expect(chapter({ ...input, contentKind: 'video' }).data.rows.map((/** @type {any} */ p) => p.followerCount)).toEqual([32_145, 120]);
  });

  it('共有用に伏せるときは、名前も、大きい人数の1人単位も出さない', () => {
    const text = html(inputFor('niconico'), { maskShareLabels: true }).querySelector('#mkt-op-influence')?.textContent || '';
    expect(text).toContain('3.2万人');
    expect(text).not.toContain('32,145');
    expect(text).not.toContain('あおい');
  });

  it('ニコ生のフォロー情報の章にだけ人数がある人も、同じ数でランキングに入る', () => {
    const cache = withReportFollowCounts({}, { allNumericCommenters: [{ userId: '100001', followerCount: 77 }] }, 5000);
    expect(cache).toEqual({ 'nico:100001': { count: 77, at: 5000 } });
    const now = { 'nico:100001': { count: 80, at: 5000 } };
    expect(withReportFollowCounts(now, { allNumericCommenters: [{ userId: '100001', followerCount: 77 }] }, 5000)).toBe(now);
  });
});
