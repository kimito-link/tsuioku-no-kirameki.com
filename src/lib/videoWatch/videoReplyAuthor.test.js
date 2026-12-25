import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { videoAuthorLineHtml, videoRepliesReceivedBy, isVideoReplyOnlyAuthor } from './videoReplyAuthor.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { ytAuthorsFromCommentRows } from '../youtube/ytCommentFeedStore.js';
import { ytCommentRowFromEntity } from '../youtube/ytCommentNextPage.js';
import { ytCommentAuthorMark } from '../youtube/ytVideoWatchMeta.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { nicoVideoVenueInnerHtml } from '../niconico/nicoVideoVenueHtml.js';
import { buildViewerBehaviorPersonDetail, viewerBehaviorPersonDetailInnerHtml } from '../viewerBehavior.js';

// 2026-12-09 りんくの画面(tc3RKjd88BY): butiseri22 のコメントに、投稿者 @romi_hoshino(✓)が返信。
const NOW = Date.parse('2026-12-09T21:28:00+09:00');
const PARENT = 'UgzParentAAAAAAAAAAAAA';
const rows = [
  {
    commentId: PARENT, parentId: '', replyLevel: 0, channelId: 'UCbutiseriAAAAAAAAAAAAAA', handle: '@butiseri22', name: 'butiseri22',
    avatarUrl: 'https://yt3.ggpht.com/buti=s88', text: 'ちゃんとれてんじゃだむの画像出してて好き', likes: '5', likeCount: 5, replyCount: 1, postedAtMs: NOW - 3 * 3600e3,
  },
  {
    commentId: `${PARENT}.reply1`, parentId: PARENT, replyLevel: 1, channelId: 'UCromiAAAAAAAAAAAAAAAAAA', handle: '@romi_hoshino', name: 'romi_hoshino',
    avatarUrl: 'https://yt3.ggpht.com/romi=s88', isCreator: true, verified: true, text: '星野ロミチャンネルでいう強制コラボだよ 友達いなくてコラボできないからさ', likes: '2', postedAtMs: NOW - 2 * 3600e3,
  },
  {
    commentId: 'UgzOtherBBBBBBBBBBBBBB', parentId: '', replyLevel: 0, channelId: 'UCkokekeAAAAAAAAAAAAAAAA', handle: '@kokeke5', name: 'kokeke5',
    avatarUrl: 'https://yt3.ggpht.com/koke=s88', text: 'クオリティ〇 面白さ△', postedAtMs: NOW - 1 * 3600e3,
  },
];

function card() {
  return buildYtVideoWatchCardModel({ videoId: 'tc3RKjd88BY', viewCount: 5586, videoAuthors: ytAuthorsFromCommentRows(rows), videoComments: rows, nowMs: NOW });
}

