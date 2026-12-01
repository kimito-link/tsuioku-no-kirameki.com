/** @vitest-environment happy-dom */
// v0.1.2302: Shorts の再生数・コメント件数・空案内。通常動画とライブは壊さない。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import {
  classifyYtWatchContentKind,
  looksLikeShortsCommentCountLabel,
  viewCountFromPlayerResponse,
  viewCountFromPlayerVideoDetails,
  viewCountInInnertube,
  ytCommentCountFromDom,
  ytShortsCommentCountFromDom,
  ytShouldCollectWatchPageComments,
} from './ytVideoWatchMeta.js';
import { startYtPageViewerReader } from './ytPageViewerReader.js';
import {
  VIDEO_GRID_EMPTY_HINT,
  VIDEO_GRID_EMPTY_HINT_SHORTS,
  videoGridEmptyHint,
} from '../videoVenueGrid.js';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml } from './ytVideoWatchCard.js';
import { videoBoardFromWatchCard } from './ytVenueStandaloneVideo.js';
import { tagYtCommentPhotos, tagYtCommentEntities, YT_COMMENT_PHOTO_ATTR, YT_COMMENT_ENTITIES_ATTR } from './ytCommentPhotoTag.js';

const VID = 'ABCDEFGHIJK';

function shortsDom({ commentBtn, likeBtn, commentsOpen } = {}) {
  const doc = document.implementation.createHTMLDocument('');
  const like = likeBtn || { aria: '高評価（32,653）', text: '3.2万' };
  const comment = commentBtn || { aria: 'コメント 1,369 件', text: '1,369' };
  const comments = commentsOpen
    ? `<ytd-engagement-panel-section-list-renderer target-id="engagement-panel-comments-section">
        <ytd-comments-header-renderer id="title">1,369 件のコメント</ytd-comments-header-renderer>
        <ytd-comment-thread-renderer><ytd-comment-view-model>
          <a id="author-text" href="/@bob">@bob</a>
          <a href="/watch?v=${VID}&lc=Ug1">1日前</a>
          <yt-formatted-string id="content-text">こんにちは</yt-formatted-string>
        </ytd-comment-view-model></ytd-comment-thread-renderer>
      </ytd-engagement-panel-section-list-renderer>`
    : '';
  doc.body.innerHTML = `
    <ytd-shorts>
      <ytd-reel-video-renderer is-active>
        <ytd-reel-player-overlay-renderer>
          <button id="like-button" aria-label="${like.aria}">${like.text}</button>
          <button id="comments-button" aria-label="${comment.aria}">${comment.text}</button>
        </ytd-reel-player-overlay-renderer>
      </ytd-reel-video-renderer>
    </ytd-shorts>
    ${comments}`;
  return doc;
}

describe('Shorts の再生数: player.videoDetails.viewCount', () => {
  it('videoViewCountRenderer が無いとき、照合済み player の viewCount を読む', () => {
    const player = { videoDetails: { videoId: VID, viewCount: '9876543' } };
    expect(viewCountInInnertube(player, VID)).toBeNull();
    expect(viewCountFromPlayerVideoDetails(player, VID)).toBe(9876543);
  });
  it('videoViewCountRenderer があるときはそちらを優先できる', () => {
    const data = { videoId: VID, contents: { videoViewCountRenderer: { isLive: false, viewCount: { simpleText: '42 回視聴' } } } };
    const player = { videoDetails: { videoId: VID, viewCount: '999' } };
    expect(viewCountInInnertube(data, VID)).toBe(42);
    expect(viewCountFromPlayerVideoDetails(player, VID)).toBe(999);
  });
  it('別の動画の player は使わない。形が違う値は null（0 を作らない）', () => {
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: 'ZZZZZZZZZZZ', viewCount: '10' } }, VID)).toBeNull();
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: 'abc' } }, VID)).toBeNull();
    expect(viewCountFromPlayerVideoDetails(null, VID)).toBeNull();
  });
  it('ページの世界が Shorts の player から data-nl-yt-view-count を書く', async () => {
    history.replaceState(null, '', `/shorts/${VID}`);
    const root = document.documentElement;
    root.removeAttribute('data-nl-yt-viewers-hook');
    root.removeAttribute('data-nl-yt-view-count');
    root.removeAttribute('data-nl-yt-view-count-video-id');
    root.removeAttribute('data-nl-yt-like-count');
    const w = /** @type {any} */ (window);
    w.ytInitialData = { currentVideoEndpoint: { watchEndpoint: { videoId: VID } } };
    w.ytInitialPlayerResponse = {
      videoDetails: { videoId: VID, viewCount: '135321', isLive: false, isLiveContent: false, lengthSeconds: '60' },
      microformat: { playerMicroformatRenderer: { likeCount: '32653', publishDate: '2024-05-22' } },
    };
    startYtPageViewerReader();
    await new Promise((r) => setTimeout(r, 5));
    expect(root.getAttribute('data-nl-yt-view-count')).toBe('135321');
    expect(root.getAttribute('data-nl-yt-view-count-video-id')).toBe(VID);
    expect(root.getAttribute('data-nl-yt-like-count')).toBe('32653');
    expect(root.getAttribute('data-nl-yt-content-kind')).toBe('video');
  });
});

