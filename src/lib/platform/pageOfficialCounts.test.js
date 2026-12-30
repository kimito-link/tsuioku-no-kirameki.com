/** @vitest-environment happy-dom */
// ページに出ているのに追憶に出ていなかった数(2026-12-29・全サービスの本物のページで計測)。形は実測のまま、数と名前は差し替え。
import { describe, expect, it, vi } from 'vitest';
import { followerSampleFromDom, followerSampleFromTcDocument } from './followerCountSample.js';
import { videoOfficialMetricRows } from './marketingVideoChapter.js';
import { panelExtraChips, videoVenueItems } from './platformMetrics.js';
import { parseMxLiveStats, parseWwLiveStats } from './platformStats.js';
import { createKkVodCommentSeed, parseKickChannelVideo } from '../kick/kkVodCommentSeed.js';
import { parseMxMovieInfo } from '../mixch/mxMovieCommentFeed.js';
import { readTcPageInfo } from '../twitcasting/tcPageInfo.js';
import { createTwVodCommentSeed } from '../twitch/twVodCommentSeed.js';
import { likesLabelFor } from '../videoWatch/videoOfficialMetrics.js';
import { videoCardExportSnapshot } from '../videoWatch/videoCardMarketingSource.js';
import { videoTopStatsHtml, videoTopStatsModel } from '../videoWatch/videoTopStats.js';
import { buildVodVideoWatchCardModel } from '../videoWatch/videoWatchCard.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { createWwArchiveCommentSeed } from '../whowatch/wwArchiveSeed.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';

/** 横の欄の一番上に出る数(録画・動画) */
function topStats(page, extra) {
  const read = readVodWatchDom(document, page, extra);
  const card = buildVodVideoWatchCardModel({ ...page, viewCount: read.viewCount, videoAuthors: read.authors, facts: read.facts });
  const m = videoTopStatsModel(card);
  return { views: m?.views, ...Object.fromEntries((m?.chips || []).map((c) => [c.label, c.value])) };
}
const chips = (id, facts) => Object.fromEntries(panelExtraChips(id, facts).map((c) => [c.label, c.text]));

