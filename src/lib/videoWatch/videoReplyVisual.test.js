/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { videoTopStatsModel, videoTopStatsHtml } from './videoTopStats.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml } from '../niconico/nicoVideoVenueHtml.js';
import { hydrateViewerBehaviorLiveLayout } from '../../extension/viewerBehaviorLiveLayout.js';

const A = 'UCaaaaaaaaaaaaaaaaaaaaaa';
const B = 'UCbbbbbbbbbbbbbbbbbbbbbb';
const C = 'UCcccccccccccccccccccccc';

function sampleCardWithReplies() {
  return buildYtVideoWatchCardModel({
    videoId: 'dQw4w9WgXcQ',
    viewCount: 929918,
    facts: { commentTotal: 425, likes: 9885 },
    videoAuthors: [
      {
        channelId: A,
        name: 'DonaldTiti',
        commentCount: 1,
        creatorReplies: [{ id: B, name: 'RetroCrush', kind: 'creator', text: 'ありがとうございます！' }],
        viewerReplies: [{ id: C, name: 'ViewerC', kind: 'viewer', text: '同感です！<script>' }],
      },
      { channelId: C, name: 'ViewerC', commentCount: 1 },
    ],
    videoComments: [
      { commentId: 'c1', channelId: A, name: 'DonaldTiti', text: '名曲すぎる！', likeCount: 15 },
      { commentId: 'r1', parentId: 'c1', replyLevel: 1, channelId: B, name: 'RetroCrush', text: 'ありがとうございます！' },
      { commentId: 'r2', parentId: 'c1', replyLevel: 1, channelId: C, name: 'ViewerC', text: '同感です！<script>' },
      { commentId: 'c2', channelId: C, name: 'ViewerC', text: '最高！' },
    ],
  });
}

describe('動画コメントと返信の視覚化 (上部統計・顔タイル・POP/会場)', () => {
  it('上部統計に「コメント〇件・返信〇件」の内訳と返信チップを表示する', () => {
    const card = sampleCardWithReplies();
    const m = videoTopStatsModel(card);
    expect(m?.parentCount).toBe(2);
    expect(m?.replyCount).toBe(2);
    expect(m?.chips.some((c) => c.key === 'replies' && c.value === 2)).toBe(true);
    const html = videoTopStatsHtml(card);
    expect(html).toContain('コメント 2 件・返信 2 件');
  });

  it('POPと会場の共通モデル(buildVideoVenueGridModel)とPOP会場HTMLに、誰がどんな返信をつけたかを表示する', () => {
    const card = sampleCardWithReplies();
    const grid = buildVideoVenueGridModel(card.behavior);
    const seatA = grid?.bands[0]?.seats.find((s) => s.userId === A);
    expect(seatA?.replyCount).toBe(2);
    expect(seatA?.replies?.map((r) => r.name)).toEqual(['RetroCrush', 'ViewerC']);

    const venue = buildNicoVideoVenue(card.behavior);
    const html = nicoVideoVenueInnerHtml(venue, 'youtube');
    expect(html).toContain('nlsb-nvv__replies');
    expect(html).toContain('返信 2 件');
    expect(html).toContain('RetroCrush');
    expect(html).toContain('ありがとうございます！');
    expect(html).toContain('ViewerC');
    expect(html).toContain('同感です！&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('顔アイコンタイルに、その人についた返信件数バッジを表示する', () => {
    const card = sampleCardWithReplies();
    document.body.innerHTML = '<div id="host"><div data-live-lane-host></div></div>';
    const host = /** @type {HTMLElement} */ (document.getElementById('host'));
    hydrateViewerBehaviorLiveLayout(host, card.behavior, { document });
    const badgeA = host.querySelector(`[data-user-key="u:${A}"] .nl-story-userlane-reply-badge`);
    const likeA = host.querySelector(`[data-user-key="u:${A}"] .nl-story-userlane-like-badge`);
    const badgeC = host.querySelector(`[data-user-key="u:${C}"] .nl-story-userlane-reply-badge`);
    expect(badgeA?.textContent).toContain('2');
    expect(likeA?.textContent).toContain('15');
    expect(badgeC).toBeNull();
  });

  it('動画タイトル・チャンネル情報・概要をカードの上部（顔一覧より前）に表示する', async () => {
    const { ytVideoWatchCardInnerHtml } = await import('../youtube/ytVideoWatchCard.js');
    const card = buildYtVideoWatchCardModel({
      videoId: 'dQw4w9WgXcQ',
      head: {
        pageTitle: '華原朋美 『LOVE IS ALL MUSIC』 Music Video',
        channelName: 'n4ritai',
        channelIconUrl: 'https://yt3.ggpht.com/n4ritai=s88',
        subscribersText: 'チャンネル登録者数 6660人',
        description: '動画の説明文',
      },
      videoAuthors: [{ channelId: A, name: 'DonaldTiti', commentCount: 1 }],
    });
    const html = ytVideoWatchCardInnerHtml(card);
    expect(html.indexOf('nlsb-video-watch-card__video-title')).toBeLessThan(html.indexOf('nlsb-viewer-behavior'));
    expect(html.indexOf('nlsb-video-watch-card__channel')).toBeLessThan(html.indexOf('nlsb-viewer-behavior'));
    expect(html.indexOf('nlsb-video-watch-card__desc')).toBeLessThan(html.indexOf('nlsb-viewer-behavior'));
  });

  it('YouTube動画の顔タイル列を左から最新順に並べる', async () => {
    const { viewerBehaviorRowsToLaneBuckets } = await import('../../extension/viewerBehaviorLiveLayout.js');
    const DAY = 86_400_000;
    const card = buildYtVideoWatchCardModel({
      videoId: 'dQw4w9WgXcQ',
      videoAuthors: [
        { channelId: A, name: '古い人(6年前)', commentCount: 1, pageAgeMs: 6 * 365 * DAY },
        { channelId: B, name: '中くらい(1年前)', commentCount: 1, pageAgeMs: 365 * DAY },
        { channelId: C, name: '最新の人(5か月前)', commentCount: 1, pageAgeMs: 150 * DAY },
      ],
    });
    const buckets = viewerBehaviorRowsToLaneBuckets(card.behavior);
    expect(buckets.link.map((x) => x.title)).toEqual(['最新の人(5か月前)', '中くらい(1年前)', '古い人(6年前)']);
  });
});
