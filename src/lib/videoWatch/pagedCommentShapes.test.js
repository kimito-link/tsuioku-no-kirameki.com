// 続きを読む口の返事 3 種類(正常な空・一覧の欠落・不正な形)を、同じ部品を使う全サービスで比べる。
//   「読めたが 0 件」だけが読み終わり。形が違うのは失敗で、あとで読み直せる(コメントなしとは言わない)。
import { describe, expect, it } from 'vitest';
import { createTtVodCommentFeed } from '../tiktok/ttVodCommentFeed.js';
import { createMxMovieCommentFeed } from '../mixch/mxMovieCommentFeed.js';
import { createWwArchiveCommentSeed } from '../whowatch/wwArchiveSeed.js';
import { videoFeedEndLine, videoFeedPhase } from './videoCommentFeedBar.js';

const SERVICES = [
  { name: 'tiktok', id: '6718335390845095173', empty: { status_code: 0, has_more: 0, cursor: 0, total: 0, comments: [] }, make: (/** @type {any} */ reply) => createTtVodCommentFeed({ gapMs: 0, fetchJson: async () => reply }) },
  { name: 'mixch', id: 'i38yVcFc', empty: { comments: [], commentsCount: 0, hasNext: false, nextCursor: 0 }, make: (/** @type {any} */ reply) => createMxMovieCommentFeed({ gapMs: 0, fetchJson: async (/** @type {string} */ url) => (url.includes('/comments') ? reply : {}) }) },
  { name: 'whowatch', id: '76720919', empty: { live: { id: 76720919 }, comments: [] }, make: (/** @type {any} */ reply) => createWwArchiveCommentSeed({ gapMs: 0, getJson: async () => reply }) },
];

describe('コメント一覧の返事の形', () => {
  for (const s of SERVICES) {
    it(`${s.name}: 正常な空は読み終わり`, async () => {
      const feed = s.make(s.empty);
      await feed.ensure(s.id);
      expect(videoFeedPhase(feed.feedState(s.id))).toBe('done');
    });
    for (const [label, comments] of /** @type {[string, any][]} */ ([['一覧の欠落', undefined], ['不正な形', { 0: 'x' }], ['文字', 'busy']])) {
      it(`${s.name}: ${label}は失敗(読み終わりにしない)`, async () => {
        const feed = s.make({ ...s.empty, comments });
        await feed.ensure(s.id);
        const st = feed.feedState(s.id);
        expect(videoFeedPhase(st)).toBe('failed');
        expect(videoFeedEndLine(st).text).toBe('▼ コメントを読めませんでした。もう一度読む');
      });
    }
  }

  it('tiktok: 番号が異常なら、空の一覧が付いていても失敗', async () => {
    const feed = SERVICES[0].make({ status_code: 5, comments: [], has_more: 0, cursor: 0 });
    await feed.ensure(SERVICES[0].id);
    expect(videoFeedPhase(feed.feedState(SERVICES[0].id))).toBe('failed');
  });
  it.each([['次の場所が無い', 0], ['次の場所が進まない', 20]])('tiktok: 続きがあるのに%sなら、読めた行を残して失敗', async (_name, cursor) => {
    const comments = [{ cid: '1', text: 'あ', create_time: 1_798_000_000, user: { uid: '9', unique_id: 'a' } }];
    const { id, make } = SERVICES[0];
    const feed = make({ status_code: 0, has_more: 1, cursor, comments });
    await feed.more(id);
    expect(feed.rows(id)).toHaveLength(1);
    expect(videoFeedPhase(feed.feedState(id))).toBe('failed');
    expect(videoFeedEndLine(feed.feedState(id)).text).toBe('▼ 続きを読めませんでした。もう一度読む');
  });
});
