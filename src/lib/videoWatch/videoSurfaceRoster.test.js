/** @vitest-environment happy-dom */
// 顔がいるのに記録・会場が 0、マーケのボタンが毎フレームで点滅する、を戻さない。
import { describe, expect, it } from 'vitest';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { ytVideoCommentAuthorsFromDom, ytVideoCommentsFromDom } from '../youtube/ytVideoWatchMeta.js';
import { ytCommentScanSignature } from '../youtube/ytCommentScanGate.js';
import { buildNicoVideoWatchCardModel } from '../niconico/nicoVideoWatchCard.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { videoTopStatsModel } from './videoTopStats.js';
import { applyMarketingExportGate, shouldEarlyEnableMarketingButton } from '../marketingExportGate.js';
import {
  VIDEO_SURFACE_PLATFORMS,
  commentFeedSurfaceState,
  shouldMarkVideoWatch,
  videoSurfaceCountsAgree,
  videoSurfaceSnapshot,
} from './videoSurfaceRoster.js';

const VID = 'BBBBBBBBBBB';

function people(n, start = 0) {
  return Array.from({ length: n }, (_, i) => {
    const k = start + i;
    return {
      id: `user-${k}`,
      channelId: `user-${k}`,
      userId: `user-${k}`,
      name: `応援${k}`,
      avatarUrl: 'https://example.com/a.png',
      commentCount: 1,
    };
  });
}

function shadowThread(doc, name, text, mark) {
  const thread = doc.createElement('ytd-comment-thread-renderer');
  const threadShadow = thread.attachShadow({ mode: 'open' });
  const vm = doc.createElement('ytd-comment-view-model');
  const vmShadow = vm.attachShadow({ mode: 'open' });
  const author = doc.createElement('a');
  author.id = 'author-text';
  author.href = `/channel/UC${String(mark || 'a').repeat(22)}`;
  author.textContent = name;
  const body = doc.createElement('yt-formatted-string');
  body.id = 'content-text';
  body.textContent = text;
  vmShadow.append(author, body);
  threadShadow.append(vm);
  return thread;
}

