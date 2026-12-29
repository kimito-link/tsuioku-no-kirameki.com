import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BROADCAST_SUMMARY_STORE,
  listBroadcastSessionSummaryForLive,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import { listRecentUniqueBroadcastLiveIds, sortLiveIdsByFirstSeen } from './recentBroadcastLiveIds.js';

const NOW = Date.UTC(2026, 11, 23);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
let seq = 0;

/** @param {Array<{ liveId: string, capturedAt: number, recording?: boolean }>} rows */
async function dbWith(rows) {
  seq += 1;
  const db = await openBroadcastSessionSummaryDb(`recent-live-ids-${seq}`);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(BROADCAST_SUMMARY_STORE, 'readwrite');
    for (const r of rows) tx.objectStore(BROADCAST_SUMMARY_STORE).add(r);
    tx.oncomplete = () => resolve(undefined);
    tx.onerror = () => reject(tx.error);
  });
  return db;
}

/** @param {string} liveId @param {number} end @param {number} n */
const program = (liveId, end, n) =>
  Array.from({ length: n }, (_, i) => ({ liveId, capturedAt: end - i * MIN }));

afterEach(() => vi.restoreAllMocks());

describe('sortLiveIdsByFirstSeen', () => {
  it('古い配信を見返したあとでも、記録を始めた時刻の新しい順に並べる', async () => {
    const db = await dbWith([
      ...program('lv1', NOW - 60 * DAY, 3),
      ...program('lv2', NOW - 30 * DAY, 3),
      ...program('lv3', NOW - 2 * DAY, 3),
      { liveId: 'lv1', capturedAt: NOW }
    ]);
    const lastSeen = await listRecentUniqueBroadcastLiveIds(db);
    expect(lastSeen).toEqual(['lv1', 'lv3', 'lv2']);
    expect(await sortLiveIdsByFirstSeen(db, ['lv0', ...lastSeen])).toEqual(['lv3', 'lv2', 'lv1', 'lv0']);
  });
});

describe('listRecentUniqueBroadcastLiveIds', () => {
  it('何日・何か月も空いた番組も新しい順に返す', async () => {
    const db = await dbWith([
      ...program('lv1', NOW - 400 * DAY, 3),
      ...program('lv3', NOW, 30),
      ...program('lv2', NOW - 9 * DAY, 5),
      { liveId: 'lv0', capturedAt: 0 }
    ]);
    expect(await listRecentUniqueBroadcastLiveIds(db)).toEqual(['lv3', 'lv2', 'lv1', 'lv0']);
    expect(await listRecentUniqueBroadcastLiveIds(db, { limit: 2 })).toEqual(['lv3', 'lv2']);
    expect(await listRecentUniqueBroadcastLiveIds(db, { excludeLiveId: 'LV3', limit: 1 })).toEqual(['lv2']);
    expect(await listRecentUniqueBroadcastLiveIds(db, { acceptLiveId: (l) => l !== 'lv2' })).toEqual(['lv3', 'lv1', 'lv0']);
    expect(await listRecentUniqueBroadcastLiveIds(db, { acceptRow: (r) => /** @type {any} */ (r).capturedAt < NOW - 300 * DAY })).toEqual(['lv1', 'lv0']);
  });

  it('時間の幅の境目にある行を落とさず、二重にも読まない', async () => {
    const db = await dbWith([NOW, NOW - DAY, NOW - DAY - 1, NOW - 5 * DAY, NOW - 5 * DAY - 1].map((capturedAt, i) => ({ liveId: `lv${i}`, capturedAt })));
    /** @type {number[]} */
    const read = [];
    await listRecentUniqueBroadcastLiveIds(db, { acceptRow: (r) => read.push(/** @type {any} */ (r).capturedAt) > 0 });
    expect(read).toEqual([NOW, NOW - DAY, NOW - DAY - 1, NOW - 5 * DAY, NOW - 5 * DAY - 1]);
  });

  it('記録が無ければ空', async () => {
    expect(await listRecentUniqueBroadcastLiveIds(await dbWith([]))).toEqual([]);
  });

  it('行の数だけ順番待ちをしない', async () => {
    const db = await dbWith([...program('lv1', NOW - DAY, 300), ...program('lv2', NOW, 300)]);
    const step = vi.spyOn(IDBCursor.prototype, 'continue');
    const bulk = vi.spyOn(IDBIndex.prototype, 'getAll');
    expect(await listRecentUniqueBroadcastLiveIds(db)).toEqual(['lv2', 'lv1']);
    expect(await listBroadcastSessionSummaryForLive(db, 'lv1', 720)).toHaveLength(300);
    expect(step).not.toHaveBeenCalled();
    expect(bulk.mock.calls.length).toBeLessThanOrEqual(4);
  });
});

describe('listBroadcastSessionSummaryForLive', () => {
  it('その番組だけを新しい順に上限まで返す', async () => {
    const db = await dbWith([...program('lv1', NOW - 3 * DAY, 4), ...program('lv1', NOW, 3), ...program('lv10', NOW, 5)]);
    const times = (/** @type {any[]} */ rows) => rows.map((r) => r.capturedAt);
    expect(times(await listBroadcastSessionSummaryForLive(db, 'lv1', 5))).toEqual([NOW, NOW - MIN, NOW - 2 * MIN, NOW - 3 * DAY, NOW - 3 * DAY - MIN]);
    expect(await listBroadcastSessionSummaryForLive(db, 'lv1', 100)).toHaveLength(7);
    expect(await listBroadcastSessionSummaryForLive(db, 'lv9', 5)).toEqual([]);
  });
});
