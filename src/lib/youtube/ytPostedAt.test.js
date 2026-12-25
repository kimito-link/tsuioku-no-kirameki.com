import { afterEach, describe, it, expect } from 'vitest';
import { exportCommentFromStoredRow } from './exportStoredComments.js';
import { parseYtChatClock, ytPostedAtFromClock } from './ytPostedAt.js';

describe('parseYtChatClock', () => {
  it('reads 12h and 24h clocks', () => {
    expect(parseYtChatClock('12:25 AM')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('12:05 PM')).toEqual({ h: 12, m: 5 });
    expect(parseYtChatClock('11:59 PM')).toEqual({ h: 23, m: 59 });
    expect(parseYtChatClock('午前0:25')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('午後3:07')).toEqual({ h: 15, m: 7 });
    expect(parseYtChatClock('0:25')).toEqual({ h: 0, m: 25 });
    expect(parseYtChatClock('')).toBeNull();
    expect(parseYtChatClock('abc')).toBeNull();
  });
});

describe('ytPostedAtFromClock', () => {
  const rec = new Date(2026, 10, 4, 0, 27, 40).getTime();
  it('keeps recordedAt when the clock matches it', () => {
    expect(ytPostedAtFromClock('12:27 AM', rec)).toBe(rec);
  });
  it('goes back to the shown minute when recorded later', () => {
    expect(ytPostedAtFromClock('12:10 AM', rec)).toBe(new Date(2026, 10, 4, 0, 10, 0).getTime());
  });
  it('crosses midnight', () => {
    expect(ytPostedAtFromClock('11:50 PM', rec)).toBe(new Date(2026, 10, 3, 23, 50, 0).getTime());
  });
  it('falls back when unreadable', () => {
    expect(ytPostedAtFromClock('', rec)).toBe(rec);
  });
});

describe('日本で記録したスパチャを、別の時間帯の PC で開く', () => {
  const homeTz = process.env.TZ;
  afterEach(() => {
    if (homeTz === undefined) delete process.env.TZ;
    else process.env.TZ = homeTz;
  });
  const at = Date.UTC(2026, 11, 25, 19, 5, 30); // 日本時間 12/26 04:05:30 に記録
  const posted = Date.UTC(2026, 11, 25, 18, 59, 0); // 日本時間 12/26 03:59
  for (const tz of ['Asia/Tokyo', 'America/Los_Angeles', 'Asia/Kolkata']) {
    it(`${tz} で開いても、書かれた時刻は同じ`, () => {
      process.env.TZ = tz;
      expect(ytPostedAtFromClock('3:59 AM', at, -540)).toBe(posted);
      const row = { ts: '3:59 AM', recordedAt: at, seenAt: at, seenTz: -540, name: '@a', text: 'x', skipVoice: true };
      expect(exportCommentFromStoredRow(row, 0, 'yt_x').capturedAt).toBe(posted);
    });
  }
  it('記録と同じ時間帯で開くなら、夏時間の切り替え日も合う(3:30 に届いた 1:30 の行)', () => {
    process.env.TZ = 'America/Los_Angeles';
    const rec = Date.UTC(2026, 2, 8, 10, 30, 0);
    const written = Date.UTC(2026, 2, 8, 9, 30, 0);
    expect(ytPostedAtFromClock('1:30 AM', rec, 420)).toBe(written);
    expect(ytPostedAtFromClock('1:30 AM', rec)).toBe(written);
  });
  it('時間帯を残していない古い記録は、見ている PC の時間帯で読む', () => {
    process.env.TZ = 'Asia/Tokyo';
    expect(ytPostedAtFromClock('3:59 AM', at)).toBe(posted);
  });
});

import { parseYtReplayOffsetSec, ytReplayPostedAt } from './ytPostedAt.js';
describe('replay offset', () => {
  it('reads elapsed time', () => {
    expect(parseYtReplayOffsetSec('1:29')).toBe(89);
    expect(parseYtReplayOffsetSec('1:02:03')).toBe(3723);
    expect(parseYtReplayOffsetSec('-0:05')).toBe(-5);
    expect(parseYtReplayOffsetSec('12:25 AM')).toBeNull();
    expect(ytReplayPostedAt('1:29', 1000000, 5)).toBe(1000000 + 89000);
    expect(ytReplayPostedAt('1:29', 0, 5)).toBe(5);
  });
});
