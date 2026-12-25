// IndexedDB と chrome.storage の行を重ねる決まり(lib/mergeCommentDbRowsWithLocal.js)が、同じ行の鍵を作り直さないこと。
// 昔 IndexedDB を使った配信を記録し直すと、横の欄は新しいチャンクが来るたび(読み足し)・コメビュは読み直すたびに
// 全部の行を重ね直す。21万行(IndexedDB 12万・chrome.storage 15万・重なり6万)で1回約0.6秒かかり、
// その大半が全行の鍵づくりだった(chrome.storage の行は1回の重ねで2回作っていた)。
// ここでは (1) 結果が前の作り(下の referenceMerge = 2026-12-25 までの本体の写し)と行も並びも同じこと、
// 行や配列を書き換えたあとも同じこと、(2) 読み足し1回で鍵を作るのは新しい行の分だけであること、を確かめる。
import { isDeepStrictEqual } from 'node:util';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./commentRecord.js', async (importOriginal) => {
  const actual = /** @type {typeof import('./commentRecord.js')} */ (await importOriginal());
  return { ...actual, buildDedupeKey: vi.fn(actual.buildDedupeKey) };
});

const { buildDedupeKey, createCommentEntry } = await import('./commentRecord.js');
const { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } = await import('./commentChunkStore.js');
const { commentsStorageKey } = await import('./storageKeys.js');
const { createPopupHeavyCommentRead } = await import('./popupCommentStoreRead.js');
const { readComeviewCanonicalRows } = await import('./comeviewCanonicalRead.js');
const { mergeCommentDbRowsWithLocal } = await import('./mergeCommentDbRowsWithLocal.js');

const keyCalls = /** @type {import('vitest').Mock} */ (/** @type {unknown} */ (buildDedupeKey));

const LV = 'lv350667621';
const T0 = 1_766_000_000_000;

/**
 * 2026-12-25 までの mergeCommentDbRowsWithLocal の本体(そのままの写し・比べる相手)。
 * @param {string} liveId
 * @param {unknown} dbRows
 * @param {unknown} localRows
 */
function referenceMerge(liveId, dbRows, localRows) {
  const lid = String(liveId || '').trim().toLowerCase();
  const db = Array.isArray(dbRows) ? dbRows : [];
  const local = Array.isArray(localRows) ? localRows : [];
  if (!db.length) return local;
  /** @param {any} r */
  const keyOf = (r) => buildDedupeKey(lid, { ...r, arrivalCapture: undefined });
  /** @param {any} localRow @param {any} dbRow */
  const fillFromDb = (localRow, dbRow) => {
    /** @param {unknown} v */
    const missing = (v) => v === undefined || v === null || v === '';
    if (!missing(localRow.userId) && !missing(dbRow.userId) && String(localRow.userId) !== String(dbRow.userId)) return localRow;
    /** @type {Record<string, unknown>|null} */
    let out = null;
    for (const k of Object.keys(dbRow)) {
      if (k === 'id' || k === 'dkey' || k === 'liveId') continue;
      if (missing(dbRow[k]) || !missing(localRow[k])) continue;
      if (!out) out = { ...localRow };
      out[k] = dbRow[k];
    }
    return out || localRow;
  };
  /** @type {Map<string, unknown>} */
  const localByKey = new Map();
  for (const r of local) {
    if (!r || typeof r !== 'object') continue;
    const k = keyOf(r);
    if (!localByKey.has(k)) localByKey.set(k, r);
  }
  /** @type {Set<string>} */
  const dbKeys = new Set();
  /** @type {unknown[]} */
  const out = [];
  for (const r of db) {
    if (!r || typeof r !== 'object') continue;
    const k = keyOf(r);
    if (dbKeys.has(k)) continue;
    dbKeys.add(k);
    out.push(localByKey.has(k) ? fillFromDb(localByKey.get(k), r) : r);
  }
  for (const r of local) {
    if (!r || typeof r !== 'object') continue;
    if (dbKeys.has(keyOf(r))) continue;
    out.push(r);
  }
  return out;
}

/**
 * ニコ生の記録の形の行。5件に1件は 184(a: の人の ID・名前とアイコン無し)、11件に1件は番号の無い行(人と vpos で決まる)。
 * @param {number} no
 * @param {{ noNumber?: boolean, ndgr?: boolean, dom?: boolean, dropUser?: boolean, noName?: boolean, multiline?: boolean }} [o]
 */
