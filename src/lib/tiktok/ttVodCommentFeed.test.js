import { describe, it, expect } from 'vitest';
import { Window } from 'happy-dom';
import { readFileSync } from 'node:fs';
import { createTtVodCommentFeed, ttCommentListUrl, ttVodRowsFromCommentList } from './ttVodCommentFeed.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';

// 作り物の返事(本物のコメントは使わない)
const page = (/** @type {number} */ from, /** @type {number} */ n, /** @type {number} */ more) => ({
  status_code: 0,
  has_more: more,
  cursor: from + n,
  total: 45,
  comments: Array.from({ length: n }, (_, i) => ({
    cid: `c${from + i}`,
    text: `テスト${from + i}`,
    create_time: 1700000000 + from + i,
    user: { uid: `u${(from + i) % 7}`, unique_id: `user${(from + i) % 7}`, nickname: `ひと${(from + i) % 7}`, avatar_thumb: { url_list: ['https://p16-sign.tiktokcdn.com/a.jpg'] } },
  })),
});

describe('v0.1.2375 TikTok 動画のコメント(一覧の口)', () => {
  it('URL は動画 ID とカーソルから作る(数字でない ID は作らない)', () => {
    expect(ttCommentListUrl('6718335390845095173', 20)).toBe('/api/comment/list/?aweme_id=6718335390845095173&cursor=20&count=20&aid=1988');
    expect(ttCommentListUrl('abc', 0)).toBe('');
  });

  it('返事から行を作り、形の違うものは捨てる', () => {
    const got = ttVodRowsFromCommentList({ has_more: 1, cursor: 20, total: 3, comments: [{ cid: 'x', text: 'a', create_time: 1700000000, user: { uid: '1', unique_id: 'aa', nickname: 'A' } }, { text: 'no id' }, null] });
    expect(got.rows.length).toBe(1);
    expect(got.rows[0]).toMatchObject({ commentId: 'x', uniqueId: 'aa', nickname: 'A', postedAtMs: 1700000000000 });
    expect(got.hasMore).toBe(true);
    expect(got.cursor).toBe(20);
  });

  it('最初は 1 ページ、続きを読むでカーソルを進め、has_more が 0 で done(重ねて読まない)', async () => {
    /** @type {string[]} */
    const urls = [];
    const pages = [page(0, 20, 1), page(20, 20, 1), page(40, 5, 0)];
    const feed = createTtVodCommentFeed({ gapMs: 0, fetchJson: async (u) => { urls.push(u); return pages[urls.length - 1]; } });
    const id = '6718335390845095173';
    await feed.ensure(id);
    await feed.ensure(id); // 2 回目は読まない
    expect(urls.length).toBe(1);
    expect(feed.feedState(id)).toMatchObject({ loaded: 20, hasMore: true, done: false });
    expect(await feed.more(id)).toBe(true);
    expect(urls.map((u) => new URL(u, 'https://x').searchParams.get('cursor'))).toEqual(['0', '20', '40']);
    expect(feed.feedState(id)).toMatchObject({ loaded: 45, hasMore: false, done: true });
    expect(await feed.more(id)).toBe(false);
    expect(urls.length).toBe(3);
  });

  it('コメントの並びが無い返事は読み終わりにせず失敗にし、間をあけて読み直す', async () => {
    let t = 1_000_000;
    /** @type {any[]} */
    const answers = [{ status_code: 2101, status_msg: 'busy' }, page(0, 20, 0)];
    const feed = createTtVodCommentFeed({ gapMs: 0, now: () => t, fetchJson: async () => answers.shift() });
    const id = '6718335390845095173';
    await feed.ensure(id);
    expect(feed.feedState(id)).toMatchObject({ loaded: 0, done: false, error: 'read_failed' });
    t += 10_000;
    await feed.ensure(id);
    expect(feed.feedState(id)).toMatchObject({ loaded: 20, done: true });
  });

  it('コメントが0件の動画(comments が null)は、失敗ではなく読み終わり', async () => {
    const feed = createTtVodCommentFeed({ fetchJson: async () => ({ status_code: 0, comments: null, has_more: 0, cursor: 0, total: 0 }) });
    const id = '6718335390845095173';
    await feed.ensure(id);
    const state = feed.feedState(id);
    expect(state).toMatchObject({ loaded: 0, done: true });
    expect(state.error).toBeUndefined();
  });

  it('同じコメントは 2 回数えない・上限で止まる', async () => {
    const feed = createTtVodCommentFeed({ gapMs: 0, maxRows: 30, fetchJson: async () => page(0, 20, 1) });
    const id = '6718335390845095173';
    await feed.ensure(id);
    await feed.more(id); // 続きがあると言うのにカーソルが進まない: 止めるが、読み終わりとは言わない
    expect(feed.rows(id).length).toBe(20);
    expect(feed.feedState(id)).toMatchObject({ done: false, error: 'read_failed' });
  });

  it('読めた行は会場・横の欄の人(本文つき)になる', () => {
    const doc = /** @type {any} */ (new Window().document);
    const rows = ttVodRowsFromCommentList(page(0, 14, 0)).rows;
    const read = readVodWatchDom(doc, { platform: 'tiktok', videoId: '6718335390845095173' }, { ttSeedRows: rows });
    expect(read.authors.length).toBe(7);
    expect(read.authors.reduce((a, x) => a + (x.commentCount || 0), 0)).toBe(14);
    expect(read.commentsVerified).toBe(true);
  });

  it('会場の続きを読む(VOD_FEED_PLATFORMS)と録画の入口の読み手(vodFeedReaders)に TikTok が入っている', () => {
    const venue = readFileSync(new URL('../../../extension-youtube/src/venue-inline-entry.js', import.meta.url), 'utf8');
    expect(venue).toMatch(/const VOD_FEED_PLATFORMS = new Set\(\[[^\]]*'tiktok'/);
    const entry = readFileSync(new URL('../../extension/vod-video-watch-entry.js', import.meta.url), 'utf8');
    expect(entry).toMatch(/^\s*tiktok: \{ more: \(p\) => ttVodFeed\.more\(p\.videoId\)/m);
  });
});
