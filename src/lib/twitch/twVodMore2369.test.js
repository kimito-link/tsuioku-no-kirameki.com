// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTwVodCommentSeed, TW_VOD_SEED_MAX_STALLS } from './twVodCommentSeed.js';
import { parseTwVideoCommentsHasNext } from './twGql.js';
import { createVodVenueCommentFeed, publishVodFeedState, onVodFeedRequest } from '../videoWatch/vodVenueCommentFeed.js';
import { vodWatchPageFromUrl } from '../videoWatch/vodWatchUrl.js';

const here = path.dirname(fileURLToPath(import.meta.url));
/** @param {{ id: string, off: number }[]} rows @param {boolean} hasNext */
const page = (rows, hasNext) => ({ data: { video: { comments: { edges: rows.map((r) => ({ node: { id: r.id, contentOffsetSeconds: r.off, commenter: { login: `u${r.id}`, displayName: `U${r.id}` }, message: { fragments: [{ text: `c${r.id}` }] } } })), pageInfo: { hasNextPage: hasNext } } } } });

describe('Twitch 録画のコメントを下まで送ると足される (0.1.2369)', () => {
  it('コメント一覧のない応答で先頭や続きが読み終わりにならない', async () => {
    let now = 1000;
    const error = { errors: [{ message: 'unavailable' }] };
    const pages = [error, page([{ id: '1', off: 5 }], true), [error], page([{ id: '2', off: 9 }], false)];
    const seed = createTwVodCommentSeed({ gql: async () => pages.shift(), now: () => now });
    await seed.ensure('123');
    now += 10000;
    await seed.ensure('123');
    expect(seed.feedState('123')).toMatchObject({ loaded: 1, hasMore: true });
    await seed.more('123');
    expect(seed.feedState('123')).toMatchObject({ loaded: 1, hasMore: true, error: 'failed' });
    await seed.more('123');
    expect(seed.rows('123').map((r) => r.commentId)).toEqual(['1', '2']);
    expect(seed.feedState('123').done).toBe(true);
  });
  it('最後の位置から次の 1 ページを足し、同じコメントは足さない・最後で止まる', async () => {
    const asked = [];
    const pages = [page([{ id: '1', off: 1 }, { id: '2', off: 5 }], true), page([{ id: '2', off: 5 }, { id: '3', off: 9 }], true), page([{ id: '4', off: 20 }], false)];
    const seed = createTwVodCommentSeed({ gql: async (q) => { asked.push(q.query); return pages.shift(); } });
    await seed.ensure('123', 0);
    expect(seed.rows('123').length).toBe(2);
    expect(seed.feedState('123')).toMatchObject({ loaded: 2, hasMore: true, loading: false });
    expect(await seed.more('123')).toBe(true);
    expect(asked[1]).toContain('contentOffsetSeconds:5');
    expect(seed.rows('123').map((r) => r.commentId)).toEqual(['1', '2', '3']);
    expect(await seed.more('123')).toBe(true);
    expect(seed.feedState('123')).toMatchObject({ loaded: 4, hasMore: false, done: true });
    expect(await seed.more('123')).toBe(false); // もう頼まない
    expect(asked.length).toBe(3);
  });
  it('新しい行が 0 件でも続きがあるときは 1 秒ずつ進み、上限回で止まる', async () => {
    let n = 0;
    const seed = createTwVodCommentSeed({ gql: async () => { n += 1; return n === 1 ? page([{ id: '1', off: 3 }], true) : page([{ id: '1', off: 3 }], true); } });
    await seed.ensure('9', 0);
    for (let i = 0; i < TW_VOD_SEED_MAX_STALLS + 2; i += 1) await seed.more('9');
    expect(seed.feedState('9').hasMore).toBe(false);
    expect(n).toBeLessThanOrEqual(1 + TW_VOD_SEED_MAX_STALLS);
  });
  it('失敗したら error を出し、読み込み中は二重に頼まない', async () => {
    const seed = createTwVodCommentSeed({ gql: async () => page([{ id: '1', off: 1 }], true) });
    await seed.ensure('7', 0);
    const slow = createTwVodCommentSeed({ gql: async () => { throw new Error('x'); } });
    await slow.ensure('7', 0);
    expect(slow.feedState('7').loaded).toBe(0);
    const calls = [];
    const s2 = createTwVodCommentSeed({ gql: (q) => { calls.push(q); return calls.length === 1 ? Promise.resolve(page([{ id: '1', off: 1 }], true)) : new Promise(() => {}); } });
    await s2.ensure('5', 0);
    void s2.more('5');
    expect(await s2.more('5')).toBe(false);
    expect(calls.length).toBe(2);
    expect(s2.feedState('5').loading).toBe(true);
  });
  it('hasNextPage の読み取りは形が違えば false', () => {
    expect(parseTwVideoCommentsHasNext(null)).toBe(false);
    expect(parseTwVideoCommentsHasNext(page([], true))).toBe(true);
  });
  it('会場の commentFeed は属性とイベントだけで入口とつながる', () => {
    const doc = document;
    const feed = createVodVenueCommentFeed(doc, { getVideoId: () => '42' });
    expect(feed.getState()).toEqual({});
    let changed = 0;
    feed.onChange(() => { changed += 1; });
    publishVodFeedState(doc, '42', { loaded: 50, loading: false, hasMore: true });
    expect(feed.getState()).toMatchObject({ loaded: 50, hasMore: true });
    expect(changed).toBe(1);
    publishVodFeedState(doc, '41', { loaded: 3 }); // 別の録画の状態は見ない
    expect(feed.getState()).toEqual({});
    /** @type {string[]} */
    const got = [];
    onVodFeedRequest(doc, (m) => got.push(m));
    feed.request('more'); feed.request('all');
    expect(got).toEqual(['more', 'all']);
    expect(feed.alsoReread).toBe(true);
  });
  it('新しいタイマー・Observer を足さず、入口・会場・横の欄に配線済み', () => {
    const r = (p) => readFileSync(path.join(here, p), 'utf8');
    expect(r('../videoWatch/vodVenueCommentFeed.js')).not.toMatch(/MutationObserver|setInterval|setTimeout|fetch\(/);
    expect(r('twVodCommentSeed.js')).not.toMatch(/MutationObserver|setInterval|setTimeout/);
    expect(r('../../extension/vod-video-watch-entry.js')).toMatch(/onVodFeedRequest\(document/);
    expect(r('../../extension/vod-video-watch-entry.js')).toMatch(/msg\.more === true/);
    expect(r('../../../extension-youtube/src/venue-inline-entry.js')).toMatch(/videoCommentFeed: twVodFeed/);
    expect(r('../../extension/viewerBehaviorBoardPaint.js')).toMatch(/askPageToReread\(true\)/);
  });
  it('v0.1.2375: Kick・ツイキャス録画も同じ振り分けで続きを読む(新しい Observer・定期の見回りは足さない)', () => {
    const r = (p) => readFileSync(path.join(here, p), 'utf8');
    const entry = r('../../extension/vod-video-watch-entry.js');
    expect(entry).toMatch(/const vodFeedReaders = \{[\s\S]*twitch:[\s\S]*kick:[\s\S]*twitcasting:/);
    expect(entry).toMatch(/await reader\.more\(page\)/);
    expect(entry).toMatch(/kkSeedRows: kkVodSeed\.rows\(page\.videoId\)/);
    expect(entry).toMatch(/initialPages: TC_VOD_INITIAL_PAGES/);
    expect(entry).not.toMatch(/MutationObserver|setInterval/);
    const venue = r('../../../extension-youtube/src/venue-inline-entry.js');
    expect(venue).toMatch(/new Set\(\['twitch', 'kick', 'twitcasting'(, 'tiktok')?(, 'niconico')?(, 'instagram')?, 'mixch', 'whowatch'\]\)/);
    expect(venue).toMatch(/const page = vodWatchPageFromUrl\(watchPageUrl\(\)\);[\s\S]*return page\.videoId/);
    expect(r('../kick/kkVodCommentSeed.js')).not.toMatch(/MutationObserver|setInterval/);
    expect(r('../twitcasting/tcVodCommentWalk.js')).not.toMatch(/MutationObserver|setInterval/);
  });
  it('v0.1.2375: 会場の動画の id は、Twitch では録画の入口が書くのと同じ(Twitch を後戻りさせない)', () => {
    for (const u of ['https://www.twitch.tv/videos/2942148710', 'https://www.twitch.tv/videos/2942148710?t=1h2m3s', 'https://www.twitch.tv/videos/2942148710/']) {
      expect(vodWatchPageFromUrl(u)?.videoId).toBe('2942148710');
    }
    expect(vodWatchPageFromUrl('https://kick.com/someone/videos/01a20f53-1234-4abc-8def-0123456789ab')?.videoId).toBe('01a20f53-1234-4abc-8def-0123456789ab');
    expect(vodWatchPageFromUrl('https://twitcasting.tv/c:yuucho311/movie/843584323')?.videoId).toBe('843584323');
  });
});
