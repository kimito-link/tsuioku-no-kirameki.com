import { describe, it, expect } from 'vitest';
import { Window } from 'happy-dom';
import { videoCommentFeedLine, videoCommentFeedMore } from '../videoWatch/videoCommentFeedBar.js';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml } from './ytVideoWatchCard.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_SEATS_SHOWN } from '../niconico/nicoVideoVenueHtml.js';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import { hydrateNicoVideoVenueMore } from '../../extension/hydrateNicoVideoVenueMore.js';

const NOW = Date.UTC(2026, 10, 28, 3, 0, 0);

function people(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `u${i}`,
    name: `n${i}`,
    channelUrl: `https://www.youtube.com/@n${i}`,
    commentCount: 1,
    pageOrder: i,
    comments: [{ text: `本文${i}` }],
  }));
}

describe('v0.1.2308 横の欄: 全部読む・続きを読む・件数は同じ文', () => {
  it('まだ何も無いときは全部読むと続きを読むの両方', () => {
    const html = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({ videoId: 'abcdefghijk' }));
    expect(html).toContain('data-yt-feed="all"');
    expect(html).toContain('コメントを全部読む');
    expect(html).toContain('data-yt-feed="more"');
    expect(html).toContain('コメントの続きを読む');
  });

  it('件数の文は会場と同じ videoCommentFeedLine', () => {
    const state = { loaded: 40, total: 491, hasMore: true };
    const model = buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', commentFeed: state });
    expect(model.feedText).toBe(videoCommentFeedLine(state).text);
    expect(model.feedText).toBe('全 491 件のうち 40 件を読み込みました');
    const html = ytVideoWatchCardInnerHtml(model);
    expect(html).toContain('全 491 件のうち 40 件を読み込みました');
    expect(html).toContain('コメントの続きを読む');
  });

  it('全部読んでいるあいだは止めるだけで、続きを読むは出さない', () => {
    const state = { loaded: 40, total: 491, loading: true, mode: 'all', hasMore: true };
    expect(videoCommentFeedMore(state)).toBeNull();
    const html = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', commentFeed: state }));
    expect(html).toContain('止める');
    expect(html).not.toContain('コメントの続きを読む');
  });

  it('上の階の続きが無いと分かったあとは続きを読むを出さない', () => {
    expect(videoCommentFeedMore({ loaded: 20, hasMore: false, done: false })).toBeNull();
    expect(videoCommentFeedMore({ loaded: 0, hasMore: false })).toMatchObject({ action: 'more' });
    expect(videoCommentFeedMore({})).toMatchObject({ label: 'コメントの続きを読む' });
  });
});

describe('v0.1.2308 気持ちの色の一覧はほか N 人で切らない', () => {
  it('30人は最初の24席と続きを見る。押すと残りを足す', () => {
    const board = buildViewerBehaviorBoard({ visiblePeople: people(30), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    const venue = buildNicoVideoVenue(board);
    expect(venue.seatCount).toBe(NICO_VIDEO_VENUE_SEATS_SHOWN);
    expect(venue.hiddenCount).toBe(6);
    const html = nicoVideoVenueInnerHtml(venue, 'youtube');
    expect(html).not.toContain('ほか');
    expect(html).not.toContain('<details');
    expect(html).toContain('続きを見る（あと 6 人）');
    expect(html.match(/class="nlsb-nvv__seat"/g)).toHaveLength(24);
    const w = new Window();
    const host = w.document.createElement('div');
    host.innerHTML = html;
    host.__nlsbBoard = board;
    w.document.body.appendChild(host);
    hydrateNicoVideoVenueMore(host);
    host.querySelector('[data-nl-nvv-more]').click();
    expect(host.querySelectorAll('.nlsb-nvv__seat')).toHaveLength(30);
    expect(host.querySelector('[data-nl-nvv-more]')).toBeNull();
    expect(host.textContent).not.toContain('ほか');
  });
});
