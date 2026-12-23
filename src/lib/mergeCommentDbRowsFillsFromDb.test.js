// 昔 IndexedDB を使った配信で、同じコメントが IndexedDB と chrome.storage の両方にあるとき、
// chrome.storage の行に無い項目(人の ID・名前・アイコン・vpos・184 の印)を IndexedDB の行から足すこと。
// 2026-12-23 から POP・コメビュ・自動バックアップが両方を重ねて読む(同じコメントは chrome.storage の行)。
// 2026-06-01 より後にもう一度取り込んだ chrome.storage の行は、画面から読んだだけで人の ID の無い行のことがある
// (以前のコメビュの注: 実機 lv350667621 で「チャンクだけ読むと uid 無しの劣化行・IDB は enriched」)。
// chrome.storage の行を丸ごと使うと、応援者の数え上げ・アイコン・184 の見分け・CSV からその人が消えた。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDedupeKey, createCommentEntry } from './commentRecord.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import {
  appendCommentsToDb,
  countCommentsForLive,
  openCommentDb,
  readAllCommentsForLive as readAllFromDb,
  readRecentCommentsWithCountForLive
} from './commentDb.js';
import { tailStorageKey } from './commentTailBuffer.js';
import { commentsStorageKey } from './storageKeys.js';
import { readAllCommentsForLive, readCommentsForExport } from './readAllCommentsForLive.js';
import { readComeviewCanonicalRows } from './comeviewCanonicalRead.js';
import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';

const LV = 'lv350667621';
const T0 = 1_766_000_000_000;

