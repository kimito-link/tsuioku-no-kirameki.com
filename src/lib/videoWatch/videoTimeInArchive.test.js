/** @vitest-environment happy-dom */
// 2026-12-22: 動画の会場でコメントの続きを読むと、席の「2 週間前」などが消えていた(控えの行に時刻の文字が無かった)。
//   続きを読む前と後で席の時刻が同じこと、日がたてば進むこと、時刻が不明な行に時期を作らないことを確かめる。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { videoBoardFromWatchCard } from '../youtube/ytVenueStandaloneVideo.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { ytCommentRowFromEntity } from '../youtube/ytCommentNextPage.js';
import { ytAuthorsFromCommentRows } from '../youtube/ytCommentFeedStore.js';
import { parseYtCommentPublishedAtMs } from '../youtube/ytVideoWatchMeta.js';
import { createVideoBoardArchiveHydrator } from './videoBoardArchiveHydrate.js';
import { videoArchiveRowsFromRecordRows } from './videoCommentArchive.js';
import { videoCommentRowsForStore } from './videoCommentRows.js';
import { compactVideoWatchCardForStorage, hydrateVideoWatchCardBehavior, VIDEO_CARD_STORED_PEOPLE_CAP } from './videoWatchCardStorage.js';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const LABELS = ['20 秒前', '10 分前', '5 時間前', '3 日前', '13 日前', '2 週間前', '4 週間前', '1 か月前', '11 か月前', '1 年前', '3 年前', ''];

const comment = (i, timeText) => ({
  commentId: `UgComment${i}`, channelId: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, handle: `@p${i}`,
  text: `コメント${i}`, replyLevel: 0, parentId: '', timeText, postedAtMs: parseYtCommentPublishedAtMs(timeText, NOW),
});
const archive = (comments, platform = 'youtube') => videoArchiveRowsFromRecordRows(
  videoCommentRowsForStore(comments, { videoId: 'kKl0E22tU78', platform, nowMs: NOW, cap: 20_000 }), { nowMs: NOW });
const seatTimes = (board) => Object.fromEntries(
  buildVideoVenueGridModel(board, { maxSeats: 999 }).bands.flatMap((b) => b.seats).map((s) => [s.name, s.timeLabel]));
const restored = (rows, platform = 'youtube') => seatTimes(hydrateVideoWatchCardBehavior({ platform, behavior: { rows: [] } }, rows));

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

describe('続きを読んだあとの動画の席の時刻', () => {
  it('会場の席は、続きを読む前と同じ時期のまま', async () => {
    const comments = Array.from({ length: VIDEO_CARD_STORED_PEOPLE_CAP + 40 }, (_, i) => comment(i, LABELS[i % LABELS.length]));
    const card = compactVideoWatchCardForStorage(buildYtVideoWatchCardModel({
      videoId: 'kKl0E22tU78', videoAuthors: ytAuthorsFromCommentRows(comments), videoComments: comments, nowMs: NOW,
    }));
    const before = seatTimes(videoBoardFromWatchCard(card));
    const hydrate = createVideoBoardArchiveHydrator({ readArchive: async () => archive(comments) });
    const after = seatTimes(await hydrate({ videoId: 'kKl0E22tU78', card }, videoBoardFromWatchCard));
    expect(Object.keys(before)).toHaveLength(VIDEO_CARD_STORED_PEOPLE_CAP);
    expect(Object.keys(after)).toHaveLength(comments.length);
    expect(after).toEqual(Object.fromEntries(comments.map((c) => [c.name, c.timeText])));
    expect(after).toMatchObject(before);
  });

  it('控えた文字を使い回さず、日がたてば進む', () => {
    const rows = archive([comment(1, '2 週間前'), comment(2, '20 秒前')]);
    vi.setSystemTime(NOW + 20 * DAY);
    expect(restored(rows)).toEqual({ 人1: '1 か月前', 人2: '2 週間前' });
  });

  it('時刻が不明な行は、控えたときの時刻が入っていても、あとで開いても時期を出さない', () => {
    const rows = archive([comment(1, ''), { ...comment(2, ''), timeText: '編集済み' }]);
    expect(rows.every((r) => r.postedAtMs > NOW - 1000 && !r.postedAtKnown)).toBe(true);
    vi.setSystemTime(NOW + 20 * DAY);
    expect(restored(rows)).toEqual({ 人1: '', 人2: '' });
  });

  it('印の無い前の版の控えは、控えた時刻より前だと分かる行だけ時期を出す', () => {
    const rows = archive([comment(1, '2 週間前'), comment(2, '')]).map((r) => ({ ...r, postedAtKnown: undefined }));
    expect(restored(rows)).toEqual({ 人1: '2 週間前', 人2: '' });
  });

  it('録画とニコ動は、時期ではなく再生位置を戻す', () => {
    const at = NOW - 400 * DAY;
    const nico = { commentId: 'main:5', channelId: '123', name: 'ニコ', text: 'www', timeText: '1:05', at };
    const twitch = { commentId: 'a', channelId: 'tw:a', name: 'ツイ', text: 'hi', replayTimeText: '0:19', postedAtMs: 0 };
    expect(restored(archive([nico], 'niconico'), 'niconico')).toEqual({ ニコ: '1:05' });
    expect(restored(archive([twitch], 'twitch'), 'twitch')).toEqual({ ツイ: '0:19' });
  });

  it('本文に動画の時刻「1:03」を書いた人の席は、続きを読んだあとも 1:03 のまま', () => {
    expect(restored(archive([{ ...comment(1, '1 か月前'), timeMarks: ['1:03'] }]))).toEqual({ 人1: '1:03' });
  });

  it('続きの応答の、動画の時刻へのリンクだけを読む', () => {
    const content = '9:30 に起きた。1:03 ここすき';
    const at = content.indexOf('1:03');
    const row = ytCommentRowFromEntity({
      properties: {
        commentId: 'UgCommentAAAA', publishedTime: '1 か月前',
        content: { content, commandRuns: [{ startIndex: at, length: 4, onTap: { innertubeCommand: { watchEndpoint: { videoId: 'kKl0E22tU78', startTimeSeconds: 63 } } } }] },
      },
      author: { displayName: '@p1', channelId: `UC${'1'.repeat(22)}` },
    }, NOW);
    expect(row.timeMarks).toEqual(['1:03']);
  });
});
