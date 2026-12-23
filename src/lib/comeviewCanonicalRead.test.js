// コメビュの本体の読み(lib/comeviewCanonicalRead.js)が、昔 IndexedDB へ移した配信でも今の記録(chrome.storage)を
// 落とさず、件数も重ねたあとの1件ずつの数になること。
// 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
// 以前のコメビュは IndexedDB に1行でもあるとチャンクを読まず、古い行だけ(と古い件数)を出した。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDedupeKey, createCommentEntry } from './commentRecord.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import {
  appendCommentsToDb,
  openCommentDb,
  readAllCommentsForLive as readAllFromDb,
  readRecentCommentsWithCountForLive
} from './commentDb.js';
import { tailStorageKey } from './commentTailBuffer.js';
import { commentsStorageKey } from './storageKeys.js';
import { readComeviewCanonicalRows } from './comeviewCanonicalRead.js';

const LV = 'lv349876543';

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
        capturedAt: 1_766_000_000_000 + no * 1000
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

/** chrome.storage にチャンク(移行 + 追記)とテールを置いた形 */
function storedRecord(lid, migrated, appended, tail) {
  const plan1 = planMigrateMainToChunks(lid, migrated);
  const plan2 = planAppendRowsAsChunks(lid, plan1.index, appended);
  return {
    ...plan1.writes,
    ...plan2.writes,
    [chunkIndexKey(lid)]: plan2.index,
    ...(tail.length ? { [tailStorageKey(lid)]: tail } : {})
  };
}

/**
 * comeview-entry.js が渡すのと同じ本物の読み(IndexedDB は fake-indexeddb・chrome.storage は store)。
 * @param {string} lid
 * @param {Record<string, unknown>} store
 */
function depsFor(lid, store) {
  const calls = { readDbAll: 0 };
  /** @param {string[]} keys */
  const getMany = async (keys) => {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const k of keys) if (k in store) out[k] = structuredClone(store[k]);
    return out;
  };
  const deps = {
    /** @param {number} n */
    readDbRecentWithCount: async (n) => {
      const db = await openCommentDb();
      try {
        return await readRecentCommentsWithCountForLive(db, lid, n);
      } finally {
        db.close();
      }
    },
    readDbAll: async () => {
      calls.readDbAll += 1;
      const db = await openCommentDb();
      try {
        return await readAllFromDb(db, lid);
      } finally {
        db.close();
      }
    },
    readLocalRows: async () => (await readChunkedComments(lid, commentsStorageKey(lid), getMany)).rows,
    readTail: async () => {
      const bag = await getMany([tailStorageKey(lid)]);
      return Array.isArray(bag[tailStorageKey(lid)]) ? /** @type {unknown[]} */ (bag[tailStorageKey(lid)]) : [];
    }
  };
  return { deps, calls };
}

/** @param {unknown[]} rows */
const nosOf = (rows) => rows.map((r) => String(/** @type {any} */ (r).commentNo));

/** 整合(新しい側 3000 件)と、発言の一覧などの全件読み(0) */
const RECENTS = [3000, 0];

