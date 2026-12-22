// 2026-12-06: 記録の箱へ残す動画コメントの行に、ページが出したいいね数・返信数が残り、
//   箱から戻した横の欄の名簿でもコメントに数が付く(顔の 👍・💬 バッジの材料)ことを確かめる。
import { describe, it, expect, vi } from 'vitest';
import { videoCommentRowsForStore } from './videoCommentRows.js';
import { videoArchiveRowsFromRecordRows } from './videoCommentArchive.js';
import { hydrateVideoWatchCardBehavior } from './videoWatchCardStorage.js';
import { formatYtCommentAge, parseYtCommentAgeMs } from '../youtube/ytVideoWatchMeta.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';

const NOW = 1_800_000_000_000;

describe('記録の箱にいいね数・返信数を残す', () => {
  it('ページが出した数だけ残し、無い・数でないときは付けない', () => {
    const rows = videoCommentRowsForStore([
      { commentId: 'a', text: 'すごい', channelId: 'UCa', name: 'A', likeCount: 641, likes: '641', replyCount: 3, postedAtMs: 3000 },
      { commentId: 'b', text: 'いいね', channelId: 'UCb', name: 'B', likes: '1.2万', postedAtMs: 2000 },
      { commentId: 'c', text: 'ふつう', channelId: 'UCc', name: 'C', postedAtMs: 1000 },
    ], { videoId: 'v', nowMs: NOW, platform: 'youtube' });
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.a.likeCount).toBe(641);
    expect(byId.a.replyCount).toBe(3);
    expect(byId.b.likeCount).toBeUndefined();
    expect(byId.b.likes).toBe('1.2万');
    expect('likeCount' in byId.c).toBe(false);
    expect('replyCount' in byId.c).toBe(false);
  });

  it('箱から戻した名簿のコメントに数が残る', () => {
    const stored = videoCommentRowsForStore([
      { commentId: 'a', text: 'すごい', channelId: 'UCa', name: 'A', likeCount: 641, replyCount: 3, postedAtMs: 3000 },
    ], { videoId: 'v', nowMs: NOW, platform: 'youtube' });
    const archived = videoArchiveRowsFromRecordRows(stored, { nowMs: NOW });
    const behavior = hydrateVideoWatchCardBehavior({ platform: 'youtube', behavior: { rows: [] } }, archived);
    const row = behavior.rows.find((r) => String(r.id) === 'UCa');
    expect(row).toBeTruthy();
    expect(row.comments[0].likeCount).toBe(641);
    expect(row.comments[0].replyCount).toBe(3);
  });

  it('箱から戻しても、会場の席に「2 週間前」が出る。日が経てば進み、時刻の読めない行には出さない', () => {
    const stored = videoCommentRowsForStore([
      { commentId: 'a', text: 'すごい', channelId: 'UCa', name: 'A', timeText: '2 週間前', postedAtMs: NOW - 14 * 86_400_000 },
      { commentId: 'b', text: 'いいね', channelId: 'UCb', name: 'B' },
    ], { videoId: 'v', nowMs: NOW, platform: 'youtube' });
    const archived = videoArchiveRowsFromRecordRows(stored, { nowMs: NOW });
    const labelsAt = (/** @type {number} */ now) => {
      vi.setSystemTime(now);
      const board = hydrateVideoWatchCardBehavior({ platform: 'youtube', behavior: { rows: [] } }, archived);
      return Object.fromEntries(buildVideoVenueGridModel(board).bands.flatMap((x) => x.seats).map((x) => [x.name, x.timeLabel]));
    };
    vi.useFakeTimers();
    try {
      expect(labelsAt(NOW)).toEqual({ A: '2 週間前', B: '' });
      expect(labelsAt(NOW + 30 * 86_400_000)).toEqual({ A: '1 か月前', B: '' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('「N 単位前」は読んで書き戻しても同じ文字', () => {
    for (const t of ['5 分前', '3 時間前', '6 日前', '4 週間前', '11 か月前', '2 年前']) expect(formatYtCommentAge(Number(parseYtCommentAgeMs(t)))).toBe(t);
    expect(formatYtCommentAge(30_000)).toBe('');
    expect(formatYtCommentAge(NaN)).toBe('');
  });
});

describe('YouTube の記録カードは大きな数字の下に内訳を必ず出す', () => {
  it('返信の行がまだ 0 件でも「コメント N 件・返信 0 件」を記録カードの中に出す', async () => {
    const { videoTopStatsModel, videoTopStatsHtml } = await import('./videoTopStats.js');
    const card = { platform: 'youtube', readComments: 260, behavior: { rows: [] } };
    expect(videoTopStatsModel(card)?.parentCount).toBe(260);
    const html = videoTopStatsHtml(card);
    const box = html.slice(html.indexOf('nl-live-stat-card--comments'), html.indexOf('nl-live-stat-card--concurrent'));
    expect(box).toContain('コメント 260 件・返信 0 件');
  });
  it('返信の行があるときは引いて分ける', async () => {
    const { videoTopStatsHtml } = await import('./videoTopStats.js');
    const card = { platform: 'youtube', readComments: 3, videoRows: [{ id: 'a' }, { id: 'b' }, { id: 'a.1', replyLevel: 1, parentId: 'a' }], behavior: { rows: [] } };
    expect(videoTopStatsHtml(card)).toContain('コメント 2 件・返信 1 件');
  });
});
