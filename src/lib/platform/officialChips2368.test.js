import { describe, it, expect } from 'vitest';
import { panelExtraChips, venueItemsForPlatform, videoVenueItems } from './platformMetrics.js';
import { parseSrEventStats, normalizePlatformStats } from './platformStats.js';
import { videoTopStatsModel } from '../videoWatch/videoTopStats.js';
import { VIDEO_OFFICIAL_CONCEPTS } from '../videoWatch/videoOfficialMetrics.js';
import { videoOfficialMetricRows } from './marketingVideoChapter.js';
import { tiktokVideoStatsFromDoc } from '../videoWatch/vodCommentsFromDom.js';
import { parseNicoVideoWatchMeta } from '../niconico/nicoVideoWatchMeta.js';
import { buildOfficialNicoStatsStripDigest } from '../officialNicoStatsStripDigest.js';
import { buildStatCardsMirrorSnapshot } from '../statCardsMirror.js';
import { buildVenueStatStripModel } from '../venueStatStrip.js';
import { parseTtLikeTotal } from '../tiktok/ttParse.js';
import { tcMpFromDoc } from '../twitcasting/tcPageInfo.js';
import { mergeYtStreamSummary } from '../youtube/ytStreamStorePolicy.js';
import { slimSummaryForStorage, summaryFactsSignature } from '../youtube/ytSplitPersist.js';
import { createVenueStatSelfPoller } from '../venueStatCardsSelf.js';

