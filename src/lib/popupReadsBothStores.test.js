// POP の全件の読み(lib/readAllCommentsForLive.js の readAllCommentsForLive / readCommentsForExport)が、
// 昔 IndexedDB へ移した配信でも今の記録(chrome.storage)を落とさないこと。
// 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
// 以前は IndexedDB に1行でもあると chrome.storage を読まず、レポート・応援者の数え上げが古い行だけになった。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDedupeKey, createCommentEntry } from './commentRecord.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks } from './commentChunkStore.js';
import { appendCommentsToDb, countCommentsForLive, openCommentDb, readAllCommentsForLive as readAllFromDb } from './commentDb.js';
import { tailStorageKey } from './commentTailBuffer.js';
import { readAllCommentsForLive, readCommentsForExport } from './readAllCommentsForLive.js';
import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';
// background.js が importScripts で読む束の中身(globalThis.__nlsCommentMerge を置く)。
import '../extension/comment-merge-sw-entry.js';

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

/** @param {Record<string, unknown>} store */
function depsFor(store) {
  return {
    readAllFromCommentDb,
    /** @param {string[]} keys */
    getMany: async (keys) => {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (k in store) out[k] = structuredClone(store[k]);
      return out;
    },
    nowMs: 1_766_100_000_000
  };
}

/** @param {unknown[]} rows */
const nosOf = (rows) => rows.map((r) => String(/** @type {any} */ (r).commentNo));

describe('POP の全件の読みは、昔 IndexedDB へ移した配信でも今の記録を落とさない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('IDB に 1〜3、chrome.storage に 1〜5(チャンク)+6(テール)→ 1〜6 を1件ずつ・重なりは chrome.storage の行', async () => {
    const before = entries(1, 3);
    const store = storedRecord(LV, before, entries(4, 5), entries(6, 6));
    await putIntoCommentDb(LV, before);

    for (const read of [readAllCommentsForLive, readCommentsForExport]) {
      const rows = await read(LV, depsFor(store));
      expect(nosOf(rows), read.name).toEqual(['1', '2', '3', '4', '5', '6']);
      // IDB の行は項目を絞って保存している(番号の id)。重なった行は chrome.storage 側の行を使う。
      expect(rows[0], read.name).toMatchObject({ commentNo: '1', id: before[0].id, nickname: '名前1' });
    }
  });

  it('IDB にしか無い行(移行後〜2026-06-01 の 3,4)と、その後の chrome.storage の行(5,6)を両方残す', async () => {
    await putIntoCommentDb(LV, entries(1, 4));
    const store = storedRecord(LV, entries(1, 2), entries(5, 6), []);

    for (const read of [readAllCommentsForLive, readCommentsForExport]) {
      const rows = await read(LV, depsFor(store));
      expect(nosOf(rows), read.name).toEqual(['1', '2', '3', '4', '5', '6']);
    }
  });

  it('IDB が空なら今まで通り chrome.storage だけ', async () => {
    const store = storedRecord(LV, entries(1, 2), entries(3, 3), entries(4, 4));
    for (const read of [readAllCommentsForLive, readCommentsForExport]) {
      expect(nosOf(await read(LV, depsFor(store))), read.name).toEqual(['1', '2', '3', '4']);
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
    for (const read of [readAllCommentsForLive, readCommentsForExport]) {
      const ra = await read(a, depsFor(store));
      const rb = await read(b, depsFor(store));
      expect(nosOf(ra), read.name).toEqual(['1', '2', '3', '4']);
      expect(nosOf(rb), read.name).toEqual(['1', '2', '3', '4', '5']);
      expect(ra.every((r) => /** @type {any} */ (r).liveId === a), read.name).toBe(true);
      expect(rb.every((r) => /** @type {any} */ (r).liveId === b), read.name).toBe(true);
    }
  });
});

describe('重ね方は自動バックアップ(background.js)と同じ決まり', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const bg = readFileSync(join(here, '../../extension/background.js'), 'utf8');
  /** @param {string} name */
  function cut(name) {
    const start = bg.search(new RegExp(`function ${name}\\(`));
    expect(start, name).toBeGreaterThan(-1);
    const from = bg.lastIndexOf('\n', start) + 1;
    const end = bg.indexOf('\n}\n', start) + 2;
    return bg.slice(from, end);
  }
  // 裏方の控えの読み(background.js readAllCommentsForBackupLocal → 束の readAllCommentsForBackup)に、
  //   IDB の行 d と chrome.storage の行 l(本体の鍵)を渡す。
  const readForBackup = new Function('chrome', `${cut('readAllCommentsForBackupLocal')}\n    return readAllCommentsForBackupLocal;`);
  /** @param {string} lv @param {unknown[]} d @param {unknown[]} l */
  const mergeForBackup = (lv, d, l) => {
    const store = { [`nls_comments_${lv}`]: l };
    /** @param {string[]} keys */
    const get = async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]]));
    return readForBackup({ storage: { local: { get } } })(lv, d);
  };

  it('番号のある行で、POP の重ね方と裏方の控えの重ね方が同じ行を同じ順で返す', async () => {
    const local = entries(2, 6);
    const db = entries(1, 4).map((r) => ({ ...r, id: undefined, nickname: undefined }));
    for (const [d, l] of [[db, local], [[], local], [db, []], [db.concat(db), local.concat(local)]]) {
      expect(mergeCommentDbRowsWithLocal(LV, d, l)).toEqual(await mergeForBackup(LV, d, l));
    }
  });

  it('chrome.storage の行に無い項目を IDB の行から足すのも同じ(画面から読み直した人の ID の無い行・番号の無い来場の行)', async () => {
    const db = entries(1, 4).map((r, i) => ({ ...r, id: 100 + i, dkey: buildDedupeKey(LV, r), is184: i === 1 }));
    const arrival = createCommentEntry({
      liveId: LV,
      commentNo: '',
      text: 'ゆーざー さんが来場しました',
      userId: '',
      arrivalCapture: 'dom',
      capturedAt: 1_766_000_000_500
    });
    const arrivalInDb = { liveId: LV, dkey: 'x', commentNo: '', text: arrival.text, userId: null, capturedAt: arrival.capturedAt, id: 99 };
    const local = [arrival].concat(
      entries(2, 6).map((r) => ({ ...r, userId: r.commentNo === '3' ? 'u_other' : null, nickname: undefined, vpos: undefined, arrivalCapture: 'dom' }))
    );
    const dbAll = [arrivalInDb].concat(db);
    const pop = /** @type {any[]} */ (mergeCommentDbRowsWithLocal(LV, dbAll, local));
    expect(pop).toEqual(await mergeForBackup(LV, dbAll, local));
    expect(pop.map((r) => r.commentNo)).toEqual(['', '1', '2', '3', '4', '5', '6']);
    expect(pop[0]).toBe(arrival);
    expect(pop[2]).toMatchObject({ id: local[1].id, userId: 'u2', nickname: '名前2', vpos: 200, is184: true, arrivalCapture: 'dom' });
    // 人の ID が違う行(3)には何も足さない
    expect(pop[3]).toBe(local[2]);
    expect(pop[6]).toBe(local[5]);
  });
});
