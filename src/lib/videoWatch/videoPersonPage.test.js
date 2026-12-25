import { describe, expect, it } from 'vitest';
import { videoPersonPageUrl } from './videoPersonPage.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { compactVideoWatchCardForStorage, hydrateVideoWatchCardBehavior } from './videoWatchCardStorage.js';
import { videoArchiveRowsFromRecordRows } from './videoCommentArchive.js';
import { videoCommentRowsForStore } from './videoCommentRows.js';
import { buildVideoTopSupporters } from './videoTopSupporters.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';

const UC = 'UCaaaaaaaaaaaaaaaaaaaaaa';

describe('videoPersonPageUrl: 動画・録画の人の行き先(全サービス)', () => {
  it.each([
    ['youtube', { id: UC }, `https://www.youtube.com/channel/${UC}`],
    ['youtube', { id: '@taro_x' }, 'https://www.youtube.com/@taro_x'],
    ['youtube', { handle: '@ぶらっくしろっぷ' }, `https://www.youtube.com/@${encodeURIComponent('ぶらっくしろっぷ')}`],
    ['youtube', { handle: `@${encodeURIComponent('さくら')}` }, `https://www.youtube.com/@${encodeURIComponent('さくら')}`],
    ['youtube', { id: 'name:太郎', name: '太郎' }, ''],
    ['youtube', { id: 'name:x', channelUrl: 'https://example.com/x' }, ''],
    ['twitch', { id: 'tw:alice' }, 'https://www.twitch.tv/alice'],
    ['twitch', { id: 'tw:12' }, ''],
    ['twitch', { id: 'twname:アリス' }, ''],
    ['kick', { id: 'kk:@bob' }, 'https://kick.com/bob'],
    ['kick', { id: 'kk:Bob' }, ''],
    ['twitcasting', { id: 'tc:carol' }, 'https://twitcasting.tv/carol'],
    ['tiktok', { id: 'tt:dave.x' }, 'https://www.tiktok.com/@dave.x'],
    ['tiktok', { id: 'tt:7012345678901234567' }, ''],
    ['tiktok', { id: 'tt:7012345678901234567', login: 'dave.x' }, 'https://www.tiktok.com/@dave.x'],
    ['instagram', { id: 'ig:erin' }, 'https://www.instagram.com/erin/'],
    ['showroom', { id: 'sr:123' }, ''],
    ['abema', { id: 'ab:123' }, ''],
    ['niconico', { id: '12345' }, 'https://www.nicovideo.jp/user/12345'],
    ['niconico', { id: 'nvc:abc' }, ''],
    ['', { id: 'tw:alice' }, ''],
  ])('%s %o', (platform, person, url) => {
    expect(videoPersonPageUrl(platform, person)).toBe(url);
  });
});

const comment = (/** @type {any} */ who, /** @type {number} */ i) => ({ ...who, commentId: `comment-${i}`, text: `コメント ${i}`, postedAtMs: 1_700_000_000_000 + i });

/** 保存した小さいカードと記録の箱から、会場のボードを戻す */
const reopen = (/** @type {any} */ card, /** @type {any[]} */ rows) => hydrateVideoWatchCardBehavior(compactVideoWatchCardForStorage(card), videoArchiveRowsFromRecordRows(rows));

describe('記録の箱から戻した一覧でも、全員のリンクが残る(80人を超える動画)', () => {
  it('YouTube: 席と応援者トップの全員が自分のチャンネルを持つ', () => {
    const people = Array.from({ length: 120 }, (_, i) => ({ channelId: `UC${String(i).padStart(22, 'a')}`, handle: `@user${i}`, name: `ユーザー${i}` }));
    const comments = people.map(comment);
    const card = buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', videoAuthors: people, videoComments: comments });
    const board = reopen(card, videoCommentRowsForStore(comments, { videoId: 'abcdefghijk', platform: 'youtube' }));
    expect(board.rows).toHaveLength(120);
    const seats = buildVideoVenueGridModel(board, { maxSeats: 200 }).bands.flatMap((b) => b.seats);
    expect(seats).toHaveLength(120);
    for (const s of seats) expect(s.channelUrl).toBe(`https://www.youtube.com/channel/${s.userId}`);
    const top = buildVideoTopSupporters(board);
    expect(top.length).toBeGreaterThan(0);
    for (const t of top) expect(t.participant.channelUrl).toMatch(/^https:\/\/www\.youtube\.com\/channel\/UC/);
  });

  it.each([
    ['twitch', 'tw:', 'https://www.twitch.tv/'],
    ['kick', 'kk:@', 'https://kick.com/'],
    ['twitcasting', 'tc:', 'https://twitcasting.tv/'],
    ['tiktok', 'tt:', 'https://www.tiktok.com/@'],
  ])('%s の録画: カードの人も、箱から戻した人もリンクを持つ', (platform, head, origin) => {
    const authors = Array.from({ length: 100 }, (_, i) => {
      const who = { id: `${head}user${i}`, name: `ユーザー${i}` };
      return { ...who, commentCount: 1, comments: [comment(who, i)] };
    });
    const card = buildVodVideoWatchCardModel({ platform, pageKey: `${platform}:1`, videoAuthors: authors });
    expect(card.behavior.rows.filter((r) => !r.isAnonymous).every((r) => r.channelUrl.startsWith(origin))).toBe(true);
    const board = reopen(card, card.videoRows);
    expect(board.rows.length).toBeGreaterThanOrEqual(80);
    for (const r of board.rows) expect(r.channelUrl, r.id).toBe(videoPersonPageUrl(platform, { id: r.id }));
    expect(board.rows.every((r) => r.channelUrl.startsWith(origin))).toBe(true);
  });
});