describe('動画の顔・記録・会場は同じ名簿', () => {
  it('YouTube のコメントが thread と view-model の shadow の中でも本文を読む', () => {
    const doc = document.implementation.createHTMLDocument('');
    const comments = doc.createElement('ytd-comments');
    const host = comments.attachShadow({ mode: 'open' });
    host.append(shadowThread(doc, '花', 'いち', 'a'), shadowThread(doc, '次', 'に', 'b'));
    doc.body.append(comments);
    expect(doc.querySelector('#content-text')).toBeNull();
    const rows = ytVideoCommentsFromDom(doc);
    expect(rows.map((r) => r.text || r.body || '').join('')).toMatch(/いち/);
    const authors = ytVideoCommentAuthorsFromDom(doc);
    expect(authors.map((a) => a.channelId).filter(Boolean)).toHaveLength(2);
    const card = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: authors, videoComments: rows });
    const snap = videoSurfaceSnapshot(card);
    expect(snap.recorded).toBeGreaterThan(0);
    expect(snap.venuePeople).toBeGreaterThan(0);
    expect(card.behavior.rows.some((r) => !r.isAnonymous)).toBe(true);
    const more = shadowThread(doc, '参', 'さん');
    host.append(more);
    const again = ytVideoCommentsFromDom(doc);
    expect(again.length).toBeGreaterThan(rows.length);
    const before = ytCommentScanSignature(doc);
    host.append(shadowThread(doc, '四', 'よん'));
    expect(ytCommentScanSignature(doc)).not.toBe(before);
  });

  it('本文が無い顔でも、YouTube・ニコ動・録画のカードは記録と会場が 0 にならない', () => {
    const yt = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: people(3), videoComments: [] });
    const nico = buildNicoVideoWatchCardModel({ videoId: 'sm9', videoAuthors: people(3), videoComments: [] });
    const vodPlatforms = VIDEO_SURFACE_PLATFORMS.filter((p) => p !== 'youtube' && p !== 'niconico');
    const cards = [
      yt,
      nico,
      ...vodPlatforms.map((platform) => buildVodVideoWatchCardModel({
        platform,
        videoId: '123456',
        pageKey: `${platform}:123456`,
        videoAuthors: people(3),
      })),
    ];
    expect(cards.every(Boolean)).toBe(true);
    for (const card of cards) {
      expect(videoSurfaceCountsAgree(card)).toBe(true);
      const snap = videoSurfaceSnapshot(card);
      expect(snap.faces).toBeGreaterThan(0);
      expect(snap.recorded).toBeGreaterThan(0);
      expect(snap.venuePeople).toBeGreaterThan(0);
      expect(videoTopStatsModel(card)?.recorded).toBeGreaterThan(0);
    }
  });

  it('人を足すと記録と会場が増える', () => {
    const first = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: people(2), videoComments: [] });
    const next = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: people(4), videoComments: [] });
    const a = videoSurfaceSnapshot(first);
    const b = videoSurfaceSnapshot(next);
    expect(b.recorded).toBeGreaterThan(a.recorded);
    expect(b.venuePeople).toBeGreaterThan(a.venuePeople);
    expect(buildVideoVenueGridModel(next.behavior)?.seatCount).toBeGreaterThan(0);
  });

  it('ライブのボードも、人がいれば件数は 0 にならず、足せば増える', () => {
    const board = (n) => buildViewerBehaviorBoard({
      visiblePeople: people(n),
      nowMs: 1_700_000_000_000,
      contentKind: 'live',
      platform: 'youtube',
    });
    const a = board(2);
    const b = board(4);
    expect(a.rows.filter((r) => !r.isAnonymous).length).toBeGreaterThan(0);
    expect(a.commentsTotal).toBeGreaterThan(0);
    expect(b.commentsTotal).toBeGreaterThan(a.commentsTotal);
  });

  it('フィードが 0 件で終わっても、画面の本文があれば 0 件完了にしない', () => {
    expect(commentFeedSurfaceState({ done: true, loaded: 0 }, 0)).toBeNull();
    expect(commentFeedSurfaceState({ done: true, loaded: 0 }, 3)).toMatchObject({ loaded: 3, done: false });
  });

  it('動画カードの HTML があれば、タブの鍵がまだ無くても動画の印を付ける', () => {
    expect(shouldMarkVideoWatch({ html: '<section></section>' })).toBe(true);
    expect(shouldMarkVideoWatch({ html: '' })).toBe(false);
  });

  it('記録 0 のまま顔がある動画では、マーケのボタンが往復しない', () => {
    document.body.innerHTML = '<button id="exportMarketingQuickBtn"></button><button id="devMonitorExportMarketingBtn"></button>';
    document.documentElement.setAttribute('data-nl-video-watch', '1');
    document.body.insertAdjacentHTML('beforeend', '<p class="nlsb-video-watch-card__facts">コメント 450 件</p>');
    const btn = /** @type {HTMLButtonElement} */ (document.getElementById('exportMarketingQuickBtn'));
    const card = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: people(3), videoComments: [] });
    let flips = 0;
    let prev = btn.disabled;
    for (let i = 0; i < 8; i += 1) {
      if (shouldEarlyEnableMarketingButton(btn, 'AbCdefghijk')) btn.disabled = false;
      applyMarketingExportGate(document, {
        liveId: 'AbCdefghijk',
        displayCount: 0,
        storageCount: 0,
        commentReadState: 'storage_ok',
        pageIdentity: { service: 'youtube', key: VID, card },
      });
      if (btn.disabled !== prev) flips += 1;
      prev = btn.disabled;
    }
    expect(flips).toBeLessThanOrEqual(1);
    expect(btn.disabled).toBe(false);
    document.documentElement.removeAttribute('data-nl-video-watch');
  });
});
