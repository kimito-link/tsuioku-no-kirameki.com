import { describe, expect, it } from 'vitest';
import { BACKFILL_READER, pickBackfillVideo } from './ytBackfillPick.js';
import { ytTextSaysStreamEnded } from './ytStreamStart.js';

const NOW = Date.UTC(2026, 11, 29, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

describe('ytTextSaysStreamEnded: 録画のページの文から、終わった配信と分かる', () => {
  it.each([
    '3,893 回視聴 4 時間前にライブ配信',
    '3,893 回視聴 2 週間前にライブ配信',
    '3,893 回視聴  2026/12/28 にライブ配信',
    '2026/12/28\u00a0にライブ配信 #雑談',
    '3,893 views Streamed live on Dec 28, 2026',
    '10,234 回視聴 2026/12/28 に公開済み',
    '10,234 回視聴 3 日前にプレミア公開済み',
    '10,234 views Premiered Dec 28, 2026',
  ])('終わった: %s', (text) => expect(ytTextSaysStreamEnded(text)).toBe(true));
  it.each([
    '120 人が視聴中 4 時間前にライブ配信開始',
    '120 人が視聴中 2026/12/28 にライブ配信開始',
    '2026/12/30 にライブ配信予定',
    '2026/12/30 20:00 に公開予定',
    'Premieres Dec 30, 2026',
    '4,740,759 回視聴 2026/12/28',
    '',
    null,
  ])('終わっていない・配信ではない: %s', (text) => expect(ytTextSaysStreamEnded(text)).toBe(false));
});

describe('pickBackfillVideo', () => {
  it('古い配信の録画でも、いま開いて見ていれば読む。1週間さわっていなければ読まない', () => {
    expect(pickBackfillVideo({ oldarchive1: { endedAt: NOW - 30 * DAY, updatedAt: NOW } }, {}, NOW)).toBe('oldarchive1');
    expect(pickBackfillVideo({ oldarchive1: { endedAt: NOW - 30 * DAY, updatedAt: NOW - 8 * DAY } }, {}, NOW)).toBe('');
  });
  it('いちばん最近見た録画から読む', () => {
    const sums = { oldarchive1: { endedAt: NOW - 30 * DAY, updatedAt: NOW }, yesterday01: { endedAt: NOW - DAY, updatedAt: NOW - DAY } };
    expect(pickBackfillVideo(sums, {}, NOW)).toBe('oldarchive1');
  });
  it('終わって2分たたない配信・読み終えた録画・終わったか分からない配信は選ばない', () => {
    expect(pickBackfillVideo({ justended01: { endedAt: NOW - MIN, updatedAt: NOW } }, {}, NOW)).toBe('');
    expect(pickBackfillVideo({ yesterday01: { endedAt: NOW - DAY, updatedAt: NOW } }, { yesterday01: { reader: BACKFILL_READER, status: 'done' } }, NOW)).toBe('');
    expect(pickBackfillVideo({ maybeLive01: { updatedAt: NOW - 5 * MIN } }, {}, NOW)).toBe('');
  });
});
