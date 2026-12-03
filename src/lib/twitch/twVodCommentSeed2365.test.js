import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildTwVideoCommentsQuery, parseTwVideoComments } from './twGql.js';
import { createTwVodCommentSeed, TW_VOD_SEED_RETRY_GAP_MS } from './twVodCommentSeed.js';

/** 実測(2026-12-04 videos/2947823834・未ログイン)の応答の形を縮めたもの */
const RESP = {
  data: {
    video: {
      id: '2947823834',
      comments: {
        edges: [
          { node: { id: 'c1', contentOffsetSeconds: 14, commenter: { login: 'redmartian_gg', displayName: 'redmartian_gg' }, message: { fragments: [{ text: 'sekiKansya' }, { text: ' ' }, { text: 'sekiKansya' }] } } },
          { node: { id: 'c2', contentOffsetSeconds: 37, commenter: { login: 'Metamon56', displayName: 'メタモン' }, message: { fragments: [{ text: 'こんばんは' }] } } },
          { node: { id: 'c3', contentOffsetSeconds: 40, commenter: null, message: { fragments: [{ text: '退会した人' }] } } },
        ],
        pageInfo: { hasNextPage: true },
      },
    },
  },
};

describe('Twitch 録画の最初の 1 ページ(0.1.2365 冷開き)', () => {
  it('問い合わせは数字の録画 id だけ・再生位置を秒で入れる', () => {
    expect(buildTwVideoCommentsQuery('2947823834')?.query).toContain('video(id:"2947823834")');
    expect(buildTwVideoCommentsQuery('2947823834', 125.7)?.query).toContain('contentOffsetSeconds:125');
    expect(buildTwVideoCommentsQuery('abc"){x}')).toBeNull();
  });

  it('応答を形から確かめ、commenter の無い行は数えない', () => {
    const rows = parseTwVideoComments([RESP]);
    expect(rows).toEqual([
      { commentId: 'c1', login: 'redmartian_gg', displayName: 'redmartian_gg', offsetSec: 14, text: 'sekiKansya sekiKansya' },
      { commentId: 'c2', login: 'metamon56', displayName: 'メタモン', offsetSec: 37, text: 'こんばんは' },
    ]);
    expect(parseTwVideoComments({ errors: [{ message: 'x' }] })).toEqual([]);
    expect(parseTwVideoComments(null)).toEqual([]);
  });

  it('録画 1 本につき 1 回だけ送り、読めたら onLoaded を 1 回呼ぶ', async () => {
    const gql = vi.fn(async () => RESP);
    const onLoaded = vi.fn();
    const seed = createTwVodCommentSeed({ gql, onLoaded });
    await Promise.all([seed.ensure('2947823834'), seed.ensure('2947823834')]);
    await seed.ensure('2947823834');
    expect(gql).toHaveBeenCalledTimes(1);
    expect(onLoaded).toHaveBeenCalledTimes(1);
    expect(seed.rows('2947823834')).toHaveLength(2);
  });

  it('失敗のあとは間をあけて 1 回だけ読み直す(タイマーではなく次の refresh の時刻で見る)', async () => {
    let t = 1_000_000;
    const gql = vi.fn(async () => { throw new Error('gql_500'); });
    const seed = createTwVodCommentSeed({ gql, now: () => t });
    await seed.ensure('1');
    await seed.ensure('1');
    expect(gql).toHaveBeenCalledTimes(1);
    t += TW_VOD_SEED_RETRY_GAP_MS;
    await seed.ensure('1');
    t += TW_VOD_SEED_RETRY_GAP_MS;
    await seed.ensure('1');
    expect(gql).toHaveBeenCalledTimes(2);
    expect(seed.rows('1')).toEqual([]);
  });

  it('別の録画へ移ったら前の録画の種は捨てる', async () => {
    const seed = createTwVodCommentSeed({ gql: async () => RESP });
    await seed.ensure('11');
    await seed.ensure('22');
    expect(seed.rows('11')).toEqual([]);
    expect(seed.rows('22')).toHaveLength(2);
  });

  it('入口は新しいタイマー・Observer を作らず、既存の refresh の中で種を読む', () => {
    const src = readFileSync(new URL('../../extension/vod-video-watch-entry.js', import.meta.url), 'utf8');
    expect(src).toMatch(/twVodSeed\.ensure\(page\.videoId/);
    expect(src).toMatch(/twSeedRows: twVodSeed\.rows\(page\.videoId\)/);
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/setInterval|setTimeout|MutationObserver/);
    const lib = readFileSync(new URL('./twVodCommentSeed.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(lib).not.toMatch(/setInterval|setTimeout|MutationObserver|chrome\./);
  });
});
