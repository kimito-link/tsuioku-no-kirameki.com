import { describe, it, expect } from 'vitest';
import {
  buildVideoVenueGridModel,
  playTimeLabel,
  videoCommentTimeLabel,
  videoCommentLikes,
  likeBandOf,
  VIDEO_GRID_LEGEND,
} from './videoVenueGrid.js';
import { buildViewerBehaviorBoard, compareVideoRows } from './viewerBehavior.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 28, 3, 0, 0);

function person(id, ageDays, comment, order) {
  return {
    id,
    name: `name-${id}`,
    avatarUrl: `https://yt3.example/${id}.jpg`,
    commentCount: 1,
    at: NOW - ageDays * DAY,
    ageMs: ageDays * DAY,
    pageOrder: order,
    comments: [comment],
  };
}

function videoBoard(people) {
  return buildViewerBehaviorBoard({ visiblePeople: people, nowMs: NOW, contentKind: 'video', platform: 'youtube' });
}

describe('videoVenueGrid (v0.1.2270・TNKC-50)', () => {
  it('returns null for live boards (live venue unchanged)', () => {
    const live = buildViewerBehaviorBoard({ visiblePeople: [person('a', 0, { text: 'hi' }, 0)], nowMs: NOW, contentKind: 'live' });
    expect(buildVideoVenueGridModel(live, { nowMs: NOW })).toBeNull();
    expect(buildVideoVenueGridModel(null)).toBeNull();
    expect(buildVideoVenueGridModel({ rows: [] })).toBeNull();
  });

  it('orders newest-first (compareVideoRows) in one band', () => {
    const people = [
      person('old', 120, { text: '昔のコメント', timeText: '4か月前' }, 0),
      person('mid', 14, { text: '2週間前のコメント', timeText: '2週間前' }, 1),
      person('new2', 1, { text: '最高でした', timeText: '1日前', likes: '12' }, 2),
      person('new1', 0.01, { text: '1:05 のところ', timeText: '15分前', timeMarks: ['1:05'] }, 3),
    ];
    const board = videoBoard(people);
    const model = buildVideoVenueGridModel(board, { nowMs: NOW });
    const flat = model.bands.flatMap((b) => b.seats.map((s) => s.userId));
    const expected = board.rows.slice().sort((a, b) => compareVideoRows(a, b, board.platform)).map((r) => r.id);
    expect(flat).toEqual(expected);
    expect(flat).toEqual(['new1', 'new2', 'mid', 'old']);
    expect(model.bands.map((b) => b.band)).toEqual([0]);
    expect(model.bands[0].hint).toBe('新しい順です。4人');
    expect(model.legend).toBe(VIDEO_GRID_LEGEND);
    expect(VIDEO_GRID_LEGEND).toContain('枠の色と印はコメントの気持ち');
    const s0 = model.bands[0].seats[0];
    expect(s0).toMatchObject({ timeLabel: '1:05', timeKind: 'play', likeLabel: '', sentiment: 'neutral' });
    const s1 = model.bands[0].seats[1];
    expect(s1).toMatchObject({ timeLabel: '1日前', timeKind: 'relative', likeLabel: '👍12', likeBand: 'high', sentiment: 'positive' });
    expect(s1.emotion.kind).toBe('fun');
    expect(s1.emotion.icon).toBe('♪');
    expect(model.mood.summaryLabel).toBeTruthy();
    expect(model.moodColors).toHaveLength(4);
  });

  it('VOD replay chat: play time from timeText, unknown ages stay in one band', () => {
    const people = [
      { id: 'tw:a', name: 'a', comments: [{ text: '最高', timeText: '00:21' }], pageOrder: 0 },
      { id: 'tw:b', name: 'b', comments: [{ text: 'えー微妙', timeText: '0:03:10' }], pageOrder: 1 },
    ];
    const model = buildVideoVenueGridModel(videoBoard(people), { nowMs: NOW });
    expect(model.bands).toHaveLength(1);
    expect(model.bands[0].seats.map((s) => [s.timeLabel, s.sentiment])).toEqual([['0:21', 'positive'], ['3:10', 'negative']]);
    expect(model.bands[0].seats[0].emotion.kind).toBe('fun');
    expect(model.bands[0].seats[1].emotion.kind).toBe('sad');
  });

  it('live board does not get a video mood model', () => {
    expect(buildVideoVenueGridModel({ contentKind: 'live', rows: [{ id: 'u1', name: 'a', comments: [{ text: '最高' }] }] })).toBeNull();
  });

  it('本文が無くてもコメントした人は席に残し、本文も件数も無い人は席にしない', () => {
    const people = Array.from({ length: 10 }, (_, i) => person(`p${i}`, i, { text: i === 3 ? '' : `c${i}` }, i));
    const model = buildVideoVenueGridModel(videoBoard(people), { nowMs: NOW, maxSeats: 5 });
    expect(model.seatCount).toBe(5);
    const bare = buildVideoVenueGridModel({
      contentKind: 'video',
      platform: 'youtube',
      rows: [{ id: 'bare', name: 'bare', comments: [{ text: '' }] }],
    }, { nowMs: NOW });
    expect(bare.seatCount).toBe(0);
  });

  it('signature changes only when shown content changes', () => {
    const b = videoBoard([person('a', 0, { text: 'x' }, 0)]);
    const m1 = buildVideoVenueGridModel(b, { nowMs: NOW });
    const m2 = buildVideoVenueGridModel(b, { nowMs: NOW + 1000 });
    expect(m1.sig).toBe(m2.sig);
    const m3 = buildVideoVenueGridModel(videoBoard([person('a', 0, { text: 'y' }, 0)]), { nowMs: NOW });
    expect(m3.sig).not.toBe(m1.sig);
  });

  it('time labels', () => {
    expect(playTimeLabel('00:21')).toBe('0:21');
    expect(playTimeLabel('1:05')).toBe('1:05');
    expect(playTimeLabel('0:03:10')).toBe('3:10');
    expect(playTimeLabel('1:02:03')).toBe('1:02:03');
    expect(playTimeLabel('2週間前')).toBe('');
    expect(playTimeLabel('1:75')).toBe('');
    expect(videoCommentTimeLabel({ timeText: '3日前' })).toEqual({ label: '3日前', kind: 'relative' });
    expect(videoCommentTimeLabel({ timeText: '3日前', timeMarks: ['12:34'] })).toEqual({ label: '12:34', kind: 'play' });
    expect(videoCommentTimeLabel({})).toEqual({ label: '', kind: '' });
  });

  it('返信の行がまだ読めていない人も、ページが出した返信の数を札に出す(横の欄と同じ)', () => {
    const board = videoBoard([
      person('r', 1, { text: '返信が付いたコメント', timeText: '1日前', replyCount: 5, likeCount: 3 }, 0),
      person('n', 2, { text: '返信なし', timeText: '2日前' }, 1),
    ]);
    const seats = buildVideoVenueGridModel(board, { nowMs: NOW }).bands.flatMap((b) => b.seats);
    expect(seats.find((x) => x.userId === 'r')).toMatchObject({ replyCount: 5, likeTotal: 3 });
    expect(seats.find((x) => x.userId === 'n').replyCount).toBeUndefined();
  });

  it('likes: 0 or unknown shows nothing; never a thumbs-down', () => {
    expect(videoCommentLikes({ likes: '0' })).toBeNull();
    expect(videoCommentLikes({ likes: '' })).toBeNull();
    expect(videoCommentLikes({})).toBeNull();
    expect(videoCommentLikes({ likes: '4' })).toEqual({ n: 4, label: '👍4' });
    expect(videoCommentLikes({ likes: '1.2万' })).toEqual({ n: 12000, label: '👍1.2万' });
    expect(videoCommentLikes({ likeCount: 7 })).toEqual({ n: 7, label: '👍7' });
    expect(likeBandOf(3)).toBe('');
    expect(likeBandOf(4)).toBe('mid');
    expect(likeBandOf(10)).toBe('high');
    expect(likeBandOf(null)).toBe('');
    expect(JSON.stringify(videoCommentLikes({ likes: '99' }))).not.toContain('👎');
  });
});

import { tileUserIdOf } from './videoVenueGrid.js';
describe('tileUserIdOf (席の札の id はライブと同じハンドル)', () => {
  it('uses the handle without @ for YouTube channel ids', () => {
    expect(tileUserIdOf({ id: 'UCfuaLaW-Pr3Bf2tJw_wU5rA', name: '@ShodaiMegitsune' })).toBe('ShodaiMegitsune');
    expect(tileUserIdOf({ id: 'UCx', handle: '@abc', name: 'ABC' })).toBe('abc');
    expect(tileUserIdOf({ id: 'tw:a', name: 'a' })).toBe('tw:a');
  });
});
