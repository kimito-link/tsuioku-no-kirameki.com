import { describe, expect, it, vi } from 'vitest';
import { createMxMovieCommentFeed, mxMovieCommentsUrl, parseMxMovieComments } from './mxMovieCommentFeed.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';

const row = (/** @type {number} */ id, /** @type {object} */ more) => ({ id, secret: false, user_id: 10_000_000 + (id % 3), user_name: `人${id % 3}`, profile_image_url: 'https://mixch.tv/a.jpg', created: 1_798_000_000 + id, ...more });
const page = (/** @type {number} */ from, /** @type {number} */ n, /** @type {boolean} */ hasNext) => {
  const comments = Array.from({ length: n }, (_, i) => row(from - i, i % 2 ? { item_name: '花束', item_resource_url: 'https://mixch.tv/i.json' } : { comment: `本文${from - i}` }));
  return { comments, commentsCount: 61, hasNext, nextCursor: from - n + 1 };
};

describe('ミクチャの動画のコメント', () => {
  it('最後まで読む。最後のページの nextCursor では続きを頼まない', async () => {
    /** @type {string[]} */
    const asked = [];
    const feed = createMxMovieCommentFeed({
      gapMs: 0,
      fetchJson: async (url) => {
        asked.push(url);
        if (!url.includes('/comments')) return { movie: { title: '題', userId: 12_345_678, userName: '投稿者', profileImageUrl: 'https://mixch.tv/o.jpg' } };
        if (url.includes('cursor=100000081')) return page(100_000_080, 20, true);
        if (url.includes('cursor=100000061')) return page(100_000_060, 18, false);
        return page(100_000_100, 20, true);
      },
    });
    await feed.ensure('i38yVcFc');
    expect(feed.feedState('i38yVcFc')).toMatchObject({ loaded: 20, hasMore: true, done: false });
    expect(await feed.more('i38yVcFc')).toBe(true);
    expect(feed.feedState('i38yVcFc')).toMatchObject({ loaded: 58, hasMore: false, done: true });
    expect(await feed.more('i38yVcFc')).toBe(false);
    expect(asked).toHaveLength(4);

    const read = readVodWatchDom(null, { platform: 'mixch', videoId: 'i38yVcFc' }, { mxRows: feed.rows('i38yVcFc'), pageInfo: feed.info('i38yVcFc'), commentTotal: feed.total('i38yVcFc') });
    expect(read).toMatchObject({ title: '題', ownerName: '投稿者', ownerId: '12345678', facts: { commentTotal: 61 } });
    expect(read.authors.reduce((n, a) => n + (a.commentCount || 0), 0)).toBe(58);
    expect(read.authors[0].comments?.[0].text).toBe('本文100000100');
    expect(read.authors.flatMap((a) => a.comments || []).filter((c) => c.giftName === '花束')).toHaveLength(29);
  });

  // 2026-12-30 会社PC の本物の動画に、名前が全角の空白2文字の人が居て「mx:番号」と出た
  it('名前が空白だけの人は「ミクチャ+番号の下4桁」で出す', () => {
    const { rows } = parseMxMovieComments({ comments: [row(1, { user_id: 10_004_321, user_name: '　　', comment: 'あ' })] });
    expect(rows[0].name).toBe('ミクチャ4321');
    expect(readVodWatchDom(null, { platform: 'mixch', videoId: 'i38yVcFc' }, { mxRows: [{ ...rows[0], name: '' }] }).authors[0].name).toBe('名前なし');
  });

  it('形が違う返事を「0件」と扱わない', async () => {
    const feed = createMxMovieCommentFeed({ fetchJson: vi.fn(async () => ({ error: 'x' })) });
    await feed.ensure('HNnBL3fV');
    expect(feed.feedState('HNnBL3fV')).toMatchObject({ error: 'read_failed', done: false });
  });

  it('人の番号の無い行・空の行は捨て、番号の形が違う動画は読まない', () => {
    expect(parseMxMovieComments({ comments: [row(1, { user_id: '' }), row(2, {}), null], hasNext: false }).rows).toEqual([]);
    expect(mxMovieCommentsUrl('../users', 0)).toBe('');
  });
});