describe('officialChips2368: items (a)-(f)', () => {
  it('(a) shows follower/subscriber/supporter chip in live POP and Venue when available, omits when absent', () => {
    const ytChips = panelExtraChips('youtube', { followerCount: 9450000, followerRaw: '945万' });
    expect(ytChips.find((c) => c.key === 'followers')).toMatchObject({ label: 'チャンネル登録者', text: '945万人' });

    const twChips = panelExtraChips('twitch', { followerCount: 457000 });
    expect(twChips.find((c) => c.key === 'followers')).toMatchObject({ label: 'フォロワー', text: '457,000人' });

    const tcChips = panelExtraChips('twitcasting', { followerCount: 8700 });
    expect(tcChips.find((c) => c.key === 'followers')).toMatchObject({ label: 'サポーター', text: '8,700人' });

    const emptyChips = panelExtraChips('youtube', {});
    expect(emptyChips.find((c) => c.key === 'followers')).toBeUndefined();

    const venueItems = venueItemsForPlatform('kick', {
      records: { text: '10', isPlaceholder: false },
      concurrent: { text: '100', isPlaceholder: false },
      streamAge: { text: '5分', isPlaceholder: false },
      facts: { followerCount: 62000 },
    });
    expect(venueItems?.find((i) => i.key === 'followers')).toMatchObject({ label: 'フォロワー', text: '62,000人' });
  });

  it('(a) shows follower chip in video POP, Venue, and Marketing HTML', () => {
    const top = videoTopStatsModel({ platform: 'youtube', viewCount: 1000, facts: { followers: 120000 } });
    expect(top?.chips.find((c) => c.key === 'followers')).toMatchObject({ label: 'チャンネル登録者', value: 120000, unit: '人' });

    const vItems = videoVenueItems({ platform: 'twitch', viewCount: 500, followers: 1189000 });
    expect(vItems.find((i) => i.key === 'followers')).toMatchObject({ label: 'フォロワー', text: '1,189,000', unit: '人' });

    const rows = videoOfficialMetricRows('youtube', { views: 1000, followers: 120000 });
    expect(rows.find((r) => r.key === 'followers')).toMatchObject({ label: 'チャンネル登録者', value: 120000 });
  });

  it('(b) shows YouTube Live likes and TikTok Live likes (and parses WebcastLikeMessage total)', () => {
    const ytLive = panelExtraChips('youtube', { contentKind: 'live', likeCount: 1220000 });
    expect(ytLive.find((c) => c.key === 'likes')).toMatchObject({ label: '高評価', text: '1,220,000' });

    const ttLive = panelExtraChips('tiktok', { official: normalizePlatformStats({ likes: 54321 }) });
    expect(ttLive.find((c) => c.key === 'likes')).toMatchObject({ label: 'いいね', text: '54,321' });

    // Protobuf field 4 (wire type 0 = tag 0x20) value 300 (varint 0xac 0x02)
    // field 2 = 今回の数(15)・field 3 = 累計(300)。累計を読む
    expect(parseTtLikeTotal(new Uint8Array([0x10, 0x0f, 0x18, 0xac, 0x02]))).toBe(300);
    expect(parseTtLikeTotal(new Uint8Array([0x10, 0x0f]))).toBeNull();
    expect(parseTtLikeTotal(new Uint8Array([]))).toBeNull();
  });

  it('(c) parses and displays TwitCasting MP in live and VOD', () => {
    const fakeDoc = {
      querySelector: (sel) => (sel === '.tw-movie-mp' ? { textContent: 'MP 2839', getAttribute: () => null } : null),
      querySelectorAll: () => [],
    };
    expect(tcMpFromDoc(/** @type {any} */ (fakeDoc))).toBe(2839);

    const liveChips = panelExtraChips('twitcasting', { official: normalizePlatformStats({ moviePoint: 2839 }) });
    expect(liveChips.find((c) => c.key === 'moviePoint')).toMatchObject({ label: 'MP', text: '2,839' });

    const vodTop = videoTopStatsModel({ platform: 'twitcasting', viewCount: 5230, facts: { mp: 9003 } });
    expect(vodTop?.chips.find((c) => c.key === 'mp')).toMatchObject({ label: 'MP', value: 9003 });

    const vodVenue = videoVenueItems({ platform: 'twitcasting', viewCount: 5230, mp: 9003 });
    expect(vodVenue.find((i) => i.key === 'mp')).toMatchObject({ label: 'MP', text: '9,003' });
  });

  it('(d) enriches SHOWROOM eventRank chip with upper gap and remaining days', () => {
    const nowMs = Date.UTC(2026, 11, 4, 0, 0, 0);
    const endedAtSec = Math.floor((nowMs + 2 * 86_400_000) / 1000);
    const stats = parseSrEventStats(
      { event: { event_name: 'カラオケ', ended_at: endedAtSec, ranking: { rank: 130, point: 0, gap: 1 } } },
      nowMs,
    );
    expect(stats?.eventRemainingDays).toBe(2);
    const chips = panelExtraChips('showroom', { official: stats });
    expect(chips.find((c) => c.key === 'eventRank')?.text).toBe('130位（上+1pt・残2日）');
  });

  it('(e) enables TikTok bookmarks (保存) and Niconico video ads (ニコニ広告)', () => {
    expect(VIDEO_OFFICIAL_CONCEPTS.tiktok.bookmarks).toBe(true);
    expect(VIDEO_OFFICIAL_CONCEPTS.niconico.ads).toBe(true);

    const ttDoc = {
      querySelector: () => ({
        textContent: JSON.stringify({
          __DEFAULT_SCOPE__: {
            'webapp.video-detail': {
              itemInfo: {
                itemStruct: {
                  id: '7712416603433913652',
                  stats: { playCount: 2700000, diggCount: 162500, commentCount: 290, shareCount: 873, collectCount: 6261 },
                  authorStats: { followerCount: 50000 },
                },
              },
            },
          },
        }),
      }),
    };
    const st = tiktokVideoStatsFromDoc(/** @type {any} */ (ttDoc), '7712416603433913652');
    expect(st.bookmarks).toBe(6261);
    expect(st.followers).toBe(50000);

    const ttTop = videoTopStatsModel({ platform: 'tiktok', viewCount: 2700000, facts: st });
    expect(ttTop?.chips.find((c) => c.key === 'bookmarks')).toMatchObject({ label: '保存', value: 6261 });

    const nicoMeta = parseNicoVideoWatchMeta(
      { video: { id: 'sm9', count: { view: 1000, comment: 20, mylist: 5, like: 3 } }, nicoad: { totalPoint: 23000 } },
      null,
    );
    expect(nicoMeta.facts?.ads).toBe(23000);
    const nicoVenue = videoVenueItems({ platform: 'niconico', viewCount: 1000, ads: 23000 });
    expect(nicoVenue.find((i) => i.key === 'ads')).toMatchObject({ label: 'ニコニ広告', text: '23,000', unit: 'pt' });
  });

  it('(f) carries Niconico Live timeshift reservation count and followers through digest, mirror, and venue strip', () => {
    const digest = buildOfficialNicoStatsStripDigest({
      liveId: 'lv351895348',
      officialViewerCount: 1774,
      officialCommentCount: 3389,
      officialTimeshiftReserves: 12,
      broadcasterFollowerCount: 500,
    });
    expect(digest?.timeshiftReserves).toEqual({ text: '12', isPlaceholder: false });
    expect(digest?.followers).toEqual({ text: '500', isPlaceholder: false });

    const snap = buildStatCardsMirrorSnapshot(
      {
        liveId: 'lv351895348',
        recordsText: '10',
        snapshotForOfficial: { liveId: 'lv351895348', officialTimeshiftReserves: 12, broadcasterFollowerCount: 500 },
      },
      { nowMs: 1000 },
    );
    const model = buildVenueStatStripModel(snap, { liveId: 'lv351895348', nowMs: 2000 });
    expect(model.items.find((i) => i.key === 'timeshiftReserves')).toMatchObject({ label: 'TS予約', text: '12' });
    expect(model.items.find((i) => i.key === 'followers')).toMatchObject({ label: 'フォロワー', text: '500人' });

    // Omitted when absent
    const snapEmpty = buildStatCardsMirrorSnapshot({ liveId: 'lv351895348', snapshotForOfficial: { liveId: 'lv351895348' } }, { nowMs: 1000 });
    const modelEmpty = buildVenueStatStripModel(snapEmpty, { liveId: 'lv351895348', nowMs: 2000 });
    expect(modelEmpty.items.find((i) => i.key === 'timeshiftReserves')).toBeUndefined();
    expect(modelEmpty.items.find((i) => i.key === 'followers')).toBeUndefined();
  });

  it('persists YouTube Live slotLikeCount & followerSamples through mergeYtStreamSummary and slimSummaryForStorage', () => {
    const merged = mergeYtStreamSummary(
      null,
      {
        videoId: 'Dxi1CRQMQZo',
        contentKind: 'live',
        slotLikeCount: 1227908,
        followerSample: { count: 9460000, rounded: true, raw: '946万', noun: 'チャンネル登録者', source: 'rounded', at: 1000 },
      },
      1000,
    );
    expect(merged.slotLikeCount).toBe(1227908);
    expect(merged.followerSamples?.length).toBe(1);

    const slim = slimSummaryForStorage(merged);
    expect(slim?.slotLikeCount).toBe(1227908);
    expect(Array.isArray(slim?.followerSamples)).toBe(true);
    expect(slim?.followerSamples?.[0]?.count).toBe(9460000);
  });

  it('computes SHOWROOM eventRemainingDays from remain_time when ended_at is absent', () => {
    const st = parseSrEventStats({ event: { event_name: 'テスト', remain_time: 172800, ranking: { rank: 5, point: 100, gap: 50 } } });
    expect(st?.eventRemainingDays).toBe(2);
    const chips = panelExtraChips('showroom', { official: st });
    expect(chips.find((c) => c.key === 'eventRank')?.text).toBe('5位（上+50pt・残2日）');
  });

  it('summaryFactsSignature reacts to platformStats.eventRemainingDays and followerSamples so 1s throttle never drops them', () => {
    const base = { contentKind: 'live', platformStats: { eventRank: 1, eventGap: 400000 } };
    const withRem = { contentKind: 'live', platformStats: { eventRank: 1, eventGap: 400000, eventRemainingDays: 3 } };
    expect(summaryFactsSignature(withRem)).not.toBe(summaryFactsSignature(base));

    const withFol = { contentKind: 'live', slotLikeCount: 100, followerSamples: [{ count: 9460000 }] };
    const withoutFol = { contentKind: 'live', slotLikeCount: 100 };
    expect(summaryFactsSignature(withFol)).not.toBe(summaryFactsSignature(withoutFol));
  });

  it('venueStatCardsSelf.pokeIfSourceChanged pokes on both ytm:sum:v1: and sum:v1: keys', () => {
    const poller = createVenueStatSelfPoller({ fetchSource: () => null, onSnap: () => {} });
    expect(poller.pokeIfSourceChanged({ 'sum:v1:Dxi1CRQMQZo': { newValue: {} } })).toBe(true);
    expect(poller.pokeIfSourceChanged({ 'ytm:sum:v1:sr.circle2025_0984.23766967': { newValue: {} } })).toBe(true);
    expect(poller.pokeIfSourceChanged({ unrelated_key: { newValue: 1 } })).toBe(false);
  });
});
