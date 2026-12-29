// 自動バックアップ(extension/background.js の backupLiveCommentsIfNeeded)が、
// 昔 IndexedDB へ移した印(nls_cdb_migrated_<lv>)のある配信でも、今の記録(chrome.storage)を控えに入れること。
// 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildCommentDedupeState, buildDedupeKey, createCommentEntry, mergeNewCommentsIncremental } from './commentRecord.js';
import { readAllCommentsForBackup, readAllCommentsForLive } from './readAllCommentsForLive.js';
import { foldNdgrUpgradeRows } from './ndgrSameNoUpgrade.js';
import { planMigrateMainToChunks, planAppendRowsAsChunks } from './commentChunkStore.js';
import { commentDbMigratedKey } from './storageKeys.js';
import { SW_BACKFILL_STAGED_ROWS_MAX, buildSwBackfillStagedWrite } from './swBackfillStaging.js';
// background.js が importScripts で読む束の中身(globalThis.__nlsCommentMerge を置く)。
import '../extension/comment-merge-sw-entry.js';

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
    'readAllCommentsForBackupLocal', 'backupLiveCommentsIfNeeded'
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

// 2026-12-28: 控えの重ね方の「同じコメント」の決め方を、保存の正本(commentRecord.js buildDedupeKey)と揃える。
//   background.js は手書きの写し(番号の無い行は取り込んだ「秒」で決める)を持っていて、正本の
//   「番号の無い行は人と vpos で決める」(2026-12-14)が入っていなかった。
describe('自動バックアップの「同じコメント」は保存の正本(buildDedupeKey)と同じ', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  /** 番号の無い匿名のコメント(人と vpos を持つ) */
  function anon(text, vpos, capturedAt, userId = 'a:Zx9kQ') {
    return createCommentEntry({ liveId: LV, commentNo: '', text, userId, vpos, capturedAt });
  }

  it('流れ(feed)で IDB に入った匿名コメントと、後の過去ログ取り込みで chrome.storage に入った同じコメント → 控えは1件', async () => {
    // 同じコメント(同じ人・同じ vpos)。取り込んだ時刻だけ 3 秒ずれる(feed は保存した瞬間・backfill は配信開始+vpos)。
    const feed = anon('わこつ', 12_345, 1_766_000_123_900);
    const backfill = anon('わこつ', 12_345, 1_766_000_126_450);
    expect(buildDedupeKey(LV, feed)).toBe(buildDedupeKey(LV, backfill));
    const plan = planMigrateMainToChunks(LV, [backfill].concat(entries(1, 2)));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const api = load(fakeChrome(store));
    await putIntoCommentDb(api, [feed]);

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ backupCount: 3 });
    const snaps = await snapshotsInDb(api);
    expect(snaps[0].payload.comments.filter((r) => r.text === 'わこつ')).toHaveLength(1);
  });

  it('同じ人が同じ1秒に同じ文を2回(vpos が違う=別のコメント)→ 控えから1件消さない', async () => {
    const first = anon('草', 50_010, 1_766_000_500_100);
    const second = anon('草', 50_060, 1_766_000_500_600);
    expect(buildDedupeKey(LV, first)).not.toBe(buildDedupeKey(LV, second));
    const plan = planMigrateMainToChunks(LV, [first, second]);
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const api = load(fakeChrome(store));
    await putIntoCommentDb(api, [first]);

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ backupCount: 2 });
    const snaps = await snapshotsInDb(api);
    expect(snaps[0].payload.comments.map((r) => r.vpos)).toEqual([50_010, 50_060]);
  });

  it('裏方は POP と同じ重ね方の束を読む(写しを持たない)', () => {
    expect(bg).toContain("importScripts('dist/comment-merge-sw.js')");
    const build = readFileSync(join(here, '../../scripts/build.mjs'), 'utf8');
    expect(build).toContain("entryPoints: ['src/extension/comment-merge-sw-entry.js'], outfile: 'extension/dist/comment-merge-sw.js'");
    expect(/** @type {any} */ (globalThis).__nlsCommentMerge.readAllCommentsForBackup).toBe(readAllCommentsForBackup);
    expect(readFileSync(join(here, 'readAllCommentsForLive.js'), 'utf8')).toMatch(/export async function readAllCommentsForBackup[\s\S]*mergeCommentDbRowsWithLocal\(lv, dbRows, rows\)/);
    expect(cut('backupLiveCommentsIfNeeded')).not.toContain('buildDedupeKeyLocal');
    expect(cut('readAllCommentsForBackupLocal')).not.toContain('buildDedupeKeyLocal');
  });

  it('前の決め方の鍵(秒)で IDB に入っている行も、項目から鍵を作り直すので二重にも消えもしない', async () => {
    // 昔の移行(buildDedupeKeyLocal)や昔の content が書いた dkey は秒の形。控えは dkey を読まない。
    const old = anon('こんばんは', 7_000, 1_766_000_700_000);
    const oldDkey = `${LV}||こんばんは|${Math.floor(old.capturedAt / 1000)}|a:Zx9kQ`;
    const plan = planMigrateMainToChunks(LV, [old].concat(entries(1, 3)));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const api = load(fakeChrome(store));
    const db = await api.openCommentDb();
    try {
      await api.appendCommentsToDb(db, LV, [{ ...old, dkey: oldDkey }].concat(entries(1, 4).map((r) => ({ ...r, dkey: buildDedupeKey(LV, r) }))));
    } finally {
      db.close();
    }

    await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const snaps = await snapshotsInDb(api);
    expect(snaps[0].payload.comments.map((r) => r.commentNo || r.text)).toEqual(['こんばんは', '1', '2', '3', '4']);
  });
});

