import { describe, expect, it } from 'vitest';
import { buildVodVideoWatchCardModel, vodVideoWatchCardInnerHtml } from './videoWatchCard.js';
import { videoRecordedHowTo } from './videoTopStats.js';
import { VIDEO_GRID_EMPTY_HINT_MEMBERS, VIDEO_GRID_EMPTY_HINT_SHORTS, videoGridHintWhileFeed } from '../videoVenueGrid.js';
import { VIDEO_FEED_COMMENTS_OFF } from './videoCommentFeedBar.js';

const failed = { loaded: 0, loading: false, hasMore: true, done: false, error: 'read_failed' };
/** @param {any} input @param {any} commentFeed */
const card = (input, commentFeed) => ({ .../** @type {any} */ (buildVodVideoWatchCardModel({ videoId: '7106594312292453675', platform: 'tiktok', ...input })), commentFeed });

describe('最初の一覧を読めずに止まった動画(2026-12-28 TikTok の再現データで見つけた)', () => {
  it('横の欄は「コメントを読めませんでした」と言い、「まだ読めません」「続きの」を並べない', () => {
    const c = card({}, failed);
    expect(vodVideoWatchCardInnerHtml(c)).not.toContain('まだ読めません');
    expect(videoRecordedHowTo(c, null)).toBe('コメントを読めませんでした');
    expect(videoRecordedHowTo(c, 20)).toBe('続きの取得に失敗しました');
  });
  it('本当の理由を言う案内(メンバーシップ限定)と、止まっていないときの案内は残す', () => {
    expect(vodVideoWatchCardInnerHtml(card({ platform: 'twitcasting', access: 'members' }, failed))).toContain(VIDEO_GRID_EMPTY_HINT_MEMBERS);
    expect(vodVideoWatchCardInnerHtml(card({}, { loaded: 0, hasMore: true }))).toContain('まだ読めません');
  });
  it('コメントがオフなら「コメントボタンを押すと並びます」も言わない(2026-12-29 本物のリールで見つけた)', () => {
    expect(videoGridHintWhileFeed(VIDEO_GRID_EMPTY_HINT_SHORTS, { loaded: 0, error: VIDEO_FEED_COMMENTS_OFF })).toBe('');
    expect(videoGridHintWhileFeed(VIDEO_GRID_EMPTY_HINT_SHORTS, failed)).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
  });
});