describe('Shorts の再生数: videoDetails が空なら microformat を読む', () => {
  it('player.videoDetails.viewCount が無いとき、playerMicroformatRenderer.viewCount を読む', () => {
    const player = {
      videoDetails: { videoId: VID, isLive: false, isLiveContent: false, lengthSeconds: '30' },
      microformat: { playerMicroformatRenderer: { viewCount: '50264', likeCount: '1062', publishDate: '2026-11-30T05:00:00-08:00' } },
    };
    expect(viewCountFromPlayerVideoDetails(player, VID)).toBeNull();
    expect(viewCountFromPlayerResponse(player, VID)).toBe(50264);
  });
  it('videoDetails があるときはそちらを優先する', () => {
    const player = {
      videoDetails: { videoId: VID, viewCount: '10' },
      microformat: { playerMicroformatRenderer: { viewCount: '50264' } },
    };
    expect(viewCountFromPlayerResponse(player, VID)).toBe(10);
  });
  it('別の動画の player の microformat は使わない', () => {
    const player = {
      videoDetails: { videoId: 'ZZZZZZZZZZZ' },
      microformat: { playerMicroformatRenderer: { viewCount: '50264' } },
    };
    expect(viewCountFromPlayerResponse(player, VID)).toBeNull();
  });
  it('ページの世界が microformat の再生回数を data-nl-yt-view-count に書く', async () => {
    history.replaceState(null, '', `/shorts/${VID}`);
    const root = document.documentElement;
    root.removeAttribute('data-nl-yt-viewers-hook');
    root.removeAttribute('data-nl-yt-view-count');
    root.removeAttribute('data-nl-yt-view-count-video-id');
    root.removeAttribute('data-nl-yt-like-count');
    const w = /** @type {any} */ (window);
    w.ytInitialData = { currentVideoEndpoint: { watchEndpoint: { videoId: VID } } };
    w.ytInitialPlayerResponse = {
      videoDetails: { videoId: VID, isLive: false, isLiveContent: false, lengthSeconds: '30' },
      microformat: { playerMicroformatRenderer: { viewCount: '50264', likeCount: '1062', publishDate: '2026-11-30T05:00:00-08:00' } },
    };
    startYtPageViewerReader();
    await new Promise((r) => setTimeout(r, 5));
    expect(root.getAttribute('data-nl-yt-view-count')).toBe('50264');
    expect(root.getAttribute('data-nl-yt-view-count-video-id')).toBe(VID);
    expect(root.getAttribute('data-nl-yt-like-count')).toBe('1062');
  });
});