describe('返信は親の下にぶら下げ、返した人の顔・@ハンドル・✓・投稿者を出す', () => {
  it('部品: 顔・@ハンドル(名前と同じなら1回)・✓・投稿者・チャンネルへのリンク', () => {
    const html = videoAuthorLineHtml(rows[1], 'youtube');
    expect(html).toContain('src="https://yt3.ggpht.com/romi=s88"');
    expect(html).toContain('href="https://www.youtube.com/channel/UCromiAAAAAAAAAAAAAAAAAA"');
    expect(html.match(/@romi_hoshino/g)).toHaveLength(1);
    expect(html).toContain('title="確認済み"');
    expect(html).toContain('>投稿者<');
    // 名前とハンドルが違えば両方、顔が無ければ頭文字の丸。住所はそのサービスの本人のページ
    const other = videoAuthorLineHtml({ name: '花子', handle: '@hana', id: 'x' }, 'twitch');
    expect(other).toContain('>花子<');
    expect(other).toContain('>@hana<');
    expect(decodeURIComponent(other)).toContain('>花</text>');
    expect(other).toContain('href="https://www.twitch.tv/hana"');
    expect(other).not.toContain('youtube.com');
    expect(videoAuthorLineHtml({ name: '<b>x</b>' })).not.toContain('<b>');
  });

  it('会場の席: 返信だけの人は席を作らず、親の席の返信に顔つきで入る', () => {
    const c = card();
    const romi = c.behavior.rows.find((r) => r.handle === '@romi_hoshino');
    expect(isVideoReplyOnlyAuthor(romi)).toBe(true);
    const grid = buildVideoVenueGridModel(c.behavior);
    const seats = grid?.bands.flatMap((b) => b.seats) || [];
    expect(seats.map((s) => s.name).sort()).toEqual(['butiseri22', 'kokeke5']);
    const buti = seats.find((s) => s.name === 'butiseri22');
    expect(buti?.replyCount).toBe(1);
    expect(buti?.replies?.[0]).toMatchObject({ kind: 'creator', handle: '@romi_hoshino', avatarUrl: 'https://yt3.ggpht.com/romi=s88', verified: true });
    expect(buti?.text).toBe('ちゃんとれてんじゃだむの画像出してて好き');
  });

  it('横の欄の会場: 返信は butiseri22 の吹き出しの下だけ。単独の行にならない', () => {
    const html = nicoVideoVenueInnerHtml(c2venue(), 'youtube');
    const doc = new Window().document;
    doc.body.innerHTML = html;
    const seats = [...doc.querySelectorAll('.nlsb-nvv__seat')];
    expect(seats).toHaveLength(2);
    const buti = seats.find((s) => /butiseri22/.test(s.querySelector('.nlsb-nvv__name')?.textContent || ''));
    const reply = buti?.querySelector('.nlsb-nvv__reply');
    expect(reply?.querySelector('img.nl-reply-author__face')?.getAttribute('src')).toBe('https://yt3.ggpht.com/romi=s88');
    expect(reply?.textContent).toContain('@romi_hoshino✓投稿者');
    expect(reply?.textContent).toContain('強制コラボ');
  });

  it('人ごとの欄: 見出しに本人の顔・@ハンドル、返信はコメントの下に返した人の顔つきで', () => {
    const row = card().behavior.rows.find((r) => r.handle === '@butiseri22');
    const html = viewerBehaviorPersonDetailInnerHtml(buildViewerBehaviorPersonDetail(row), { platform: 'youtube' });
    const doc = new Window().document;
    doc.body.innerHTML = html;
    expect(doc.querySelector('.nlsb-person-detail__name--head img')?.getAttribute('src')).toBe('https://yt3.ggpht.com/buti=s88');
    expect(doc.querySelector('.nlsb-person-detail__name--head a')?.getAttribute('href')).toBe('https://www.youtube.com/channel/UCbutiseriAAAAAAAAAAAAAA');
    const line = doc.querySelector('.nlsb-person-detail__reply-line');
    expect(line?.getAttribute('data-reply-creator')).toBe('1');
    expect(line?.querySelector('img')?.getAttribute('src')).toBe('https://yt3.ggpht.com/romi=s88');
    expect(line?.textContent).toContain('強制コラボ');
    // 「詳しく」を開かなくても見える
    expect(line?.closest('details')).toBeNull();
  });

  it('受けた返信は2か所から来ても1件・古い順', () => {
    const list = videoRepliesReceivedBy({
      creatorReplies: [{ id: 'A', name: 'a', text: '後', at: 20 }],
      viewerReplies: [{ id: 'B', name: 'b', text: '先', at: 10 }],
      comments: [{ replies: [{ channelId: 'A', name: 'a', text: '後', avatarUrl: 'https://x/a', verified: true }] }],
    });
    expect(list.map((r) => r.text)).toEqual(['先', '後']);
    expect(list[1]).toMatchObject({ avatarUrl: 'https://x/a', verified: true });
  });
});

describe('確認済み(✓)をページのデータと画面から読む', () => {
  it('ページのデータ: author.isVerified', () => {
    const row = ytCommentRowFromEntity({
      properties: { commentId: 'UgzVerifiedCCCCCCCCCCC', content: { content: 'x' }, publishedTime: '1 日前', replyLevel: 0 },
      author: { channelId: 'UCromiAAAAAAAAAAAAAAAAAA', displayName: '@romi_hoshino', isVerified: true, isCreator: true },
    }, NOW);
    expect(row).toMatchObject({ verified: true, isCreator: true, handle: '@romi_hoshino' });
  });

  it('画面: 投稿者の札の丸いチェック(実ページ kKl0E22tU78 の HikakinTV)', () => {
    const html = readFileSync(new URL('../youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html', import.meta.url), 'utf8');
    const doc = new Window().document;
    doc.body.innerHTML = html;
    const vm = doc.querySelector('ytd-comment-view-model');
    expect(vm && ytCommentAuthorMark(vm)).toBe('verified');
  });
});

function c2venue() {
  const c = card();
  return /** @type {any} */ (c).venue;
}