describe('録画・動画', () => {
  it('Twitch: 再生数とフォロワー数を、最初のコメントと同じ1回の問い合わせで読む', async () => {
    document.body.innerHTML = '';
    const gql = vi.fn(async () => ({ data: { video: { viewCount: 7662, owner: { followers: { totalCount: 22864 } }, comments: { edges: [], pageInfo: { hasNextPage: false } } } } }));
    const onLoaded = vi.fn();
    const seed = createTwVodCommentSeed({ gql, onLoaded });
    await seed.ensure('123');
    expect(gql).toHaveBeenCalledTimes(1);
    expect(gql.mock.calls[0][0].query).toContain('viewCount');
    expect(onLoaded).toHaveBeenCalledTimes(1); // コメントが無い録画でも、数が読めたら描き直す
    expect(topStats({ platform: 'twitch', videoId: '123' }, { counts: seed.counts('123') })).toMatchObject({ views: 7662, フォロワー: 22864 });
  });
  it('Kick: 録画の一覧の viewer_count を再生数に使う。0 回は 0 と出す', async () => {
    const list = { data: [{ id: 'aa-1', start_time: '2026-12-29T00:00:00Z', duration: 60, viewer_count: 0 }, { id: 'aa-2', start_time: '2026-12-28T00:00:00Z', duration: 60, viewer_count: 908 }] };
    expect(parseKickChannelVideo(list, 'aa-2')?.views).toBe(908);
    const v = parseKickChannelVideo(list, 'aa-1');
    const seed = createKkVodCommentSeed({
      resolve: async () => ({ startMs: v.startMs, durationSec: v.durationSec, chatIds: ['1'], counts: { views: v.views, followers: 2938 } }),
      fetchJson: async () => ({ data: { messages: [] } }),
      sleep: async () => {},
    });
    await seed.ensure('aa-1');
    expect(topStats({ platform: 'kick', videoId: 'aa-1' }, { counts: seed.counts('aa-1') })).toMatchObject({ views: 0, フォロワー: 2938 });
  });
  it('ツイキャス: 録画のページの総視聴者・コメント数・サポーター数', () => {
    document.body.innerHTML = '<div id="comment-list-app" data-movie-id="510"></div><div class="tw-player-meta__status"><span class="tw-player-meta__status_item" aria-label="総視聴者: 206">206</span></div>'
      + '<a href="/abc/moviecomment/509"><span>9</span></a><a href="/abc/moviecomment/510"><span>103</span></a>'
      + '<li class="tw-user-nav2-secondary-item"><a href="/abc/backers/">サポーター<span class="tw-user-nav-list-count">1.3k</span></a></li>';
    expect(readTcPageInfo(document, 'abc').stats).toMatchObject({ totalViews: 206, commentTotal: 103 });
    expect(topStats({ platform: 'twitcasting', videoId: '510', ownerId: 'abc' })).toMatchObject({ views: 206, コメント: 103, サポーター: 1300 });
  });
  it('ツイキャスの録画: 縮めたサポーター数は万人、細かい数はそのまま', () => {
    const page = { platform: 'twitcasting', videoId: '510', ownerId: 'abc' };
    const supporter = (countText) => {
      document.body.innerHTML = '<div id="comment-list-app" data-movie-id="510"></div>'
        + '<li class="tw-user-nav2-secondary-item"><a href="/abc/backers/">サポーター<span class="tw-user-nav-list-count">' + countText + '</span></a></li>';
      const read = readVodWatchDom(document, page);
      const card = buildVodVideoWatchCardModel({ ...page, videoAuthors: read.authors, facts: read.facts, broadcasterCount: read.broadcasterCount });
      const chip = videoTopStatsModel(card)?.chips.find((c) => c.label === 'サポーター');
      return { value: chip?.value, html: videoTopStatsHtml(card) };
    };
    const rounded = supporter('44.2k');
    expect(rounded.value).toBe('4.42万人');
    expect(rounded.html).toContain('4.42万人');
    const exact = supporter('1,234');
    expect(exact.value).toBe(1234);
    expect(exact.html).toContain('1,234');
    const followers = buildVodVideoWatchCardModel({
      platform: 'whowatch',
      videoId: '1',
      facts: { followers: 44200 },
      broadcasterCount: { count: 44200, rounded: true, raw: '44.2k' },
    });
    expect(videoTopStatsModel(followers)?.chips.find((c) => c.key === 'followers')?.value).toBe('4.42万人');
    const followersExact = buildVodVideoWatchCardModel({
      platform: 'whowatch',
      videoId: '1',
      facts: { followers: 1234 },
      broadcasterCount: { count: 1234, rounded: false },
    });
    expect(videoTopStatsModel(followersExact)?.chips.find((c) => c.key === 'followers')?.value).toBe(1234);
  });
  it('縮めた人数は、会場の帯とマーケのレポートでも横の欄と同じ文。細かい数はそのまま', () => {
    const inVenue = (facts) => {
      const i = videoVenueItems({ platform: 'twitcasting', ...facts }).find((x) => x.key === 'supporters' || x.key === 'followers');
      return `${i?.text}${i?.unit}`;
    };
    const rounded = { count: 263800, rounded: true, raw: '263.8k' };
    expect(inVenue({ supporters: 263800, broadcasterCount: rounded })).toBe('26.38万人');
    expect(inVenue({ followerCount: 263800, broadcasterCount: rounded })).toBe('26.38万人');
    expect(inVenue({ supporters: 857 })).toBe('857');
    expect(inVenue({ followerCount: 7207, broadcasterCount: rounded })).toBe('7,207人');
    const card = buildVodVideoWatchCardModel({ platform: 'twitcasting', videoId: '510', facts: { extras: { supporters: 263800 } }, broadcasterCount: rounded });
    const snap = videoCardExportSnapshot({ card });
    const row = videoOfficialMetricRows('twitcasting', snap?.platformFacts).find((r) => r.key === 'supporters');
    expect(row).toMatchObject({ value: 263800, text: '26.38万人' });
  });
  it('YouTube の動画: 上の登録者数も、頭の「678万人」と同じ文', () => {
    const top = (broadcasterCount) => videoTopStatsModel(buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', facts: { followers: broadcasterCount.count }, broadcasterCount }))
      ?.chips.find((c) => c.key === 'followers')?.value;
    expect(top({ count: 6780000, rounded: true, raw: '678万' })).toBe('678万人');
    expect(top({ count: 326, rounded: false })).toBe(326);
  });
  it('ふわっち: 過去の配信のコメント数・アイテム数・フォロワー数', async () => {
    document.body.innerHTML = '<div class="follow"><span class="label">フォロー</span><span class="number">1,913</span></div><div class="follower"><span class="label">フォロワー</span><span class="number">7,209</span></div>';
    const seed = createWwArchiveCommentSeed({ getJson: async () => ({ archive_play_count: 111, comments: [], live: { id: 77, comment_count: 8958, item_count: 66 } }) });
    await seed.ensure('77');
    expect(topStats({ platform: 'whowatch', videoId: '77' }, { pageInfo: seed.info('77'), commentTotal: seed.total('77') }))
      .toMatchObject({ views: 111, コメント: 8958, アイテム: 66, フォロワー: 7209 });
  });
  it('ミクチャ: 動画のいいねと投稿者のファン数', () => {
    document.body.innerHTML = '';
    const info = parseMxMovieInfo({ movie: { userId: '12', title: 't', userName: 'n', favCount: 9 }, ownerInfo: { fan: 2608, view: 114848 } });
    expect(topStats({ platform: 'mixch', videoId: 'Wl' }, { pageInfo: info })).toMatchObject({ いいね: 9, ファン: 2608, views: null });
  });
});

describe('配信中', () => {
  it('ふわっち: ナイス数とコメント数(配信中の live.comment_count は 0 なので使わない)', () => {
    const official = parseWwLiveStats({ comment_count: 206, live: { comment_count: 0, total_view_count: 2142, nice_info: { total_count: 1652 } } });
    expect(chips('whowatch', { official })).toMatchObject({ コメント: '206', ナイス: '1,652', 累計視聴: '2,142' });
  });
  it('ミクチャ: コメント数', () => {
    expect(chips('mixch', { official: parseMxLiveStats({ liveInfo: { comments: 139 }, broadcasterInfo: { fan: 28120 } }) })).toMatchObject({ コメント: '139' });
  });
  it('ツイキャス: 縮めて書いてあるサポーター数も出す。細かい数に見せない', () => {
    document.body.innerHTML = '<li class="tw-user-nav2-secondary-item"><a href="/c:x/backers/">サポーター<span class="tw-user-nav-list-count">44.2k</span></a></li>';
    const s = followerSampleFromTcDocument(document);
    expect(s).toMatchObject({ count: 44200, rounded: true });
    expect(chips('twitcasting', { followerCount: s?.count, followerRaw: s?.raw })).toMatchObject({ サポーター: '4.42万人' });
  });
  it('ふわっち: フォロー中の数をフォロワーにしない', () => {
    document.body.innerHTML = '<div class="follow"><span class="number">3</span></div>';
    expect(followerSampleFromDom(document, 'whowatch')).toBeNull();
  });
  it('ふわっち: コラボの相手のフォロワー数を、配信者の数にしない', () => {
    document.body.innerHTML = '<collabo-user-list><div class="follower"><span class="number">1,140</span></div></collabo-user-list><div class="follower"><span class="number">5,549</span></div>';
    expect(followerSampleFromDom(document, 'whowatch')?.count).toBe(5549);
  });
});

it('いいねの呼び方は、そのサービスのページの言葉', () => {
  expect(['youtube', 'niconico', 'tiktok', 'mixch', 'whowatch', 'instagram'].map(likesLabelFor)).toEqual(['高評価', 'いいね', 'いいね', 'いいね', 'ナイス', 'いいね']);
});