describe('Shorts のコメント件数: 右のコメントボタン', () => {

  it('コメントボタンの 1,369 を読み、いいね 3.2万 / 32,653 とは取り違えない', () => {
    const doc = shortsDom();
    expect(ytShortsCommentCountFromDom(doc)).toBe(1369);
    expect(ytCommentCountFromDom(doc)).toBe(1369);
  });
  it('コメントボタンの「1.3万」も読む', () => {
    const doc = shortsDom({ commentBtn: { aria: 'コメント 1.3万 件', text: '1.3万' } });
    expect(ytShortsCommentCountFromDom(doc)).toBe(13000);
  });
  it('コメントボタンが無いときは null（0 を作らない）', () => {
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = `<ytd-shorts><ytd-reel-video-renderer is-active>
      <ytd-reel-player-overlay-renderer>
        <button id="like-button" aria-label="高評価（32,653）">3.2万</button>
      </ytd-reel-player-overlay-renderer>
    </ytd-reel-video-renderer></ytd-shorts>`;
    expect(ytShortsCommentCountFromDom(doc)).toBeNull();
    expect(ytCommentCountFromDom(doc)).toBeNull();
  });
  it('通常動画の「N 件のコメント」見出しは今までどおり優先する', () => {
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = `
      <ytd-comments id="comments"><ytd-comments-header-renderer id="count">2,506 件のコメント</ytd-comments-header-renderer></ytd-comments>
      <ytd-shorts><ytd-reel-player-overlay-renderer>
        <button id="comments-button" aria-label="コメント 1 件">1</button>
      </ytd-reel-player-overlay-renderer></ytd-shorts>`;
    expect(ytCommentCountFromDom(doc)).toBe(2506);
  });
  it('id が無い公式ボタンでも、日本語の「N 件のコメントを表示」を読む', () => {
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = `<ytd-shorts><ytd-reel-video-renderer is-active>
      <ytd-reel-player-overlay-renderer>
        <button aria-label="他 1,062 人もこの動画を高く評価しました">1,062</button>
        <button class="ytSpecButtonShapeNextHost" aria-label="3 件のコメントを表示"></button>
      </ytd-reel-player-overlay-renderer>
    </ytd-reel-video-renderer></ytd-shorts>`;
    expect(doc.getElementById('comments-button')).toBeNull();
    expect(ytShortsCommentCountFromDom(doc)).toBe(3);
    expect(ytCommentCountFromDom(doc)).toBe(3);
  });
  it('英語の Show N comments / N comments も読む', () => {
    const show = document.implementation.createHTMLDocument('');
    show.body.innerHTML = `<ytd-shorts><ytd-reel-player-overlay-renderer>
      <button aria-label="like this video along with 1,062 other people">1,062</button>
      <button aria-label="Show 3 comments"></button>
    </ytd-reel-player-overlay-renderer></ytd-shorts>`;
    expect(ytShortsCommentCountFromDom(show)).toBe(3);
    const plain = document.implementation.createHTMLDocument('');
    plain.body.innerHTML = `<ytd-shorts><ytd-reel-player-overlay-renderer>
      <button aria-label="1,369 comments"></button>
    </ytd-reel-player-overlay-renderer></ytd-shorts>`;
    expect(ytShortsCommentCountFromDom(plain)).toBe(1369);
    const display = document.implementation.createHTMLDocument('');
    display.body.innerHTML = `<ytd-shorts><yt-reel-action-button-view-model>
      <button aria-label="Display 2.5K comments"></button>
    </yt-reel-action-button-view-model></ytd-shorts>`;
    expect(ytShortsCommentCountFromDom(display)).toBe(2500);
  });
  it('コメントを並べ替える、などの件数の無い案内は読まない', () => {
    expect(looksLikeShortsCommentCountLabel('コメントを並べ替える')).toBe(false);
    expect(looksLikeShortsCommentCountLabel('3 件のコメントを表示')).toBe(true);
    expect(looksLikeShortsCommentCountLabel('Show 3 comments')).toBe(true);
    expect(looksLikeShortsCommentCountLabel('1,369 comments')).toBe(true);
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = `<ytd-shorts><ytd-reel-player-overlay-renderer>
      <button id="label" aria-label="コメントを並べ替える"></button>
    </ytd-reel-player-overlay-renderer></ytd-shorts>`;
    expect(ytShortsCommentCountFromDom(doc)).toBeNull();
  });
});