describe('コメビュの本体の読みは、昔 IndexedDB へ移した配信でも今の記録を落とさない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('IDB に 1〜3、chrome.storage に 1〜5(チャンク)+6(テール)→ 1〜6・件数 6・重なりは chrome.storage の行', async () => {
    const before = entries(1, 3);
    const store = storedRecord(LV, before, entries(4, 5), entries(6, 6));
    await putIntoCommentDb(LV, before);
    for (const recent of RECENTS) {
      const { rows, total } = await readComeviewCanonicalRows(LV, recent, depsFor(LV, store).deps);
      expect(nosOf(rows), `recent=${recent}`).toEqual(['1', '2', '3', '4', '5', '6']);
      expect(total, `recent=${recent}`).toBe(6);
      // IDB の行は項目を絞って保存している(番号の id)。重なった行は chrome.storage 側の行を使う。
      expect(rows[0], `recent=${recent}`).toMatchObject({ commentNo: '1', id: before[0].id, nickname: '名前1' });
    }
  });

  it('IDB にしか無い行(移行後〜2026-06-01 の 3,4)と、その後の chrome.storage の行(5,6)を両方残す', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const store = storedRecord(LV, entries(1, 2), entries(5, 6), []);
    for (const recent of RECENTS) {
      const { rows, total } = await readComeviewCanonicalRows(LV, recent, depsFor(LV, store).deps);
      expect(nosOf(rows), `recent=${recent}`).toEqual(['1', '2', '3', '4', '5', '6']);
      expect(total, `recent=${recent}`).toBe(6);
    }
  });

  it('新しい側だけ読むとき(recent=2)も、行は重ねたあとの最新 2 件・件数は重ねたあとの全件', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    // テールの 8 はチャンクにもある(畳み込み済みの残り)。二重に数えない。
    const store = storedRecord(LV, entries(1, 2), entries(5, 8), entries(8, 9));
    const { rows, total } = await readComeviewCanonicalRows(LV, 2, depsFor(LV, store).deps);
    expect(nosOf(rows)).toEqual(['8', '9']);
    expect(total).toBe(9);
  });

  it('IDB だけの配信(chrome.storage が空)は今まで通り: 新しい側だけ読み、件数は IDB の件数', async () => {
    await putIntoCommentDb(LV, entries(1, 5));
    const { deps, calls } = depsFor(LV, {});
    const { rows, total } = await readComeviewCanonicalRows(LV, 2, deps);
    expect(nosOf(rows)).toEqual(['4', '5']);
    expect(total).toBe(5);
    expect(calls.readDbAll).toBe(0);
  });

  it('両方にある配信の整合を繰り返しても、IDB が変わらないあいだは全件を読み直さない(変われば読み直す)', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const store = storedRecord(LV, entries(1, 2), entries(5, 6), []);
    const { deps, calls } = depsFor(LV, store);
    const dbCache = { key: '', rows: /** @type {unknown[]} */ ([]) };
    const withCache = { ...deps, dbCache };
    expect(nosOf((await readComeviewCanonicalRows(LV, 3000, withCache)).rows)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(nosOf((await readComeviewCanonicalRows(LV, 3000, withCache)).rows)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(calls.readDbAll).toBe(1);
    await putIntoCommentDb(LV, entries(7, 7));
    const after = await readComeviewCanonicalRows(LV, 3000, withCache);
    // 重ね方は POP と同じ(IDB の順 → IDB に無い chrome.storage の行)
    expect(nosOf(after.rows)).toEqual(['1', '2', '3', '4', '7', '5', '6']);
    expect(after.total).toBe(7);
    expect(calls.readDbAll).toBe(2);
  });

  it('IDB が空なら今まで通り chrome.storage だけ', async () => {
    const store = storedRecord(LV, entries(1, 2), entries(3, 3), entries(4, 4));
    for (const recent of RECENTS) {
      const { rows, total } = await readComeviewCanonicalRows(LV, recent, depsFor(LV, store).deps);
      expect(nosOf(rows), `recent=${recent}`).toEqual(['1', '2', '3', '4']);
      expect(total, `recent=${recent}`).toBe(4);
    }
  });

  it('番号の頭が同じ配信(lv123 と lv1234)を混ぜない', async () => {
    const a = 'lv123';
    const b = 'lv1234';
    await putIntoCommentDb(a, entries(1, 2, a));
    await putIntoCommentDb(b, entries(1, 3, b));
    const store = {
      ...storedRecord(a, entries(1, 2, a), entries(3, 4, a), []),
      ...storedRecord(b, entries(1, 3, b), entries(4, 5, b), [])
    };
    for (const recent of RECENTS) {
      const ra = await readComeviewCanonicalRows(a, recent, depsFor(a, store).deps);
      const rb = await readComeviewCanonicalRows(b, recent, depsFor(b, store).deps);
      expect(nosOf(ra.rows), `recent=${recent}`).toEqual(['1', '2', '3', '4']);
      expect(ra.total, `recent=${recent}`).toBe(4);
      expect(nosOf(rb.rows), `recent=${recent}`).toEqual(['1', '2', '3', '4', '5']);
      expect(rb.total, `recent=${recent}`).toBe(5);
      expect(ra.rows.every((r) => /** @type {any} */ (r).liveId === a), `recent=${recent}`).toBe(true);
      expect(rb.rows.every((r) => /** @type {any} */ (r).liveId === b), `recent=${recent}`).toBe(true);
    }
  });
});

describe('コメビュは本物の読みでこの重ね方を通る', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, '../extension/comeview-entry.js'), 'utf8');
  const start = src.indexOf('async function readCanonicalCommentsWithTotal(');
  const body = src.slice(start, src.indexOf('\n}\n', start));

  it('readCanonicalCommentsWithTotal は readComeviewCanonicalRows に任せ、IDB があるとチャンクを飛ばす道を持たない', () => {
    expect(start).toBeGreaterThan(-1);
    expect(src).toMatch(/import \{[^}]*readComeviewCanonicalRows[^}]*\} from '\.\.\/lib\/comeviewCanonicalRead\.js';/);
    expect(body).toContain('readComeviewCanonicalRows(lv, recent,');
    expect(body).not.toMatch(/if \(!rows\.length\) \{/);
  });
});
