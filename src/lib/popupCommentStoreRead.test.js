// 横の欄(popup-entry.js の refresh)の記録の読み(lib/popupCommentStoreRead.js)が、昔 IndexedDB へ移した配信でも
// 今の記録(chrome.storage のチャンク)を落とさないこと。
// 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
// 以前は nls_cdb_summary_<lv> があると IndexedDB だけを読み、一覧は古い行だけ・使い回しの印も増えない IndexedDB の件数だった。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDedupeKey, createCommentEntry } from './commentRecord.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import { appendCommentsToDb, countCommentsForLive, openCommentDb, readAllCommentsForLive as readAllFromDb } from './commentDb.js';
import { buildCommentSummary, summaryStorageKey } from './commentSummary.js';
import { commentDbSummaryKey, commentsStorageKey } from './storageKeys.js';
import { decideHeavyChunkReadReuse } from './heavyChunkReadReuse.js';
import { createPopupHeavyCommentRead, popupStoreSummary, resolvePopupCommentStore } from './popupCommentStoreRead.js';

const LV = 'lv349876543';
const T0 = 1_766_000_000_000;

/** 記録の本物の形(createCommentEntry)で from〜to 番 */
function entries(from, to, lid = LV) {
  const out = [];
  for (let no = from; no <= to; no += 1) {
    out.push(
      createCommentEntry({
        liveId: lid,
        commentNo: String(no),
        text: `${lid} のコメント${no}`,
        userId: `u${no % 7}`,
        nickname: `名前${no}`,
        vpos: no * 100,
        capturedAt: T0 + no * 1000
      })
    );
  }
  return out;
}

/** SW が書いた形で IndexedDB へ(dkey は content の buildDedupeKey) */
async function putIntoCommentDb(lid, rows) {
  const db = await openCommentDb();
  try {
    await appendCommentsToDb(db, lid, rows.map((r) => ({ ...r, dkey: buildDedupeKey(lid, r) })));
  } finally {
    db.close();
  }
}

/** popup-entry.js の readAllCommentsFromCommentDb と同じ読み(0件なら null) */
async function readAllFromCommentDb(lid) {
  const db = await openCommentDb();
  try {
    const cnt = await countCommentsForLive(db, lid);
    if (cnt <= 0) return null;
    return await readAllFromDb(db, lid);
  } finally {
    db.close();
  }
}

/** extension/background.js writeCommentDbSummaryFromValues の形 */
function cdbSummaryOf(lid, rows) {
  return {
    v: 1,
    liveId: lid,
    total: rows.length,
    updatedAt: T0,
    recent: rows.slice(-3).map((r) => ({ commentNo: String(r.commentNo), text: String(r.text), userId: r.userId, capturedAt: r.capturedAt, vpos: r.vpos, is184: false }))
  };
}

/** chrome.storage にチャンク(移行 + 追記)を置いた形 */
function chunkStore(lid, migrated, appended, opts = {}) {
  const plan1 = planMigrateMainToChunks(lid, migrated, opts);
  const plan2 = planAppendRowsAsChunks(lid, plan1.index, appended);
  return { ...plan1.writes, ...plan2.writes, [chunkIndexKey(lid)]: plan2.index };
}

/** content がチャンクへ畳み込んだ形で追記する */
function appendChunk(store, lid, rows) {
  const plan = planAppendRowsAsChunks(lid, store[chunkIndexKey(lid)], rows);
  Object.assign(store, plan.writes, { [chunkIndexKey(lid)]: plan.index });
}

/** @param {Record<string, unknown>} store */
const getManyOf = (store) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in store) out[k] = structuredClone(store[k]);
  return out;
};

/** popup-entry.js の readLocal と同じ読み(チャンク、無ければ本体) */
const readLocalOf = (store, lid = LV) => () => readChunkedComments(lid, commentsStorageKey(lid), getManyOf(store)).then((r) => r.rows);

/** popup-entry.js の refresh と同じ順: 読み方を決めて、全件を読む */
async function popupRead(reader, store, lid = LV) {
  const mode = resolvePopupCommentStore(lid, store[commentDbSummaryKey(lid)], store[chunkIndexKey(lid)]);
  const opts = { ...mode, readLocal: readLocalOf(store, lid), readDbAll: readAllFromCommentDb };
  return { mode, rows: await reader.readAll(lid, opts), opts };
}

/** @param {unknown[]|null} rows */
const nosOf = (rows) => (rows || []).map((r) => String(/** @type {any} */ (r).commentNo));
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