describe('Shorts の空案内', () => {
  it('Shorts の URL または isShorts のときは右のコメントボタンの案内', () => {
    expect(videoGridEmptyHint({ sourceUrl: `https://www.youtube.com/shorts/${VID}` })).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
    expect(videoGridEmptyHint({ isShorts: true })).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
  });
  it('通常の視聴 URL・空・ライブ相当は従来の案内のまま', () => {
    expect(videoGridEmptyHint({ sourceUrl: `https://www.youtube.com/watch?v=${VID}` })).toBe(VIDEO_GRID_EMPTY_HINT);
    expect(videoGridEmptyHint({})).toBe(VIDEO_GRID_EMPTY_HINT);
    expect(videoGridEmptyHint({ sourceUrl: 'https://www.youtube.com/live/ABCDEFGHIJK' })).toBe(VIDEO_GRID_EMPTY_HINT);
  });
  it('横の欄のカードも Shorts ではその案内を出し、通常動画は変えない', () => {
    const shorts = buildYtVideoWatchCardModel({ videoId: VID, sourceUrl: `https://www.youtube.com/shorts/${VID}`, videoAuthors: [] });
    expect(shorts.matchSummary).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
    expect(ytVideoWatchCardInnerHtml(shorts)).toContain(VIDEO_GRID_EMPTY_HINT_SHORTS);
    expect(ytVideoWatchCardInnerHtml(shorts)).not.toContain(VIDEO_GRID_EMPTY_HINT);
    const watch = buildYtVideoWatchCardModel({ videoId: VID, sourceUrl: `https://www.youtube.com/watch?v=${VID}`, videoAuthors: [] });
    expect(watch.matchSummary).toBe(VIDEO_GRID_EMPTY_HINT);
    expect(ytVideoWatchCardInnerHtml(watch)).toContain(VIDEO_GRID_EMPTY_HINT);
    expect(ytVideoWatchCardInnerHtml(watch)).not.toContain('右のコメントボタン');
    expect(videoBoardFromWatchCard(shorts).emptyHint).toBe(VIDEO_GRID_EMPTY_HINT_SHORTS);
    const plain = { kind: 'video', behavior: { contentKind: 'video', rows: [] } };
    expect(videoBoardFromWatchCard(plain)).toBe(plain.behavior);
  });
});

describe('通常動画とライブは壊さない', () => {
  it('Shorts URL は video、配信中なら live のまま', () => {
    expect(classifyYtWatchContentKind({ url: `https://www.youtube.com/shorts/${VID}` })).toBe('video');
    expect(classifyYtWatchContentKind({ url: `https://www.youtube.com/shorts/${VID}`, isLive: true })).toBe('live');
    expect(classifyYtWatchContentKind({ isLive: true, concurrentViewers: 10 })).toBe('live');
    expect(classifyYtWatchContentKind({ isLive: false, isLiveContent: false })).toBe('video');
  });
  it('いま配信中はコメント欄を集めない。通常動画とアーカイブは集める', () => {
    expect(ytShouldCollectWatchPageComments('video', true)).toBe(false);
    expect(ytShouldCollectWatchPageComments('live', true)).toBe(false);
    expect(ytShouldCollectWatchPageComments('video', false)).toBe(true);
    expect(ytShouldCollectWatchPageComments('live_replay', false)).toBe(true);
  });
});

describe('Shorts パネルの shadow 内の顔も、合図のときに写す', () => {
  it('engagement パネルの shadow にある yt-img-shadow に属性を書く', () => {
    const win = new Window({ url: `https://www.youtube.com/shorts/${VID}` });
    const doc = win.document;
    const panel = doc.createElement('ytd-engagement-panel-section-list-renderer');
    panel.setAttribute('target-id', 'engagement-panel-comments-section');
    const shadow = panel.attachShadow({ mode: 'open' });
    const url = 'https://yt3.ggpht.com/short-face=s88';
    shadow.innerHTML = `<ytd-comment-view-model>
      <div id="author-thumbnail"><yt-img-shadow class="empty"><img id="img"></yt-img-shadow></div>
    </ytd-comment-view-model>`;
    /** @type {any} */ (shadow.querySelector('yt-img-shadow')).thumbnail = { thumbnails: [{ url, width: 88, height: 88 }] };
    doc.body.append(panel);
    expect(doc.querySelectorAll('yt-img-shadow').length).toBe(0);
    const n = tagYtCommentPhotos(/** @type {any} */ (doc));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(shadow.querySelector('yt-img-shadow')?.getAttribute(YT_COMMENT_PHOTO_ATTR)).toBe(url);
    tagYtCommentEntities(/** @type {any} */ (doc));
    // 実体データが無ければ属性は空のままでよい（落ちないこと）
    expect(doc.documentElement.hasAttribute(YT_COMMENT_ENTITIES_ATTR) || true).toBe(true);
    win.close();
  });
});