// 2026-12-28: 同じ番号の「画面の行 → 通信の行」は、追記専用のチャンクに通信の行を印付き(ndgrUpgrade)で足し、
//   読む側(commentChunkStore.js readChunkedComments の foldNdgrUpgradeRows)で1行に畳む。
//   控えはチャンクをそのままつないでいたので、畳む前の2行(本文の欠けた画面の行+印付きの行)が控えに入っていた。
describe('自動バックアップは、同じ番号の印付きの通信の行を POP と同じく1行に畳む', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  /** 本物の書き手(mergeNewCommentsIncremental → planAppendRowsAsChunks)で、画面の行の後に通信の行が来た記録を作る */
  function storeWithUpgrade(extra = {}) {
    const dom = createCommentEntry({ liveId: LV, commentNo: '5', text: 'abc', userId: '111', nickname: '画面の名前', capturedAt: 1_766_000_005_000 });
    const ndgr = { liveId: LV, commentNo: '5', text: 'abc😀', userId: '111', vpos: 500, arrivalCapture: 'ndgr', capturedAt: 1_766_000_004_800 };
    const state = buildCommentDedupeState(LV, []);
    const first = mergeNewCommentsIncremental(LV, state, entries(1, 4).concat([dom]));
    const plan1 = planMigrateMainToChunks(LV, first.added);
    const later = mergeNewCommentsIncremental(LV, state, [ndgr, ...entries(6, 7)]);
    expect(later.added.filter((r) => r.ndgrUpgrade === true)).toHaveLength(1);
    const plan2 = planAppendRowsAsChunks(LV, plan1.index, later.added);
    return { ...plan1.writes, ...plan2.writes, [`nls_cchunk_index_${LV}`]: plan2.index, ...extra };
  }

  /** POP・書き出しと同じ読み(readAllCommentsForLive) */
  async function popRows(store) {
    const getMany = async (keys) => fakeChrome(store).storage.local.get(keys);
    return readAllCommentsForLive(LV, { readAllFromCommentDb: async () => null, getMany, nowMs: 1_766_000_100_000 });
  }

  it('移した印の無い配信(今の記録): 控えは 1〜7 を1件ずつ、5番は通信の版で印を持たない(POP と同じ)', async () => {
    const store = storeWithUpgrade();
    const api = load(fakeChrome(store));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    expect(nosOf(shown)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(done).toMatchObject({ backupCount: 7 });
    const snaps = await snapshotsInDb(api);
    const rows = snaps[0].payload.comments;
    expect(snaps[0].commentCount).toBe(7);
    expect(nosOf(rows)).toEqual(nosOf(shown));
    expect(rows.find((r) => r.commentNo === '5')).toMatchObject({ text: 'abc😀', vpos: 500, nickname: '画面の名前' });
    expect(rows.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });

  it('昔 IndexedDB へ移した印のある配信でも、5番は通信の版の1行', async () => {
    const store = storeWithUpgrade({ [commentDbMigratedKey(LV)]: true });
    const api = load(fakeChrome(store));
    await putIntoCommentDb(api, entries(1, 3));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    expect(done).toMatchObject({ backupCount: 7 });
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(rows.filter((r) => r.commentNo === '5')).toEqual([expect.objectContaining({ text: 'abc😀', vpos: 500 })]);
    expect(rows.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });

  it('テールにいる印付きの通信の行も、チャンクの画面の行へ畳む', async () => {
    const dom = createCommentEntry({ liveId: LV, commentNo: '5', text: 'abc', userId: '111', capturedAt: 1_766_000_005_000 });
    const plan = planMigrateMainToChunks(LV, entries(1, 4).concat([dom]));
    const store = {
      ...plan.writes,
      [`nls_cchunk_index_${LV}`]: plan.index,
      [`nls_ctail_${LV}`]: [{ liveId: LV, commentNo: '5', text: 'abc😀', userId: '111', vpos: 500, arrivalCapture: 'ndgr', capturedAt: 1_766_000_004_800, ndgrUpgrade: true }]
    };
    const api = load(fakeChrome(store));

    await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(nosOf(rows)).toEqual(nosOf(shown));
    expect(rows.filter((r) => r.commentNo === '5')).toEqual([expect.objectContaining({ text: 'abc😀' })]);
    expect(rows.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });

  it('畳む決まりは POP の読みと同じ物(束の foldNdgrUpgradeRows)を使う', () => {
    // 控えの読みは POP と同じチャンクの読み(readChunkedComments が foldNdgrUpgradeRows で畳む)を通る。
    expect(foldNdgrUpgradeRows).toBeTypeOf('function');
    expect(readFileSync(join(here, 'commentChunkStore.js'), 'utf8')).toContain('rows: foldNdgrUpgradeRows(rows).rows');
    expect(readFileSync(join(here, 'readAllCommentsForLive.js'), 'utf8')).toMatch(/export async function readAllCommentsForBackup[\s\S]*readChunkedComments\(/);
    expect(cut('backupLiveCommentsIfNeeded')).toContain('await readAllCommentsForBackupLocal(lid, fromDb, ');
  });
});

// 2026-12-29: 控えの行は POP・書き出し(readAllCommentsForLive)と同じ行にする。
//   (a) 畳み込み(テール → チャンク)は「チャンクを書く」と「テールを空にする」が別の書き込み。間で止まる・
//       テールの書き込みが時間切れになる・タブを閉じると、同じ行がチャンクの末尾とテールの両方に残る。
//       POP はテールを mergeTailRowsIntoDisplay で本体の末尾と突き合わせるが、控えはつないでいたので2件入っていた。
//   (b) SW の遡り取得の取り置き(nls_swbf_staged_<lv>)は、その配信を開いたタブが畳み込むまで記録に無い。
//       ch… のタブが次の枠へ移ると前の枠は開かれないので、取り置きのまま残る。POP は重ねて見せるが、控えには無かった。
describe('自動バックアップの行は POP の読み(readAllCommentsForLive)と同じ', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  /** content が受け取る生の行(テールに置く形・createCommentEntry 前) */
  function raw(no) {
    return { liveId: LV, commentNo: String(no), text: `コメント${no}`, userId: `u${no % 7}`, nickname: `名前${no}`, vpos: no * 100, capturedAt: 1_766_000_000_000 + no * 1000 };
  }
  const anonRaw = { liveId: LV, commentNo: '', text: '番号なし', userId: 'a:Zx9kQ', vpos: 777, capturedAt: 1_766_000_007_500 };

  /** POP・書き出しと同じ読み */
  async function popRows(store, readAllFromCommentDb = async () => null) {
    const getMany = async (keys) => fakeChrome(store).storage.local.get(keys);
    return readAllCommentsForLive(LV, { readAllFromCommentDb, getMany, nowMs: 1_766_000_100_000 });
  }
  const keysOf = (rows) => rows.map((r) => `${r.commentNo}|${r.text}`);

  /**
   * 本物の書き手で「畳み込みはチャンクへ書けたが、テールを空にする書き込みがまだ」の記録を作る。
   *   1〜4 は前の畳み込みでチャンクへ。テールの 5〜7 と番号の無い行を畳み込み(mergeNewCommentsIncremental →
   *   planAppendRowsAsChunks)、テールの鍵には同じ生の行が残っている。
   */
  function storeFoldedButTailNotCleared(extra = {}) {
    const state = buildCommentDedupeState(LV, []);
    const first = mergeNewCommentsIncremental(LV, state, [1, 2, 3, 4].map((n) => createCommentEntry(raw(n))));
    const plan1 = planMigrateMainToChunks(LV, first.added);
    const tail = [raw(5), raw(6), anonRaw, raw(7)];
    const fold = mergeNewCommentsIncremental(LV, state, tail.map((r) => createCommentEntry(r)));
    expect(fold.added).toHaveLength(4);
    const plan2 = planAppendRowsAsChunks(LV, plan1.index, fold.added);
    return { ...plan1.writes, ...plan2.writes, [`nls_cchunk_index_${LV}`]: plan2.index, [`nls_ctail_${LV}`]: tail, ...extra };
  }

  it('(a) チャンクの末尾とテールに同じ行が残っていても、控えは POP と同じ1件ずつ(番号の無い行も)', async () => {
    const store = storeFoldedButTailNotCleared();
    const api = load(fakeChrome(store));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    expect(keysOf(shown)).toEqual(['1|コメント1', '2|コメント2', '3|コメント3', '4|コメント4', '5|コメント5', '6|コメント6', '|番号なし', '7|コメント7']);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(keysOf(rows)).toEqual(keysOf(shown));
    expect(done).toMatchObject({ backupCount: 8 });
  });

  it('(a) 昔 IndexedDB へ移した印のある配信でも同じ', async () => {
    const store = storeFoldedButTailNotCleared({ [commentDbMigratedKey(LV)]: true });
    const api = load(fakeChrome(store));
    const dbRows = [1, 2].map((n) => createCommentEntry(raw(n)));
    await putIntoCommentDb(api, dbRows);

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store, async () => dbRows);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(keysOf(rows)).toEqual(keysOf(shown));
    expect(done).toMatchObject({ backupCount: 8 });
  });

  it('(a) テールにだけある新しい行は落とさない(畳み込み前のテール)', async () => {
    const plan = planMigrateMainToChunks(LV, [1, 2, 3].map((n) => createCommentEntry(raw(n))));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [`nls_ctail_${LV}`]: [raw(4), anonRaw, raw(5)] };
    const api = load(fakeChrome(store));

    await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(keysOf(rows)).toEqual(['1|コメント1', '2|コメント2', '3|コメント3', '4|コメント4', '|番号なし', '5|コメント5']);
    expect(keysOf(rows)).toEqual(keysOf(shown));
  });

  it('(b) 取り置き(まだ記録へ畳み込まれていない SW の遡り取得)の行も、POP と同じく控えに入る', async () => {
    const plan = planMigrateMainToChunks(LV, [3, 4, 5].map((n) => createCommentEntry(raw(n))));
    // SW の取り置きは本物の書き手(buildSwBackfillStagedWrite)で。1〜2 は記録に無い、5 は記録と重なる。
    const staged = buildSwBackfillStagedWrite({ lid: LV, existingStaged: null, newRows: [raw(1), raw(2), raw(5)], stopReason: 'done', now: 1_766_000_050_000 });
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, ...staged.items };
    const api = load(fakeChrome(store));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    expect(keysOf(shown).sort()).toEqual(['1|コメント1', '2|コメント2', '3|コメント3', '4|コメント4', '5|コメント5']);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(keysOf(rows)).toEqual(keysOf(shown));
    expect(done).toMatchObject({ backupCount: 5 });
  });

  it('(b) 取り置きの本体からあふれた行(spill の鍵)も入る', async () => {
    const plan = planMigrateMainToChunks(LV, [1].map((n) => createCommentEntry(raw(n))));
    const first = buildSwBackfillStagedWrite({ lid: LV, existingStaged: null, newRows: [raw(2), raw(3)], stopReason: '', now: 1, spillSuffix: 'a' });
    // 本体の上限を超えるぶんを足し、古い側(2・3)を spill へ。
    const many = Array.from({ length: SW_BACKFILL_STAGED_ROWS_MAX }, (_, i) => raw(100 + i));
    const second = buildSwBackfillStagedWrite({ lid: LV, existingStaged: first.payload, newRows: many, stopReason: 'done', now: 2, spillSuffix: 'b' });
    expect(Object.keys(second.items)).toHaveLength(2);
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, ...second.items };
    const api = load(fakeChrome(store));

    const done = await api.backupLiveCommentsIfNeeded(LV, meta, '');
    const shown = await popRows(store);
    const rows = (await snapshotsInDb(api))[0].payload.comments;
    expect(rows.length).toBe(shown.length);
    expect(keysOf(rows)).toEqual(keysOf(shown));
    expect(keysOf(rows)).toEqual(expect.arrayContaining(['2|コメント2', '3|コメント3']));
    expect(done).toMatchObject({ backupCount: SW_BACKFILL_STAGED_ROWS_MAX + 3 });
  });
});