function row(no, o = {}) {
  const anon = no % 5 === 0;
  const e = /** @type {Record<string, unknown>} */ (
    createCommentEntry({
      liveId: LV,
      commentNo: o.noNumber ? '' : String(no),
      text: o.multiline ? `一行目${no % 97}\n  二行目 ` : `コメント${no % 97} ${no}`,
      userId: anon ? `a:${(no * 7919).toString(36)}` : String(10000 + (no % 300)),
      nickname: o.noName || anon ? '' : `名前${no % 300}`,
      avatarUrl: o.noName || anon ? '' : `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1/${10000 + (no % 300)}.jpg`,
      vpos: no * 37,
      capturedAt: T0 + no * 1000,
      is184: anon
    })
  );
  if (o.ndgr) e.arrivalCapture = 'ndgr';
  if (o.dom) e.arrivalCapture = 'dom';
  if (o.dropUser) {
    // 2026-06-01 より後に画面から読み直した行: 人の ID・名前・アイコン・vpos が無い
    e.userId = null;
    delete e.nickname;
    delete e.avatarUrl;
    delete e.vpos;
  }
  return e;
}

/** IndexedDB に入った形(帳簿の id・dkey・liveId・arrivalCapture 無し) */
function dbRow(r, id) {
  const rest = { ...r };
  delete rest.arrivalCapture;
  return { ...rest, id, liveId: LV, dkey: buildDedupeKey(LV, r) };
}

/**
 * 昔 IndexedDB を使って、もう一度記録した配信。IndexedDB 1..dbN、chrome.storage は IndexedDB の後ろ overlap 行(画面から読み直した
 * 薄い行を含む) + その後の localOnly 行。IndexedDB と chrome.storage それぞれに同じ鍵の行・行でないものも混ぜる。
 */
function fixture({ dbN = 6000, overlap = 2500, localOnly = 4000 } = {}) {
  /** @type {unknown[]} */
  const db = [];
  for (let no = 1; no <= dbN; no += 1) db.push(dbRow(row(no, { noNumber: no % 11 === 0, multiline: no % 13 === 0 }), no));
  db.splice(100, 0, { ...db[50], id: 'dup-50' }); // 同じ鍵の2行目(最初の行だけ使う)
  db.splice(200, 0, null);
  /** @type {unknown[]} */
  const local = [];
  for (let no = dbN - overlap + 1; no <= dbN; no += 1) {
    local.push(
      row(no, {
        noNumber: no % 11 === 0,
        multiline: no % 13 === 0,
        ndgr: no % 3 === 0,
        dom: no % 3 === 1,
        dropUser: no % 4 === 0 && no % 11 !== 0,
        noName: no % 6 === 0
      })
    );
  }
  // 両方に人の ID があって違う(別の人の記録)・同じ鍵の2行目・行でないもの
  local[10] = { ...local[10], userId: '99999999' };
  local.splice(20, 0, { ...local[15], nickname: '2行目' });
  local.splice(30, 0, 'not-a-row');
  for (let no = dbN + 1; no <= dbN + localOnly; no += 1) local.push(row(no, { ndgr: no % 2 === 0, noNumber: no % 17 === 0 }));
  return { db, local };
}

/**
 * 前の作りと同じ行・同じ並びか。inputs(渡した行)があれば、前の作りが渡した行をそのまま返した所はこちらも同じ物
 * (中身が同じ別の物にしない)。
 * @param {unknown[]} got
 * @param {unknown[]} want
 * @param {unknown[][]} [inputs]
 */
function expectSameAsReference(got, want, inputs) {
  expect(got.length).toBe(want.length);
  const given = new Set((inputs || []).flatMap((a) => (Array.isArray(a) ? a : [])));
  for (let i = 0; i < want.length; i += 1) {
    if (got[i] === want[i]) continue;
    if (given.has(want[i])) throw new Error(`row ${i}: the reference returned the given row itself`);
    if (!isDeepStrictEqual(got[i], want[i])) throw new Error(`row ${i} differs: ${JSON.stringify(got[i])} vs ${JSON.stringify(want[i])}`);
  }
}

