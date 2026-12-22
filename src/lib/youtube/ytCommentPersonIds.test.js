import { describe, it, expect } from 'vitest';
import { mergeYtFeedAndDomComments, unifyYtCommentPersonIds, ytAuthorsFromCommentRows } from './ytCommentFeedStore.js';
import { hydrateVideoWatchCardBehavior } from '../videoWatch/videoWatchCardStorage.js';
import { buildVideoTopSupporters } from '../videoWatch/videoTopSupporters.js';

const UC_A = `UC${'a'.repeat(22)}`;
const UC_B = `UC${'b'.repeat(22)}`;

describe('YouTube 動画のコメント: 同じ人の行を1人にまとめる', () => {
  it('続きのデータ(UC…と@ハンドル)と画面の行(@ハンドルだけ)が混ざっても、1人で件数を足す', () => {
    const feed = [{ commentId: 'c1', channelId: UC_A, handle: '@Aki', name: 'Aki', replyLevel: 0, text: '1' }];
    const dom = [{ commentId: 'c2', channelId: '', handle: '@aki', id: '@aki', name: 'aki', replyLevel: 0, text: '2' }];
    const people = ytAuthorsFromCommentRows(mergeYtFeedAndDomComments(feed, dom));
    expect(people.map((p) => [p.channelId, p.commentCount])).toEqual([[UC_A, 2]]);
  });

  it('名前が同じだけの別人・UC… が分からない人はまとめない', () => {
    const rows = [
      { commentId: 'c1', channelId: UC_A, handle: '@aki', name: '同じ名前' },
      { commentId: 'c2', channelId: UC_B, handle: '@bee', name: '同じ名前' },
      { commentId: 'c3', channelId: '', handle: '@cee', name: '同じ名前' },
    ];
    expect(unifyYtCommentPersonIds(rows)).toEqual(rows);
    expect(ytAuthorsFromCommentRows(rows)).toHaveLength(3);
  });

  it('前の版で @ハンドルのまま保存された記録でも、応援者トップに同じ人が2回並ばない', () => {
    const row = (/** @type {string} */ id, /** @type {string} */ channelId, /** @type {string} */ handle) => ({
      id: `vc:${id}`, commentId: id, channelId, handle, name: handle.slice(1), text: `本文${id}`, recordedAt: 1000 + Number(id), postedAtMs: 1000 + Number(id), platform: 'youtube',
    });
    const archive = [
      row('1', '@aki', '@aki'), row('2', '@aki', '@aki'), row('3', '@aki', '@aki'),
      row('4', UC_A, '@aki'), row('5', UC_A, '@aki'),
      row('6', UC_B, '@bee'), row('7', UC_B, '@bee'),
    ];
    const board = hydrateVideoWatchCardBehavior({ platform: 'youtube', behavior: { platform: 'youtube', rows: [] } }, archive);
    const top = buildVideoTopSupporters(board, 5);
    expect(top.map((t) => t.participant.name)).toEqual(['aki', 'bee']);
    const aki = board.rows.find((/** @type {any} */ r) => r.id === UC_A);
    expect(aki.comments).toHaveLength(5);
  });
});