/** IndexedDB の時期に通信(NDGR)から取った行: 人の ID・名前・アイコン・vpos が揃う */
function ndgrRow(no, extra = {}) {
  return createCommentEntry({
    liveId: LV,
    commentNo: String(no),
    text: `コメント${no}`,
    userId: `1234567${no}`,
    nickname: `名前${no}`,
    avatarUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/1234567${no}.jpg`,
    vpos: no * 100,
    arrivalCapture: 'ndgr',
    capturedAt: T0 + no * 1000,
    ...extra
  });
}

/** 2026-06-01 より後に画面から読み直した同じコメント(人の ID・名前・アイコン・vpos が無い) */
function domRow(no) {
  return createCommentEntry({
    liveId: LV,
    commentNo: String(no),
    text: `コメント${no}`,
    userId: '',
    arrivalCapture: 'dom',
    capturedAt: T0 + 9_000_000 + no * 1000
  });
}

async function putIntoCommentDb(rows) {
  const db = await openCommentDb();
  try {
    await appendCommentsToDb(db, LV, rows.map((r) => ({ ...r, dkey: buildDedupeKey(LV, r) })));
  } finally {
    db.close();
  }
}

async function readAllFromCommentDb(lid) {
  const db = await openCommentDb();
  try {
    if ((await countCommentsForLive(db, lid)) <= 0) return null;
    return await readAllFromDb(db, lid);
  } finally {
    db.close();
  }
}

/** chrome.storage にチャンクで置いた形 */
function storedChunks(migrated, appended) {
  const plan1 = planMigrateMainToChunks(LV, migrated);
  const plan2 = planAppendRowsAsChunks(LV, plan1.index, appended);
  return { ...plan1.writes, ...plan2.writes, [chunkIndexKey(LV)]: plan2.index };
}

/** @param {Record<string, unknown>} store */
function getManyOf(store) {
  /** @param {string[]} keys */
  return async (keys) => {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const k of keys) if (k in store) out[k] = structuredClone(store[k]);
    return out;
  };
}

/** POP(全件・CSV)とコメビュ(整合 3000 件・全件)の本物の読み */
function readers(store) {
  const getMany = getManyOf(store);
  const pop = { readAllFromCommentDb, getMany, nowMs: T0 + 99_000_000 };
  const comeview = {
    readDbRecentWithCount: async (n) => {
      const db = await openCommentDb();
      try {
        return await readRecentCommentsWithCountForLive(db, LV, n);
      } finally {
        db.close();
      }
    },
    readDbAll: () => readAllFromCommentDb(LV).then((r) => r || []),
    readLocalRows: async () => (await readChunkedComments(LV, commentsStorageKey(LV), getMany)).rows,
    readTail: async () => {
      const bag = await getMany([tailStorageKey(LV)]);
      return Array.isArray(bag[tailStorageKey(LV)]) ? bag[tailStorageKey(LV)] : [];
    }
  };
  return [
    ['readAllCommentsForLive', () => readAllCommentsForLive(LV, pop)],
    ['readCommentsForExport', () => readCommentsForExport(LV, pop)],
    ['comeview recent=3000', async () => (await readComeviewCanonicalRows(LV, 3000, comeview)).rows],
    ['comeview recent=0', async () => (await readComeviewCanonicalRows(LV, 0, comeview)).rows]
  ];
}

describe('同じコメントが両方にあるとき、chrome.storage の行に無い項目を IndexedDB の行から足す', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('画面から読み直した人の ID の無い行に、IndexedDB の人の ID・名前・アイコン・vpos・184 を足す(1件のまま)', async () => {
    const fromNdgr = [ndgrRow(1), ndgrRow(2, { userId: 'a:Xy9KqWm3', nickname: '', avatarUrl: '', is184: true })];
    await putIntoCommentDb(fromNdgr);
    const later = [domRow(1), domRow(2), domRow(3)];
    const store = storedChunks([], later);

    for (const [name, read] of readers(store)) {
      const rows = /** @type {any[]} */ (await read());
      expect(rows.map((r) => r.commentNo), name).toEqual(['1', '2', '3']);
      // 番号のある行は、片方に人の ID が無くても同じコメント(鍵は番号だけ)
      expect(rows[0], name).toMatchObject({
        id: later[0].id,
        arrivalCapture: 'dom',
        capturedAt: later[0].capturedAt,
        userId: '12345671',
        nickname: '名前1',
        avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345671.jpg',
        vpos: 100
      });
      expect(rows[1], name).toMatchObject({ id: later[1].id, userId: 'a:Xy9KqWm3', is184: true, vpos: 200 });
      // IndexedDB の帳簿の項目(番号の id・dkey)は持ち込まない
      expect(rows[0].dkey, name).toBeUndefined();
      // IndexedDB に無い行はそのまま
      expect(rows[2], name).toEqual(later[2]);
    }
  });

  it('chrome.storage の行にある値は上書きしない(0・false も「ある」)・保存した行そのものは書き換えない', () => {
    const db = [{ ...ndgrRow(5), id: 77, dkey: `${LV}|5` }];
    const local = [
      { ...ndgrRow(5), nickname: '画面の名前', vpos: 0, is184: false, avatarUrl: '' }
    ];
    const localBefore = structuredClone(local);
    const dbBefore = structuredClone(db);
    const [row] = /** @type {any[]} */ (mergeCommentDbRowsWithLocal(LV, db, local));
    expect(row).toMatchObject({ id: local[0].id, userId: '12345675', nickname: '画面の名前', vpos: 0, is184: false });
    // 空文字は「無い」なので足す
    expect(row.avatarUrl).toBe(db[0].avatarUrl);
    expect(local).toEqual(localBefore);
    expect(db).toEqual(dbBefore);
  });

  it('両方に人の ID があって違うときは、別の人の名前・アイコンを持ち込まない', () => {
    const db = [{ ...ndgrRow(6), id: 8 }];
    const local = [{ ...domRow(6), userId: '55555555' }];
    expect(mergeCommentDbRowsWithLocal(LV, db, local)[0]).toBe(local[0]);
  });

  it('足す項目が無ければ chrome.storage の行をそのまま返す(同じもの)', () => {
    const local = [ndgrRow(1)];
    const db = [{ ...ndgrRow(1), id: 3 }];
    expect(mergeCommentDbRowsWithLocal(LV, db, local)[0]).toBe(local[0]);
  });

  it('番号の無い画面の来場の行も、IndexedDB の写し(画面から読んだ印が落ちる)と1件にまとまる', async () => {
    const arrival = createCommentEntry({
      liveId: LV,
      commentNo: '',
      text: 'ゆーざー さんが来場しました',
      userId: '',
      arrivalCapture: 'dom',
      capturedAt: T0 + 500
    });
    // 昔のチャンクを IndexedDB へ移した写し(normalizeDbRecord が arrivalCapture を落とす)
    await putIntoCommentDb([arrival]);
    const store = storedChunks([arrival], [domRow(1)]);
    for (const [name, read] of readers(store)) {
      const rows = /** @type {any[]} */ (await read());
      expect(rows.map((r) => r.text), name).toEqual(['ゆーざー さんが来場しました', 'コメント1']);
      expect(rows[0], name).toMatchObject({ id: arrival.id, arrivalCapture: 'dom' });
    }
  });
});
