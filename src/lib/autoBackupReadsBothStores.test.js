// 自動バックアップ(extension/background.js の backupLiveCommentsIfNeeded)が、
// 昔 IndexedDB へ移した印(nls_cdb_migrated_<lv>)のある配信でも、今の記録(chrome.storage)を控えに入れること。
// 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDedupeKey, createCommentEntry } from './commentRecord.js';
import { planMigrateMainToChunks, planAppendRowsAsChunks } from './commentChunkStore.js';
import { commentDbMigratedKey } from './storageKeys.js';

const here = dirname(fileURLToPath(import.meta.url));
const bg = readFileSync(join(here, '../../extension/background.js'), 'utf8');

/** background.js から関数を 1 つ切り出す(async も含む) */
function cut(name) {
  const start = bg.search(new RegExp(`(?:async )?function ${name}\\(`));
  expect(start, name).toBeGreaterThan(-1);
  const from = bg.lastIndexOf('\n', start) + 1;
  const end = bg.indexOf('\n}\n', start) + 2;
  return bg.slice(from, end);
}

/** background.js の const 定義を 1 行切り出す */
function constLine(name) {
  const m = bg.match(new RegExp(`^const ${name} = .*;$`, 'm'));
  expect(m, name).not.toBeNull();
  return /** @type {RegExpMatchArray} */ (m)[0];
}

/** @param {Record<string, unknown>} store */
function fakeChrome(store) {
  return {
    storage: {
      local: {
        /** @param {string|string[]} keys */
        get: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          /** @type {Record<string, unknown>} */
          const out = {};
          for (const k of list) if (k in store) out[k] = structuredClone(store[k]);
          return out;
        }
      }
    }
  };
}

function load(chrome) {
  const names = [
    'AUTO_BACKUP_DB_NAME', 'AUTO_BACKUP_DB_STORE', 'AUTO_BACKUP_DB_VERSION', 'AUTO_BACKUP_MAX_PER_LIVE',
    'COMMENT_DB_NAME', 'COMMENT_DB_STORE', 'COMMENT_DB_VERSION', 'COMMENT_DB_INDEX_BY_LIVE',
    'COMMENT_DB_INDEX_BY_DKEY', 'COMMENT_TEXT_MAX_CHARS'
  ];
  const fns = [
    'commentsStorageKey', 'chunkIndexKeyLocal', 'chunkStorageKeyLocal', 'tailStorageKeyLocal', 'isChunkIndexLocal',
    'readAllCommentsForLiveLocal', 'commentDbMigratedKeyLocal', 'normalizeCommentTextLocal', 'buildDedupeKeyLocal',
    'openCommentDb', 'normalizeCommentDbRecord', 'appendCommentsToDb', 'readAllCommentsForLiveDb',
    'isIndexedDbAvailable', 'canonicalWatchUrl', 'openAutoBackupDb', 'saveInternalAutoBackup',
    'mergeCommentDbRowsWithLocalForBackup', 'backupLiveCommentsIfNeeded'
  ];
  const body = `${names.map(constLine).join('\n')}
    ${fns.map(cut).join('\n')}
    return { backupLiveCommentsIfNeeded, openCommentDb, appendCommentsToDb, openAutoBackupDb };`;
  return new Function('chrome', body)(chrome);
}

const LV = 'lv349876543';

/** 記録の本物の形(createCommentEntry)で n 件 */
function entries(from, to, lid = LV) {
  const out = [];
  for (let no = from; no <= to; no += 1) {
    out.push(
      createCommentEntry({
        liveId: lid,
        commentNo: String(no),
        text: `コメント${no}`,
        userId: `u${no % 7}`,
        nickname: `名前${no}`,
        vpos: no * 100,
        capturedAt: 1_766_000_000_000 + no * 1000
      })
    );
  }
  return out;
}

async function putIntoCommentDb(api, rows) {
  const db = await api.openCommentDb();
  try {
    await api.appendCommentsToDb(db, LV, rows.map((r) => ({ ...r, dkey: buildDedupeKey(LV, r) })));
  } finally {
    db.close();
  }
}

async function snapshotsInDb(api) {
  const db = await api.openAutoBackupDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction('snapshots').objectStore('snapshots').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

const meta = { commentCount: 1, updatedAt: 200, lastBackedUpdatedAt: 100, watchUrl: '' };
const nosOf = (rows) => rows.map((r) => String(r.commentNo));

describe('自動バックアップは、昔 IndexedDB へ移した配信でも今の記録を控えに入れる', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('移した印があり IDB に 1〜3、chrome.storage に 1〜5(チャンク)+6(テール)→ 控えは 1〜6 を1件ずつ', async () => {
    // 移す前の記録 1〜3 は IDB にも写った。2026-06-01 以降の 4〜6 は chrome.storage にだけある。
    const before = entries(1, 3);
    const plan1 = planMigrateMainToChunks(LV, before);
    const plan2 = planAppendRowsAsChunks(LV, plan1.index, entries(4, 5));
    const store = {
      ...plan1.writes,
      ...plan2.writes,
      [`nls_cchunk_index_${LV}`]: plan2.index,
      [`nls_ctail_${LV}`]: entries(6, 6),
      [commentDbMigratedKey(LV)]: true
    };
    const api = load(fakeChrome(store));
    await putIntoCommentDb(api, before);

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ liveId: LV, backupCount: 6 });
    const snaps = await snapshotsInDb(api);
    expect(snaps).toHaveLength(1);
    expect(snaps[0].commentCount).toBe(6);
    expect(nosOf(snaps[0].payload.comments)).toEqual(['1', '2', '3', '4', '5', '6']);
    // 重なった行は chrome.storage 側(項目を絞っていない)を使う。
    expect(snaps[0].payload.comments[0]).toMatchObject({ commentNo: '1', id: before[0].id, nickname: '名前1' });
  });

  it('移した印はあるが IDB が空(移行の読みが失敗した印)でも、chrome.storage の記録で控えを作る', async () => {
    const plan = planMigrateMainToChunks(LV, entries(1, 4));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const api = load(fakeChrome(store));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ backupCount: 4 });
    const snaps = await snapshotsInDb(api);
    expect(nosOf(snaps[0].payload.comments)).toEqual(['1', '2', '3', '4']);
  });

  it('IDB にしか無い行(移行後〜2026-06-01 の分)も落とさない', async () => {
    const plan = planMigrateMainToChunks(LV, entries(1, 2));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const api = load(fakeChrome(store));
    await putIntoCommentDb(api, entries(1, 4));

    await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const snaps = await snapshotsInDb(api);
    expect(nosOf(snaps[0].payload.comments)).toEqual(['1', '2', '3', '4']);
  });

  it('移した印が無い配信は今まで通り chrome.storage だけ(IDB の別の配信 lv3498765430 を混ぜない)', async () => {
    const plan = planMigrateMainToChunks(LV, entries(1, 2));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index };
    const api = load(fakeChrome(store));
    const other = 'lv3498765430';
    const db = await api.openCommentDb();
    try {
      const rows = entries(1, 3, other);
      await api.appendCommentsToDb(db, other, rows.map((r) => ({ ...r, dkey: buildDedupeKey(other, r) })));
    } finally {
      db.close();
    }

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ backupCount: 2 });
    const snaps = await snapshotsInDb(api);
    expect(snaps[0].payload.comments.every((r) => r.liveId === LV)).toBe(true);
  });
});