// 2026-12-29: 本体の一部が読めないとき、前の良い控えを押し出さず、欠けた控えを「済み」にしない。
describe('自動バックアップは、本体の一部しか読めないとき', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  /** 1〜3 と 4〜6 の2つの束のうち、2つ目が読めない記録 */
  function missingSecondChunk() {
    const plan1 = planMigrateMainToChunks(LV, entries(1, 3));
    const plan2 = planAppendRowsAsChunks(LV, plan1.index, entries(4, 6));
    return { ...plan1.writes, [`nls_cchunk_index_${LV}`]: plan2.index };
  }

  it('前の控えより多くなければ残さない', async () => {
    const api = load(fakeChrome(missingSecondChunk()));
    expect(await api.backupLiveCommentsIfNeeded(LV, { ...meta, lastBackupCount: 6 }, '')).toMatchObject({ backupCount: 0, partial: true });
    expect(await snapshotsInDb(api)).toHaveLength(0);
  });

  it('前の控えが無ければ、読めた分だけでも残し、一部だけと伝える', async () => {
    const api = load(fakeChrome(missingSecondChunk()));
    expect(await api.backupLiveCommentsIfNeeded(LV, meta, '')).toMatchObject({ backupCount: 3, partial: true });
    expect(await snapshotsInDb(api)).toHaveLength(1);
  });

  it('1件も読めなければ何も返さず、控えの位置を進めない', async () => {
    const plan = planMigrateMainToChunks(LV, entries(1, 3));
    const api = load(fakeChrome({ [`nls_cchunk_index_${LV}`]: plan.index }));
    expect(await api.backupLiveCommentsIfNeeded(LV, meta, '')).toBeNull();
    expect(await snapshotsInDb(api)).toHaveLength(0);
  });

  it('IDB 移行フラグの読み取りが失敗したら migratedToDb=false 扱いにせず投げる', async () => {
    const plan = planMigrateMainToChunks(LV, entries(1, 3));
    const store = { ...plan.writes, [`nls_cchunk_index_${LV}`]: plan.index, [commentDbMigratedKey(LV)]: true };
    const mKey = commentDbMigratedKey(LV);
    const chrome = {
      storage: {
        local: {
          get: async (keys) => {
            const list = Array.isArray(keys) ? keys : [keys];
            if (list.includes(mKey)) throw new Error('transient storage read error');
            const out = {};
            for (const k of list) if (k in store) out[k] = structuredClone(store[k]);
            return out;
          }
        }
      }
    };
    const api = load(chrome);
    await putIntoCommentDb(api, entries(1, 5));

    await expect(api.backupLiveCommentsIfNeeded(LV, meta, '')).rejects.toThrow('transient storage read error');
    expect(await snapshotsInDb(api)).toHaveLength(0);
  });
});
