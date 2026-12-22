import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { listBroadcastSessionSummaryForLive, openBroadcastSessionSummaryDb } from './broadcastSessionSummaryDb.js';
import { maybeFlushBroadcastSessionSummarySample } from './broadcastSessionSummaryFlush.js';
import { createCommentEntry } from './commentRecord.js';
import { buildMediaKitStats } from './mediaKitStats.js';

// ch…(チャンネル放送)の保存キーには、毎週の番組のコメントが同じキーに積まれる(chStorageLiveId.js の退避)。
//   60 秒ごとの記録(nls_broadcast_summary_v1)の「既知の投稿者数」は、そのキーのコメント全部から数えていたので、
//   先週コメントした人が今週の番組の応援者数(メディアキットの「応援者数（ユニーク目安）」)に入り、週ごとに増えていた。

const CH = 'ch2600001';
const MIN = 60_000;
const WEEK = 7 * 24 * 60 * MIN;
const T0 = new Date('2026-12-20T21:00:00').getTime();

/** @param {string} no @param {string} uid @param {number} at */
const c = (no, uid, at) => createCommentEntry({ liveId: CH, commentNo: no, text: `コメント${no}`, userId: uid, capturedAt: at });

// 先週の番組: 501・502・503 がコメント。今週の番組: 503・504 がコメント(ch… のキーには先週の分も残っている)
const LAST_WEEK = [c('1', '501', T0 - WEEK), c('2', '502', T0 - WEEK + MIN), c('3', '503', T0 - WEEK + 2 * MIN)];
const THIS_WEEK = [c('101', '503', T0), c('102', '504', T0 + MIN), c('103', '504', T0 + 2 * MIN)];

/** 本番と同じ順に、その時刻の popup が 60 秒ごとの記録を書く。 @param {number} at @param {unknown[]} comments @param {string} [liveId] */
async function flushAt(at, comments, liveId = CH) {
  vi.setSystemTime(at);
  await maybeFlushBroadcastSessionSummarySample({
    liveId,
    watchUrl: `https://live.nicovideo.jp/watch/${liveId}`,
    comments,
    snapshot: {},
    recording: true
  });
}

describe('ch… の既知の投稿者数は今の番組のコメントだけで数える', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    vi.useFakeTimers({ toFake: ['Date'] }); // 時刻だけ進める(IndexedDB の待ちは本物のまま)
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('今週の記録の既知の投稿者数に先週の人を入れない・保存件数は全部のまま(読む側が前の番組までを引く)', async () => {
    await flushAt(T0 - WEEK + 3 * MIN, LAST_WEEK);
    await flushAt(T0 + 3 * MIN, [...LAST_WEEK, ...THIS_WEEK]);

    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, CH, 200);
    db.close();
    const byAt = [...stored].sort((a, b) => a.capturedAt - b.capturedAt);
    expect(byAt.map((r) => r.uniqueKnownCommenters)).toEqual([3, 2]);
    expect(byAt.map((r) => r.commentStorageCount)).toEqual([3, 6]);

    // メディアキットの直近 3 日(今週の番組だけ): 直す前は 501〜504 の 4 人と出ていた
    const kit = buildMediaKitStats({ summaryRows: stored, nowMs: T0 + 60 * MIN, windowsDays: [3, 30] });
    expect(kit.windows[0].liveCount).toBe(1);
    expect(kit.windows[0].uniqueSupporters).toBe(2);
    // 先週と今週の両方が入る期間は、番組ごとの人数の大きい方(先週の 3 人)
    expect(kit.windows[1].liveCount).toBe(2);
    expect(kit.windows[1].uniqueSupporters).toBe(3);
  });

  it('同じ番組の中で間が空かなければ全部数える(ch… でも 1 回の配信なら今までどおり)', async () => {
    await flushAt(T0 + 10 * MIN, THIS_WEEK); // 同じキーの書き込みは 60 秒に 1 回なので、前の試験の書き込みから時刻を空ける
    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, CH, 200);
    db.close();
    expect(stored.map((r) => r.uniqueKnownCommenters)).toEqual([2]);
  });

  it('lv… は 1 番組 1 キーなので切らない(時刻の分からない古い行の人も今までどおり数える)', async () => {
    const lv = 'lv349876543';
    const noTime = { ...createCommentEntry({ liveId: lv, commentNo: '9', text: 'むかしの行', userId: '509' }), capturedAt: undefined };
    const rows = [...LAST_WEEK, ...THIS_WEEK].map((r) => ({ ...r, liveId: lv }));
    await flushAt(T0 + 3 * MIN, [...rows, noTime], lv);
    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, lv, 200);
    db.close();
    expect(stored.map((r) => r.uniqueKnownCommenters)).toEqual([5]);
  });
});
