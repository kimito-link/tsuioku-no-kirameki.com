import { describe, expect, it } from 'vitest';
import { videoTopStatsModel } from './videoTopStats.js';
import { videoCommentReadCount } from './videoCommentRows.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { mergeYtVideoCommentAuthors } from '../youtube/ytVideoWatchMeta.js';
import { ytAuthorsFromCommentRows } from '../youtube/ytCommentFeedStore.js';

const VID = 'PqJNc9KVIZE';
const ch = (i) => `UC${String(i).padStart(22, 'b')}`;
/** 親コメント n 件(1人1件)と、最初の親への返信 r 件 */
function comments(n, r = 0) {
  const out = [];
  for (let i = 0; i < n; i += 1) out.push({ commentId: `Ug${i}`, channelId: ch(i), handle: `@p${i}`, name: `p${i}`, text: `本文${i}` });
  for (let j = 0; j < r; j += 1) out.push({ commentId: `Ug0.r${j}`, parentId: 'Ug0', replyLevel: 1, channelId: ch(1000 + j), name: `r${j}`, text: `返信${j}` });
  return out;
}

describe('v0.1.2319 横の欄の「記録」= 読み込んだコメントの件数', () => {
  it('videoCommentReadCount: 本文のある行を数え、同じ commentId は1件', () => {
    const list = [...comments(3, 2), { commentId: 'Ug1', text: 'もう一度' }, { commentId: '', text: '' }, null, { text: 'id なし' }];
    expect(videoCommentReadCount(list)).toBe(6);
    expect(videoCommentReadCount(null)).toBe(0);
  });

  it('81 人目以降も数える(投稿者 80 人の上限で止まらない)', () => {
    const vc = comments(250, 5);
    const authors = mergeYtVideoCommentAuthors(ytAuthorsFromCommentRows(vc), [], 80);
    const card = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: authors, videoComments: vc, facts: { commentTotal: 20031 } });
    expect(card.readComments).toBe(255);
    expect(videoTopStatsModel(card)?.recorded).toBe(255);
  });

  it('ためたコメントの投稿者とページのデータの投稿者が同じ人でも、1人1件(倍にしない)', () => {
    const vc = comments(20);
    const feedAuthors = ytAuthorsFromCommentRows(vc);
    const fromPage = vc.map((c) => ({ channelId: c.channelId, handle: c.handle, name: c.name, commentCount: 1 }));
    const dom = vc.map((c) => ({ channelId: '', handle: c.handle, name: c.name, commentCount: 1 }));
    const merged = mergeYtVideoCommentAuthors([...feedAuthors, ...fromPage], dom, 20000);
    expect(merged).toHaveLength(20);
    const card = buildYtVideoWatchCardModel({ videoId: VID, videoAuthors: merged, videoComments: vc });
    expect(card.behavior.commentsTotal).toBe(20);
    expect(card.behavior.rows.every((r) => r.commentCount === 1)).toBe(true);
    expect(videoTopStatsModel(card)?.recorded).toBe(20);
  });

  it('行の数が無い古いカードは、今までどおり投稿者の合計', () => {
    expect(videoTopStatsModel({ behavior: { commentsTotal: 7 }, facts: {} })?.recorded).toBe(7);
    expect(videoTopStatsModel({ readComments: 0, behavior: { commentsTotal: 0 }, facts: { commentTotal: 5 } })?.recorded).toBeNull();
  });

  it('公式のコメント数は記録にしない。読み込んだ件数があればそちらを出す', () => {
    expect(videoTopStatsModel({
      readComments: 0,
      behavior: { commentsTotal: 176463 },
      facts: { commentTotal: 176463 },
    })?.recorded).toBeNull();
    expect(videoTopStatsModel({
      readComments: 0,
      behavior: { commentsTotal: 176463 },
      facts: { commentTotal: 176463 },
      commentFeed: { loaded: 660, total: 176463 },
    })?.recorded).toBe(660);
    expect(videoTopStatsModel({
      readComments: 660,
      behavior: { commentsTotal: 80 },
      facts: { commentTotal: 176463 },
      commentFeed: { loaded: 660, total: 176463 },
    })?.recorded).toBe(660);
    expect(videoTopStatsModel({
      readComments: 660,
      facts: { commentTotal: 176463 },
    })?.officialComments).toBe(176463);
  });
});