describe('横の欄の記録の読みは、昔 IndexedDB へ移した配信でも今の記録を落とさない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('IDB に 1〜4(移行後〜2026-06-01 の 3,4 は IDB だけ)、チャンクに 1,2 + 5,6 → 1〜6・重なりは chrome.storage の行', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const local = entries(1, 2);
    const store = { ...chunkStore(LV, local, entries(5, 6)), [commentDbSummaryKey(LV)]: cdbSummaryOf(LV, entries(1, 4)) };
    const { mode, rows } = await popupRead(createPopupHeavyCommentRead(), store);
    expect(nosOf(rows)).toEqual(range(1, 6));
    expect(mode).toMatchObject({ idbMode: false, dbAlongside: true, commentsChunked: true, idbTotal: 4, currentChunkTotal: 4 });
    expect(rows?.[0]).toMatchObject({ id: local[0].id, nickname: '名前1' });
  });

  it('使い回しの印はチャンクの件数(増える)。新しいチャンクの行は読み足され、IDB の行も残る', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const store = { ...chunkStore(LV, entries(1, 2), entries(5, 6)), [commentDbSummaryKey(LV)]: cdbSummaryOf(LV, entries(1, 4)) };
    const reader = createPopupHeavyCommentRead();
    const first = await popupRead(reader, store);
    appendChunk(store, LV, entries(7, 8));
    const mode = resolvePopupCommentStore(LV, store[commentDbSummaryKey(LV)], store[chunkIndexKey(LV)]);
    expect(mode.currentChunkTotal).toBe(6);
    // 前の全件(6行)は今の印(6)の8割以上なので使い回される → 読み足しで 7,8 が入る
    expect(decideHeavyChunkReadReuse({ lv: LV, cached: { lv: LV, arrLength: 6, chunkTotal: 4, readAtMs: 0 }, currentChunkTotal: 6, nowMs: 1e9 }).reuse).toBe(true);
    const readAll = () => Promise.reject(new Error('全件は読み直さない'));
    const rows = await reader.topUp(LV, first.rows, { ...mode, total: mode.currentChunkTotal, getMany: getManyOf(store), readAll });
    expect(nosOf(rows)).toEqual(range(1, 8));
    expect(reader.mergedCount(LV, 4)).toBe(8);
    // 足す行が無ければ同じ配列のまま(下流の記憶が外れない)
    const again = await reader.topUp(LV, rows, { ...mode, total: mode.currentChunkTotal, getMany: getManyOf(store), readAll });
    expect(again).toBe(rows);
  });

  it('移行した行が多く IDB にしか無い行も多いとき、読み足しで移行した行を二重にしない', async () => {
    await putIntoCommentDb(LV, entries(1, 1500));
    const store = {
      ...chunkStore(LV, entries(1, 300), entries(1501, 1510), { maxPerChunk: 50 }),
      [commentDbSummaryKey(LV)]: cdbSummaryOf(LV, entries(1, 1500))
    };
    const reader = createPopupHeavyCommentRead();
    const first = await popupRead(reader, store);
    expect(nosOf(first.rows)).toEqual(range(1, 1510));
    appendChunk(store, LV, entries(1511, 1512));
    const mode = resolvePopupCommentStore(LV, store[commentDbSummaryKey(LV)], store[chunkIndexKey(LV)]);
    const rows = await reader.topUp(LV, first.rows, { ...mode, total: mode.currentChunkTotal, getMany: getManyOf(store), readAll: async () => null });
    expect(nosOf(rows)).toEqual(range(1, 1512));
  });

  it('使い回す行が前の全件読みの結果でない(開き直したときの写し)なら、両方を読み直す', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const store = { ...chunkStore(LV, entries(1, 2), entries(5, 6)), [commentDbSummaryKey(LV)]: cdbSummaryOf(LV, entries(1, 4)) };
    const reader = createPopupHeavyCommentRead();
    const mode = resolvePopupCommentStore(LV, store[commentDbSummaryKey(LV)], store[chunkIndexKey(LV)]);
    const opts = { ...mode, readLocal: readLocalOf(store), readDbAll: readAllFromCommentDb };
    const sessionCopy = structuredClone(entries(1, 6));
    const rows = await reader.topUp(LV, sessionCopy, { ...mode, total: mode.currentChunkTotal, getMany: getManyOf(store), readAll: () => reader.readAll(LV, opts) });
    expect(nosOf(rows)).toEqual(range(1, 6));
    expect(rows).not.toBe(sessionCopy);
    expect(reader.mergedCount(LV, 4)).toBe(6);
  });

  it('IDB だけの配信(チャンクの印が無い)は今まで通り IDB だけ・印は IDB の件数', async () => {
    await putIntoCommentDb(LV, entries(1, 3));
    const store = { [commentDbSummaryKey(LV)]: cdbSummaryOf(LV, entries(1, 3)) };
    const { mode, rows } = await popupRead(createPopupHeavyCommentRead(), store);
    expect(mode).toMatchObject({ idbMode: true, dbAlongside: false, currentChunkTotal: 3 });
    expect(nosOf(rows)).toEqual(range(1, 3));
  });

  it('IDB の集計が無い配信は今まで通りチャンクだけ(IDB を開かない)', async () => {
    const store = chunkStore(LV, entries(1, 2), entries(3, 4));
    const reader = createPopupHeavyCommentRead();
    const mode = resolvePopupCommentStore(LV, undefined, store[chunkIndexKey(LV)]);
    expect(mode).toMatchObject({ idbMode: false, dbAlongside: false, currentChunkTotal: 4, cdbSummary: null });
    const readDbAll = () => Promise.reject(new Error('IDB は読まない'));
    const rows = await reader.readAll(LV, { ...mode, readLocal: readLocalOf(store), readDbAll });
    expect(nosOf(rows)).toEqual(range(1, 4));
    expect(resolvePopupCommentStore(LV, undefined, undefined)).toMatchObject({ idbMode: false, currentChunkTotal: null });
  });

  it('番号の頭が同じ lv123 と lv1234 を混ぜない', async () => {
    const A = 'lv123';
    const B = 'lv1234';
    await putIntoCommentDb(A, entries(1, 2, A));
    await putIntoCommentDb(B, entries(1, 9, B));
    const store = {
      ...chunkStore(A, entries(1, 1, A), entries(3, 4, A)),
      ...chunkStore(B, entries(1, 9, B), entries(10, 12, B)),
      [commentDbSummaryKey(A)]: cdbSummaryOf(A, entries(1, 2, A)),
      [commentDbSummaryKey(B)]: cdbSummaryOf(B, entries(1, 9, B))
    };
    const { mode, rows } = await popupRead(createPopupHeavyCommentRead(), store, A);
    expect(nosOf(rows)).toEqual(range(1, 4));
    expect(mode).toMatchObject({ dbAlongside: true, idbTotal: 2, currentChunkTotal: 3 });
    expect((rows || []).every((r) => String(/** @type {any} */ (r).text).startsWith('lv123 '))).toBe(true);
    // 別の配信の集計・チャンクの印は使わない
    expect(resolvePopupCommentStore(A, store[commentDbSummaryKey(B)], store[chunkIndexKey(B)])).toMatchObject({ cdbSummary: null, commentsChunked: false });
  });

  it('件数と直近の行: 両方ある配信は重ねた数・新しい方の集計。IDB だけの配信は今まで通り IDB の集計', async () => {
    const cdb = cdbSummaryOf(LV, entries(1, 4));
    const cs = buildCommentSummary({ liveId: LV, recordedCount: 4, recentRows: entries(5, 6), nowMs: T0 + 9000 });
    expect(popupStoreSummary({ idbMode: false, dbAlongside: true, cdbSummary: cdb, commentSummary: cs, mergedCount: 6 })).toEqual({ recordedCount: 6, recent: cs.recent });
    // まだ全件を読んでいない間も IDB の件数を下回らない
    expect(popupStoreSummary({ idbMode: false, dbAlongside: true, cdbSummary: cdb, commentSummary: cs, mergedCount: null }).recordedCount).toBe(4);
    // chrome.storage の集計の方が先に書かれた(移行前のまま)なら IDB の集計の直近の行
    const old = buildCommentSummary({ liveId: LV, recordedCount: 2, recentRows: entries(1, 2), nowMs: T0 - 60_000 });
    expect(popupStoreSummary({ idbMode: false, dbAlongside: true, cdbSummary: cdb, commentSummary: old, mergedCount: null }).recent).toBe(cdb.recent);
    expect(popupStoreSummary({ idbMode: true, dbAlongside: false, cdbSummary: cdb, commentSummary: cs, mergedCount: null })).toEqual({ recordedCount: 4, recent: cdb.recent });
    expect(popupStoreSummary({ idbMode: false, dbAlongside: false, cdbSummary: null, commentSummary: cs, mergedCount: null })).toEqual({ recordedCount: 4, recent: cs.recent });
    expect(popupStoreSummary({ idbMode: false, dbAlongside: false, cdbSummary: null, commentSummary: null, mergedCount: null })).toEqual({ recordedCount: null, recent: [] });
    expect(summaryStorageKey(LV)).toContain(LV);
  });

  it('popup-entry.js の refresh はこの読み方を通る(IDB だけを読む分かれ道が残っていない)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, '..', 'extension', 'popup-entry.js'), 'utf8');
    expect(src).toContain("from '../lib/popupCommentStoreRead.js'");
    expect(src).toMatch(/resolvePopupCommentStore\(\s*lv,/);
    expect(src).toMatch(/_popupHeavyRead\.readAll\(lv,/);
    expect(src).toContain('readLocal = () => readChunkedComments(lv, key,');
    expect(src).toMatch(/_popupHeavyRead\.topUp\(lv,/);
    expect(src).toMatch(/popupStoreSummary\(\{/);
    expect(src).not.toMatch(/idbMode\s*\?\s*readAllCommentsFromCommentDb\(lv\)/);
  });
});