/** chrome.storage にチャンクを置いた形。読むたびに写しを返す(chrome.storage.local.get と同じ) */
function chunkStore(local) {
  const plan = planMigrateMainToChunks(LV, local);
  /** @type {Record<string, unknown>} */
  const store = { ...plan.writes, [chunkIndexKey(LV)]: plan.index };
  let index = plan.index;
  let nextNo = 1_000_000;
  return {
    /** @param {string[]} keys */
    getMany: async (keys) => {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (k in store) out[k] = structuredClone(store[k]);
      return out;
    },
    /** 新しい行を1チャンクとして足す(記録の畳み込み) */
    append(n) {
      const add = [];
      for (let i = 0; i < n; i += 1) add.push(row(nextNo++, { ndgr: true }));
      const p = planAppendRowsAsChunks(LV, index, add);
      Object.assign(store, p.writes);
      index = p.index;
      store[chunkIndexKey(LV)] = index;
      return add;
    },
    get total() {
      return index.total;
    }
  };
}

beforeEach(() => {
  keyCalls.mockClear();
});

describe('重ねる決まりの結果は前の作りと同じ', () => {
  it('同じ配列を何度重ねても、行を書き換えても・足しても・別の物に替えても、前の作りと同じ行と並び', () => {
    const { db, local } = fixture();
    let loc = local.slice();
    expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, loc)), referenceMerge(LV, db, loc), [db, loc]);
    expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, loc)), referenceMerge(LV, db, loc), [db, loc]);
    /** @type {Array<() => void>} */
    const steps = [
      () => {
        loc = loc.concat([row(900001, { ndgr: true }), row(900002), row(6000)]); // 最後は IndexedDB と同じ番号
      },
      () => {
        // 行を書き換える(鍵が変わる・同じ鍵の別の行になる・番号が消える)
        const a = /** @type {any} */ (loc[40]);
        a.text = '書き換えた本文';
        a.commentNo = '';
        /** @type {any} */ (loc[41]).commentNo = String(/** @type {any} */ (loc[42]).commentNo);
        delete (/** @type {any} */ (loc[43])).commentNo;
        /** @type {any} */ (loc[44]).userId = 'u-changed';
        /** @type {any} */ (loc[45]).nickname = ''; // 鍵は変わらない・IndexedDB から足す項目が変わる
      },
      () => {
        // IndexedDB の行を書き換える(鍵が変わる・別の行と同じ鍵になる・足す項目が変わる)
        /** @type {any} */ (db[3]).commentNo = '1';
        /** @type {any} */ (db[db.length - 5]).text = 'IndexedDB の書き換え';
        /** @type {any} */ (db[db.length - 6]).nickname = '新しい名前';
        /** @type {any} */ (db[db.length - 7]).vpos = 5;
      },
      () => {
        loc[60] = { .../** @type {any} */ (loc[60]), avatarUrl: '' }; // 別の物に替える
        loc.splice(70, 1);
      },
      () => {
        db.push(dbRow(row(7_000_001), 'late')); // 同じ配列に足す
        db[10] = null;
      },
      () => {
        loc = loc.slice().reverse();
      }
    ];
    for (const step of steps) {
      step();
      expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, loc)), referenceMerge(LV, db, loc), [db, loc]);
    }
    // 配信 ID の書き方が違う(大文字・空白)・別の配信として重ねる・空の配列
    for (const lv of [` ${LV.toUpperCase()} `, 'lv1', '']) {
      expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(lv, db, loc)), referenceMerge(lv, db, loc), [db, loc]);
    }
    expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, loc)), referenceMerge(LV, db, loc), [db, loc]);
    expect(mergeCommentDbRowsWithLocal(LV, [], loc)).toBe(loc);
    expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, [])), referenceMerge(LV, db, []), [db]);
    expectSameAsReference(/** @type {unknown[]} */ (mergeCommentDbRowsWithLocal(LV, db, null)), referenceMerge(LV, db, null), [db]);
  });

  it('IndexedDB から足す項目(人の ID・名前・アイコン・vpos・184)は前の作りと同じ値で、元の行は書き換えない', () => {
    const { db, local } = fixture({ dbN: 800, overlap: 400, localOnly: 50 });
    const before = structuredClone(local);
    const got = /** @type {any[]} */ (mergeCommentDbRowsWithLocal(LV, db, local));
    const want = /** @type {any[]} */ (referenceMerge(LV, db, local));
    expectSameAsReference(got, want, [db, local]);
    expect(local).toEqual(before);
    const filled = got.filter((r) => !local.includes(r) && !db.includes(r));
    expect(filled.length).toBeGreaterThan(50);
    expect(filled.every((r) => r.userId && !('dkey' in r))).toBe(true);
  });

  it('覚えの比べ方の項目(DEDUPE_KEY_FIELDS)は buildDedupeKey が読む項目と同じ(読む項目が増えたら DEDUPE_KEY_FIELDS にも足す)', async () => {
    const actual = /** @type {typeof import('./commentRecord.js')} */ (await vi.importActual('./commentRecord.js'));
    /** @type {Set<string>} */
    const read = new Set();
    const shapes = [
      row(1),
      row(5),
      row(11, { noNumber: true }),
      row(12, { noNumber: true, dropUser: true }),
      row(13, { noNumber: true, dom: true }),
      { ...row(14, { noNumber: true }), userId: '', vpos: null },
      { ...row(15), commentNo: 'abc' }
    ];
    for (const r of shapes) {
      const p = new Proxy({ ...r, arrivalCapture: undefined }, {
        get(t, k) {
          if (typeof k === 'string') read.add(k);
          return Reflect.get(t, k);
        }
      });
      actual.buildDedupeKey(LV, p);
    }
    // arrivalCapture は重ねるとき常に undefined にして渡す
    expect([...read].sort()).toEqual([...actual.DEDUPE_KEY_FIELDS, 'arrivalCapture'].sort());
  });
});

