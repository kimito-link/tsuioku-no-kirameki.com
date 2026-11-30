/**
 * v0.1.2299: 動画／録画ページの横欄は、開いた瞬間に来てくれた人の顔が見える並びにする。
 *   「おへんじ待ちだけ見る」＋顔一覧を、コメント本文（動画の会場の吹き出し）より上に置く。
 *   ライブ配信の横欄は対象外。行・枠・印は増やさない（並び替えのみ）。
 */
import { describe, expect, it } from 'vitest';
import { VIEWER_BEHAVIOR_PENDING_WORD } from '../viewerBehavior.js';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml } from '../youtube/ytVideoWatchCard.js';
import { buildNicoVideoWatchCardModel, nicoVideoWatchCardInnerHtml } from '../niconico/nicoVideoWatchCard.js';
import { buildVodVideoWatchCardModel, vodVideoWatchCardInnerHtml } from './videoWatchCard.js';

const YT_CH = 'UCabcdefghijklmnopqrstuv';

/** @param {string} html */
function facesBeforeComments(html) {
  const faces = html.indexOf('nlsb-viewer-behavior');
  const comments = html.indexOf('nlsb-nvv');
  expect(faces).toBeGreaterThanOrEqual(0);
  expect(comments).toBeGreaterThanOrEqual(0);
  expect(faces).toBeLessThan(comments);
  const pending = html.indexOf(`${VIEWER_BEHAVIOR_PENDING_WORD}だけ見る`);
  expect(pending).toBeGreaterThanOrEqual(0);
  expect(pending).toBeLessThan(comments);
  expect(html.indexOf('data-live-lane-host')).toBeLessThan(comments);
}

describe('横欄: 顔一覧をおへんじ待ちと一緒に、コメント本文より上に置く', () => {
  it('YouTube の通常動画: 顔一覧・おへんじ待ちだけ見るが、動画の会場の本文より先', () => {
    const card = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 10,
      videoAuthors: [{ channelId: YT_CH, name: '花子', commentCount: 1, pending: true }],
      videoComments: [{ commentId: 'c1', channelId: YT_CH, name: '花子', text: '面白かった', postedAtMs: 1 }],
      nowMs: 2,
    });
    expect(card.venue?.seatCount).toBeGreaterThan(0);
    const html = ytVideoWatchCardInnerHtml(card);
    facesBeforeComments(html);
    expect(html).toContain('面白かった');
    expect(html.indexOf('nlsb-viewer-behavior')).toBeLessThan(html.indexOf('nlsb-video-watch-card__title'));
  });

  it('ニコニコ動画: 同じ並び（顔一覧が本文より先）', () => {
    const card = buildNicoVideoWatchCardModel({
      videoId: 'sm9',
      viewCount: 10,
      videoAuthors: [{ userId: '123', name: '花子', commentCount: 1, pending: true }],
      videoComments: [{ commentId: 'c1', userId: '123', name: '花子', text: 'いいね', postedAtMs: 1 }],
      nowMs: 2,
    });
    expect(card.venue?.seatCount).toBeGreaterThan(0);
    const html = nicoVideoWatchCardInnerHtml(card);
    facesBeforeComments(html);
    expect(html).toContain('いいね');
    expect(html.indexOf('nlsb-viewer-behavior')).toBeLessThan(html.indexOf('nlsb-video-watch-card__title'));
  });

  it.each(['twitch', 'kick', 'twitcasting'])(
    '%s の録画: 顔一覧が先。会場の吹き出しを新たに足さない（行・枠を増やさない）',
    (platform) => {
      const card = buildVodVideoWatchCardModel({
        platform,
        pageKey: `${platform}:vid1`,
        videoId: 'vid1',
        title: '録画',
        videoAuthors: [
          {
            id: `${platform}:hanako`,
            name: '花子',
            postedAtMs: 2,
            commentCount: 1,
            pending: true,
            comments: [{ id: 'c1', text: 'きたよ' }],
          },
        ],
        nowMs: 3,
      });
      const html = vodVideoWatchCardInnerHtml(card);
      expect(html).toContain('nlsb-viewer-behavior');
      expect(html).toContain(`${VIEWER_BEHAVIOR_PENDING_WORD}だけ見る`);
      expect(html).toContain('data-live-lane-host');
      expect(html).not.toContain('nlsb-nvv');
      expect(html.indexOf('nlsb-viewer-behavior')).toBeLessThan(html.indexOf('nlsb-video-watch-card__title'));
      expect(html.indexOf(`${VIEWER_BEHAVIOR_PENDING_WORD}だけ見る`)).toBeLessThan(
        html.indexOf('nlsb-video-watch-card__title'),
      );
    },
  );
});