describe('横の欄の読み足し・コメビュの読み直しで、同じ行の鍵を作り直さない', () => {
  it('横の欄: 開いたときは各行1回、新しいチャンクが来るたびは新しい行の分だけ鍵を作り、結果は前の作りで全部重ねたのと同じ', async () => {
    const { db, local } = fixture();
    const s = chunkStore(local);
    const heavy = createPopupHeavyCommentRead();
    const readLocal = async () => (await readChunkedComments(LV, commentsStorageKey(LV), s.getMany)).rows;
    const readAll = () => heavy.readAll(LV, { idbMode: false, dbAlongside: true, idbTotal: db.length, readLocal, readDbAll: async () => db });
    keyCalls.mockClear(); // fixture の dkey の分を数えない
    let rows = await readAll();
    const objectRows = db.filter(Boolean).length + local.filter((r) => r && typeof r === 'object').length;
    // 前の作りは chrome.storage の行の鍵を2回作っていた(IndexedDB + chrome.storage×2)
    expect(keyCalls.mock.calls.length).toBe(objectRows);
    expectSameAsReference(/** @type {unknown[]} */ (rows), referenceMerge(LV, db, await readLocal()));
    for (let tick = 0; tick < 5; tick += 1) {
      s.append(30);
      keyCalls.mockClear();
      const next = await heavy.topUp(LV, rows, { dbAlongside: true, idbTotal: db.length, total: s.total, getMany: s.getMany, readAll });
      expect(next).not.toBe(rows);
      // 新しい30行だけ(前の作りは毎回 全行: IndexedDB 6千 + chrome.storage 6千×2 ≒ 1万9千回)
      expect(keyCalls.mock.calls.length).toBeLessThanOrEqual(30);
      rows = /** @type {unknown[]} */ (next);
      expectSameAsReference(rows, referenceMerge(LV, db, await readLocal()));
    }
  });

  it('コメビュ: IndexedDB の全件を使い回す読み直しでは、IndexedDB の行の鍵を作り直さない', async () => {
    const { db, local } = fixture();
    const s = chunkStore(local);
    const dbRows = db.filter(Boolean);
    const deps = {
      readDbRecentWithCount: async (/** @type {number} */ n) => ({ rows: dbRows.slice(-n), total: dbRows.length }),
      readDbAll: async () => db,
      readLocalRows: async () => (await readChunkedComments(LV, commentsStorageKey(LV), s.getMany)).rows,
      readTail: async () => [],
      dbCache: { key: '', rows: /** @type {unknown[]} */ ([]) }
    };
    await readComeviewCanonicalRows(LV, 0, deps);
    for (let tick = 0; tick < 3; tick += 1) {
      s.append(20);
      keyCalls.mockClear();
      const res = await readComeviewCanonicalRows(LV, 0, deps);
      const freshLocal = await deps.readLocalRows();
      const objectLocal = freshLocal.filter((r) => r && typeof r === 'object').length;
      // chrome.storage の行は読むたびに新しい物なので1行1回。IndexedDB の行(6千)は0回(前の作りは 6千 + 1万2千)
      expect(keyCalls.mock.calls.length).toBe(objectLocal);
      expect(res.total).toBe(referenceMerge(LV, db, freshLocal).length);
    }
  });
});
