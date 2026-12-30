/**
 * MV3 Service Worker
 *
 * - 初回インストール/ブラウザ起動時: 既存 watch タブへ注入して即利用可能にする
 * - 拡張更新時: 既存 watch タブをリロードし、古い extension context を残さない
 */
// nls-sw-fingerprint: 5f9fcf865016

// @ts-nocheck — service worker; Chrome API と動的インデックスが多く checkJs コストが高い
// 2026-12-07: Chrome が「この service worker はもう止まった」と判断した後に届いた API 呼び出しは、
//   Chrome 側が Error('No SW') で断る(extensions/browser/extension_function_dispatcher.cc)。
//   自己更新の chrome.runtime.reload() 直後など、消えていく古い worker で起きる。やり直す相手が無いので
//   この1件だけ黙らせ、chrome://extensions のエラー欄に出さない。importScripts より前に置き、同梱分も全部受ける。
self.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.message === 'No SW') e.preventDefault();
});
// PR1-b-1: backfill SW エンジン(ビルド産物)。既存コードは無改修(設計正本: memory/reference_backfill_sw_migration_pr1b.md)
try { importScripts('dist/backfill-sw.js'); } catch (e) { console.warn('[NLS] backfill-sw load failed', e); } // eslint-disable-line no-undef
// v0.1.1802: 開発版(展開して読み込み)が、拡張のフォルダの新しい版に自分で入れ替わる(キット extension-self-update)。
//   ストア版(manifest に update_url)では何もしない。
try { importScripts('dist/self-update-sw.js'); } catch (e) { console.warn('[NLS] self-update load failed', e); } // eslint-disable-line no-undef
// 自分の投稿の控え(nls_self_posted_recents)の書き手を裏方1人にする。popup と content が同時に書いて1件消える競合を断つ(lib/selfPostedRecentsOwner.js)。
try { importScripts('dist/self-posted-sw.js'); } catch (e) { console.warn('[NLS] self-posted load failed', e); } // eslint-disable-line no-undef
// 影響力の人数の控え(nls_influence_v1)の書き手を裏方1人にする。別のタブが同時に書くと先に書いた人の人数が消えていた(lib/influenceCacheOwner.js)。
try { importScripts('dist/influence-cache-sw.js'); } catch (e) { console.warn('[NLS] influence-cache load failed', e); } // eslint-disable-line no-undef
// 会場に出す小さい代わりの顔を描く(lib/smallFace.js)
try { importScripts('dist/small-face-sw.js'); } catch (e) { console.warn('[NLS] small-face load failed', e); } // eslint-disable-line no-undef
// 名前・顔の控えとフォロワー数の控えの書き手はここ1人(lib/profileCacheOwner.js)
try { importScripts('dist/profile-cache-sw.js'); } catch (e) { console.warn('[NLS] profile-cache load failed', e); } // eslint-disable-line no-undef
// 新しく入れた人は、説明を読んで同意するまで記録を始めない(lib/recordingConsent.js)。
try { importScripts('dist/recording-consent-sw.js'); } catch (e) { console.warn('[NLS] recording-consent load failed', e); } // eslint-disable-line no-undef
// 自動バックアップで IDB と chrome.storage の行を重ねる決まり。POP と同じ物(lib/mergeCommentDbRowsWithLocal.js・同じコメントは buildDedupeKey)。
try { importScripts('dist/comment-merge-sw.js'); } catch (e) { console.warn('[NLS] comment-merge load failed', e); } // eslint-disable-line no-undef
// 2026-11-05 りんく「メインに統合したい」: YouTube Live 版を同梱(記録・会場・コメビュの受け口は YT_… の名前だけで答える)。
//   中身は extension-youtube/src/background-entry.js(scripts/youtube-build.mjs が本体向けに束ねる)。
try { importScripts('dist/yt-background.js'); } catch (e) { console.warn('[NLS] youtube load failed', e); } // eslint-disable-line no-undef

/** 2分おきの見回りを予約する(self-update-sw.js が読めなかった時は何もしない)。 */
function ensureSelfUpdateAlarm() {
  try { globalThis.__nlsSelfUpdate?.scheduleSelfUpdateCheck(); } catch { /* no-op */ }
}

const MATCH_PATTERNS = [
  'https://*.nicovideo.jp/*',
  'http://127.0.0.1:3456/*',
  'http://localhost:3456/*'
];
const KEY_AUTO_BACKUP_STATE = 'nls_auto_backup_state';
// 控えを作った位置。書くのはここだけ。件数と時刻の台帳(上の鍵)は視聴ページが書くので、こちらからは書き戻さない
const KEY_AUTO_BACKUP_CURSOR = 'nls_auto_backup_cursor';
const KEY_LAST_WATCH_URL = 'nls_last_watch_url';
/** 配置未保存プロファイル向け: install または update で true → content が一度だけ書込 */
const KEY_INSTALL_PANEL_PLACEMENT_PENDING = 'nls_install_panel_placement_pending_v1';
const AUTO_BACKUP_ALARM = 'nls_auto_backup_every_5m';
const AUTO_BACKUP_PERIOD_MINUTES = 5;
const AUTO_BACKUP_DB_NAME = 'nls_auto_backup_v1';
const AUTO_BACKUP_DB_STORE = 'snapshots';
const AUTO_BACKUP_DB_VERSION = 1;
const AUTO_BACKUP_MAX_PER_LIVE = 24;

function commentsStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_comments_${id}`;
}

// v0.1.509: 追記専用チャンク（src/lib/commentChunkStore.js）のキー/読み出しのローカル版。
//   background は src/lib をバンドルしないため、commentsStorageKey と同様にミラーする。
function chunkIndexKeyLocal(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cchunk_index_${id}`;
}
function chunkStorageKeyLocal(liveId, seq) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cchunk_${id}_${Math.max(0, Math.floor(Number(seq) || 0))}`;
}
function tailStorageKeyLocal(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_ctail_${id}`;
}
function isChunkIndexLocal(obj, liveId) {
  if (!obj || typeof obj !== 'object') return false;
  if (Number(obj.v) !== 1) return false;
  if (!Array.isArray(obj.seqs)) return false;
  if (!Number.isFinite(Number(obj.total))) return false;
  const want = String(liveId || '').trim().toLowerCase();
  if (String(obj.liveId || '').trim().toLowerCase() !== want) return false;
  return true;
}
// 本体（チャンク or 従来 main にフォールバック）＋未畳み込みテールを連結して返す。
async function readAllCommentsForLiveLocal(liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  const idxKey = chunkIndexKeyLocal(lid);
  const mainKey = commentsStorageKey(lid);
  let rows = [];
  const idxBag = await chrome.storage.local.get(idxKey);
  const index = idxBag[idxKey];
  if (isChunkIndexLocal(index, lid) && Array.isArray(index.seqs) && index.seqs.length) {
    const seqs = index.seqs.slice().sort((a, b) => a - b);
    const keys = seqs.map((seq) => chunkStorageKeyLocal(lid, seq));
    const bag = await chrome.storage.local.get(keys);
    for (const k of keys) {
      const part = bag[k];
      if (Array.isArray(part)) rows = rows.concat(part);
    }
  } else {
    const mainBag = await chrome.storage.local.get(mainKey);
    rows = Array.isArray(mainBag[mainKey]) ? mainBag[mainKey] : [];
  }
  const tKey = tailStorageKeyLocal(lid);
  const tailBag = await chrome.storage.local.get(tKey);
  const tail = Array.isArray(tailBag[tKey]) ? tailBag[tKey] : [];
  if (tail.length) {
    rows = rows.concat(
      tail.filter((r) => r && typeof r === 'object' && String(r.text ?? '').trim())
    );
  }
  return rows;
}

/* ================================================================== */
/* v0.1.514: コメント本体 IndexedDB（拡張オリジン・SW が単一書き手）            */
/*                                                                      */
/* chrome.storage.local（値まるごと structured clone・約120 writes/min・       */
/* 50MB 超で劣化・多タブで単一ストアを奪い合い）から IndexedDB へ移す。SW が     */
/* 全タブの append を 1 本に集約して書くので、ページ描画スレッドは重い書きから    */
/* 解放され、多タブ競合も根治する。                                            */
/*                                                                      */
/* スキーマ定数は src/lib/commentDb.js の正本をミラー（ESM import 不可の手書き    */
/* SW のため）。drift は src/lib/commentDb.test.js がリテラル検査で検知する。     */
/* dedupe キー（dkey）は content（buildDedupeKey）が付与して渡す。SW はキー式を   */
/* 持たず dkey だけで重複判定する（移行時だけ下の buildDedupeKeyLocal を使う）。   */
/* ================================================================== */
const COMMENT_DB_NAME = 'nls_comment_db_v1';
const COMMENT_DB_STORE = 'comments';
const COMMENT_DB_VERSION = 1;
const COMMENT_DB_INDEX_BY_LIVE = 'byLive';
const COMMENT_DB_INDEX_BY_DKEY = 'byDkey';
const COMMENT_TEXT_MAX_CHARS = 1000;
const CDB_APPEND_MESSAGE_TYPE = 'NLS_CDB_APPEND';
const CDB_ENSURE_MESSAGE_TYPE = 'NLS_CDB_ENSURE';
const CDB_SUMMARY_RECENT_MAX = 60;
const CDB_MIGRATE_BATCH = 2000;

/* feat/multitab-scale-globalcap: Offscreen 書き手への転送（opt-in）。              */
/*   SW は ephemeral（5分で停止し append のたび DB open/close）なので、IDB の常駐    */
/*   書き手を Offscreen Document に逃がす経路を用意する。content が mode:'offscreen' */
/*   で生 rows を送ってきたときだけ、Offscreen を保証して転送し、戻りの total/recent  */
/*   で summary（chrome.storage）を書く（Offscreen は storage 不可なので SW が書く）。 */
const OFFSCREEN_URL = 'offscreen.html';
const OFFSCREEN_APPEND_TYPE = 'NLS_OFFSCREEN_CDB_APPEND';
let _creatingOffscreen = null;

async function hasOffscreenDocument() {
  try {
    if (chrome.runtime.getContexts) {
      const ctxs = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT']
      });
      return Array.isArray(ctxs) && ctxs.length > 0;
    }
  } catch {
    /* fall through */
  }
  // 古い Chrome 用フォールバック（SW グローバルの clients）。getContexts は 116+、offscreen は
  //   109+ なので 109〜115 ではこちらで存在確認する。
  try {
    const swClients = globalThis.clients;
    if (swClients && swClients.matchAll) {
      const matched = await swClients.matchAll();
      const want = chrome.runtime.getURL(OFFSCREEN_URL);
      return matched.some((c) => c.url === want);
    }
  } catch {
    /* no-op */
  }
  return false;
}

async function ensureOffscreenDocument() {
  if (!chrome.offscreen || !chrome.offscreen.createDocument) return false;
  try {
    if (await hasOffscreenDocument()) return true;
    if (_creatingOffscreen) {
      await _creatingOffscreen;
      return true;
    }
    _creatingOffscreen = chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['WORKERS'],
      justification:
        'Maintain a persistent IndexedDB writer for locally-stored broadcast comments across multiple tabs.'
    });
    await _creatingOffscreen;
    _creatingOffscreen = null;
    return true;
  } catch {
    _creatingOffscreen = null;
    // 競合（既に作成済み等）は存在確認で吸収する。
    try {
      return await hasOffscreenDocument();
    } catch {
      return false;
    }
  }
}

function deriveAppendTabKey(sender) {
  const tabId = sender && sender.tab && sender.tab.id != null ? sender.tab.id : null;
  const frameId = sender && sender.frameId != null ? sender.frameId : 0;
  if (tabId != null) return `t${tabId}:${frameId}`;
  return `u${(sender && sender.url) || '_'}`;
}

function commentDbSummaryKeyLocal(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cdb_summary_${id}`;
}
function commentDbMigratedKeyLocal(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_cdb_migrated_${id}`;
}

// src/lib/commentRecord.js の normalizeCommentText / buildDedupeKey ミラー（移行専用）。
function normalizeCommentTextLocal(value) {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim()
    .slice(0, COMMENT_TEXT_MAX_CHARS);
}
function buildDedupeKeyLocal(liveId, rec) {
  const text = normalizeCommentTextLocal(rec && rec.text);
  const no = String((rec && rec.commentNo) ?? '').trim();
  // src/lib/commentRecord.js buildDedupeKey の写し(2026-12-05: 公式番号は番号だけで同じコメント)。
  if (/^\d+$/.test(no)) return `${liveId}|${no}`;
  if (no) return `${liveId}|${no}|${text}`;
  const sec = Math.floor(Number((rec && rec.capturedAt) || 0) / 1000);
  const uid = String((rec && rec.userId) ?? '').trim();
  return `${liveId}||${text}|${sec}|${uid}`;
}

function openCommentDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(COMMENT_DB_NAME, COMMENT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(COMMENT_DB_STORE)) {
        const store = db.createObjectStore(COMMENT_DB_STORE, {
          keyPath: 'id',
          autoIncrement: true
        });
        store.createIndex(COMMENT_DB_INDEX_BY_LIVE, 'liveId', { unique: false });
        store.createIndex(COMMENT_DB_INDEX_BY_DKEY, 'dkey', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function normalizeCommentDbRecord(liveId, row) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid || !row || typeof row !== 'object') return null;
  const text = String(row.text ?? '').trim();
  if (!text) return null;
  const dkey = String(row.dkey ?? '').trim();
  if (!dkey) return null;
  const rec = {
    liveId: lid,
    dkey,
    commentNo: String(row.commentNo ?? '').trim(),
    text,
    userId: row.userId != null ? String(row.userId) : null,
    capturedAt: Math.max(0, Number(row.capturedAt) || 0) || Date.now()
  };
  if (row.nickname) rec.nickname = String(row.nickname);
  if (row.avatarUrl) rec.avatarUrl = String(row.avatarUrl);
  if (row.avatarObserved) rec.avatarObserved = true;
  if (row.vpos != null) rec.vpos = Number(row.vpos);
  if (row.accountStatus != null) rec.accountStatus = Number(row.accountStatus);
  if (row.is184) rec.is184 = true;
  if (row.selfPosted) rec.selfPosted = true;
  return rec;
}

function appendCommentsToDb(db, liveId, rows) {
  const lid = String(liveId || '').trim().toLowerCase();
  const list = Array.isArray(rows) ? rows : [];
  return new Promise((resolve, reject) => {
    if (!lid || list.length === 0) {
      resolve({ added: 0 });
      return;
    }
    let added = 0;
    const batchSeen = new Set();
    const tx = db.transaction(COMMENT_DB_STORE, 'readwrite');
    const store = tx.objectStore(COMMENT_DB_STORE);
    const dkeyIndex = store.index(COMMENT_DB_INDEX_BY_DKEY);
    for (const row of list) {
      const rec = normalizeCommentDbRecord(lid, row);
      if (!rec) continue;
      if (batchSeen.has(rec.dkey)) continue;
      batchSeen.add(rec.dkey);
      const getReq = dkeyIndex.getKey(rec.dkey);
      getReq.onsuccess = () => {
        if (getReq.result === undefined || getReq.result === null) {
          const addReq = store.add(rec);
          // 個別 add の失敗（稀な制約衝突など）はトランザクション全体を abort させない。
          addReq.onerror = (e) => {
            try {
              e.preventDefault();
            } catch {
              /* no-op */
            }
          };
          addReq.onsuccess = () => {
            added += 1;
          };
        }
      };
      // 個別 getKey の失敗も全体を巻き込まない。
      getReq.onerror = (e) => {
        try {
          e.preventDefault();
        } catch {
          /* no-op */
        }
      };
    }
    tx.oncomplete = () => resolve({ added });
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function countCommentsForLiveDb(db, liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  return new Promise((resolve, reject) => {
    if (!lid) {
      resolve(0);
      return;
    }
    const tx = db.transaction(COMMENT_DB_STORE, 'readonly');
    const idx = tx.objectStore(COMMENT_DB_STORE).index(COMMENT_DB_INDEX_BY_LIVE);
    const req = idx.count(IDBKeyRange.only(lid));
    req.onsuccess = () => {
      const n = Number(req.result);
      resolve(Number.isFinite(n) && n >= 0 ? n : 0);
    };
    req.onerror = () => reject(req.error);
  });
}

function readRecentCommentsForLiveDb(db, liveId, n) {
  const lid = String(liveId || '').trim().toLowerCase();
  const want = Math.max(0, Math.floor(Number(n) || 0));
  return new Promise((resolve, reject) => {
    if (!lid || want === 0) {
      resolve([]);
      return;
    }
    const out = [];
    const tx = db.transaction(COMMENT_DB_STORE, 'readonly');
    const idx = tx.objectStore(COMMENT_DB_STORE).index(COMMENT_DB_INDEX_BY_LIVE);
    const curReq = idx.openCursor(IDBKeyRange.only(lid), 'prev');
    curReq.onsuccess = () => {
      const cursor = curReq.result;
      if (!cursor || out.length >= want) {
        out.reverse();
        resolve(out);
        return;
      }
      out.push(cursor.value);
      cursor.continue();
    };
    curReq.onerror = () => reject(curReq.error);
  });
}

function readAllCommentsForLiveDb(db, liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  return new Promise((resolve, reject) => {
    if (!lid) {
      resolve([]);
      return;
    }
    const out = [];
    const tx = db.transaction(COMMENT_DB_STORE, 'readonly');
    const idx = tx.objectStore(COMMENT_DB_STORE).index(COMMENT_DB_INDEX_BY_LIVE);
    const curReq = idx.openCursor(IDBKeyRange.only(lid));
    curReq.onsuccess = () => {
      const cursor = curReq.result;
      if (!cursor) {
        resolve(out);
        return;
      }
      out.push(cursor.value);
      cursor.continue();
    };
    curReq.onerror = () => reject(curReq.error);
  });
}

// 既存 chrome.storage.local（main/chunk/tail）→ IDB の初回移行（live ごと 1 回）。
async function ensureLiveMigratedToDb(liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return;
  const mkey = commentDbMigratedKeyLocal(lid);
  const bag = await chrome.storage.local.get(mkey);
  if (bag[mkey] === true) return;
  let existing = [];
  try {
    existing = await readAllCommentsForLiveLocal(lid);
  } catch {
    existing = [];
  }
  if (existing.length) {
    const db = await openCommentDb();
    try {
      for (let i = 0; i < existing.length; i += CDB_MIGRATE_BATCH) {
        const slice = existing.slice(i, i + CDB_MIGRATE_BATCH).map((r) => ({
          ...r,
          dkey: buildDedupeKeyLocal(lid, r)
        }));
        await appendCommentsToDb(db, lid, slice);
      }
    } finally {
      db.close();
    }
  }
  await chrome.storage.local.set({ [mkey]: true });
}

// 与えられた total/recent から summary（chrome.storage）+ auto-backup 状態を書く。
//   Offscreen 経路では Offscreen が IDB から集計した値を渡してくる（SW は再走査しない）。
async function writeCommentDbSummaryFromValues(liveId, watchUrl, total, recentInput) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return 0;
  const now = Date.now();
  const recent = (Array.isArray(recentInput) ? recentInput : []).map((r) => ({
    commentNo: String(r.commentNo ?? ''),
    text: String(r.text ?? ''),
    userId: r.userId != null ? String(r.userId) : null,
    capturedAt: Number(r.capturedAt) || 0,
    ...(r.vpos != null ? { vpos: Number(r.vpos) } : {}),
    is184: r.is184 === true
  }));
  const summary = { v: 1, liveId: lid, total, updatedAt: now, recent };

  // auto-backup 状態（5分周期の backup が IDB から読み直すためのメタ）。
  const stBag = await chrome.storage.local.get(KEY_AUTO_BACKUP_STATE);
  const st = normalizeAutoBackupState(stBag[KEY_AUTO_BACKUP_STATE]);
  const prev = st.lives[lid] || {};
  st.lives[lid] = {
    ...prev,
    liveId: lid,
    commentCount: total,
    updatedAt: now,
    lastCommentAt: now,
    watchUrl: String(watchUrl || prev.watchUrl || '').trim()
  };

  await chrome.storage.local.set({
    [commentDbSummaryKeyLocal(lid)]: summary,
    [KEY_AUTO_BACKUP_STATE]: st
  });
  return total;
}

// append 後に popup 初期描画用の軽量サマリと auto-backup 状態を更新する（SW 直書き経路）。
async function writeCommentDbSummaryAndBackupState(db, liveId, watchUrl) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return 0;
  const total = await countCommentsForLiveDb(db, lid);
  const recentFull = await readRecentCommentsForLiveDb(db, lid, CDB_SUMMARY_RECENT_MAX);
  return writeCommentDbSummaryFromValues(lid, watchUrl, total, recentFull);
}

async function handleCommentDbAppend(msg, sender) {
  const lid = String(msg?.liveId || '').trim().toLowerCase();
  if (!/^lv\d{1,15}$/.test(lid)) return { ok: false };
  if (!isIndexedDbAvailable()) return { ok: false, reason: 'no_idb' };
  await ensureLiveMigratedToDb(lid);
  const watchUrl =
    String(msg?.watchUrl || '').trim() ||
    (sender && sender.tab && sender.tab.url ? String(sender.tab.url) : '');

  // feat/multitab-scale-globalcap: Offscreen 書き手モード（content が mode:'offscreen' + 生 rows）。
  //   Offscreen を保証して転送し、戻りの total/recent で summary を書く（Offscreen は storage 不可）。
  //   Offscreen を作れない/応答しない環境は no_offscreen を返し、content が従来経路へフォールバック。
  if (msg?.mode === 'offscreen') {
    const rawRows = Array.isArray(msg?.rawRows) ? msg.rawRows : [];
    const ready = await ensureOffscreenDocument();
    if (!ready) return { ok: false, reason: 'no_offscreen' };
    let resp = null;
    try {
      resp = await chrome.runtime.sendMessage({
        type: OFFSCREEN_APPEND_TYPE,
        liveId: lid,
        rawRows,
        tabKey: deriveAppendTabKey(sender)
      });
    } catch {
      resp = null;
    }
    if (!resp || !resp.ok) return { ok: false, reason: 'offscreen_failed' };
    const total = await writeCommentDbSummaryFromValues(
      lid,
      watchUrl,
      Number(resp.total) || 0,
      Array.isArray(resp.recent) ? resp.recent : []
    );
    return { ok: true, added: Number(resp.added) || 0, total };
  }

  // 従来（v0.1.515）: dkey 付き rows を SW が直接 IDB へ書く。
  const rows = Array.isArray(msg?.rows) ? msg.rows : [];
  const db = await openCommentDb();
  let added = 0;
  let total = 0;
  try {
    const res = await appendCommentsToDb(db, lid, rows);
    added = res.added;
    total = await writeCommentDbSummaryAndBackupState(db, lid, watchUrl);
  } finally {
    db.close();
  }
  return { ok: true, added, total };
}

async function handleCommentDbEnsure(msg) {
  const lid = String(msg?.liveId || '').trim().toLowerCase();
  if (!/^lv\d{1,15}$/.test(lid)) return { ok: false };
  if (!isIndexedDbAvailable()) return { ok: false, reason: 'no_idb' };
  await ensureLiveMigratedToDb(lid);
  const db = await openCommentDb();
  try {
    const total = await writeCommentDbSummaryAndBackupState(
      db,
      lid,
      String(msg?.watchUrl || '').trim()
    );
    return { ok: true, total };
  } finally {
    db.close();
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== CDB_APPEND_MESSAGE_TYPE && msg.type !== CDB_ENSURE_MESSAGE_TYPE)) {
    return undefined;
  }
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  const work =
    msg.type === CDB_APPEND_MESSAGE_TYPE
      ? handleCommentDbAppend(msg, sender)
      : handleCommentDbEnsure(msg);
  work.then(reply).catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

function normalizeAutoBackupState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawLives =
    src &&
    typeof src === 'object' &&
    'lives' in src &&
    src.lives &&
    typeof src.lives === 'object'
      ? src.lives
      : {};
  const lives = {};
  for (const [liveId, meta] of Object.entries(rawLives)) {
    const lid = String(liveId || '').trim().toLowerCase();
    if (!lid) continue;
    const row = meta && typeof meta === 'object' ? meta : {};
    lives[lid] = {
      liveId: lid,
      commentCount: Math.max(0, Number(row.commentCount) || 0),
      updatedAt: Math.max(0, Number(row.updatedAt) || 0),
      lastCommentAt: Math.max(0, Number(row.lastCommentAt) || 0),
      watchUrl: String(row.watchUrl || '').trim(),
      lastBackupAt: Math.max(0, Number(row.lastBackupAt) || 0),
      lastBackedUpdatedAt: Math.max(0, Number(row.lastBackedUpdatedAt) || 0),
      lastBackupCount: Math.max(0, Number(row.lastBackupCount) || 0)
    };
  }
  return { lives };
}

function canonicalWatchUrl(liveId, rawUrl) {
  const lid = String(liveId || '').trim().toLowerCase();
  const url = String(rawUrl || '').trim();
  if (url && url.includes(lid)) return url;
  return `https://live.nicovideo.jp/watch/${lid}`;
}

function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined';
}

function openAutoBackupDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUTO_BACKUP_DB_NAME, AUTO_BACKUP_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUTO_BACKUP_DB_STORE)) {
        const store = db.createObjectStore(AUTO_BACKUP_DB_STORE, {
          keyPath: 'id',
          autoIncrement: true
        });
        store.createIndex('byLive', 'liveId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveInternalAutoBackup(payload) {
  if (!isIndexedDbAvailable()) return false;
  const db = await openAutoBackupDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_DB_STORE, 'readwrite');
      const store = tx.objectStore(AUTO_BACKUP_DB_STORE);
      const idx = store.index('byLive');
      const liveId = String(payload?.liveId || '').trim().toLowerCase();

      const addReq = store.add({
        liveId,
        exportedAt: Number(payload?.exportedAtEpochMs || Date.now()) || Date.now(),
        updatedAt: Number(payload?.updatedAt || 0) || 0,
        lastCommentAt: Number(payload?.lastCommentAt || 0) || 0,
        commentCount: Math.max(0, Number(payload?.commentCount) || 0),
        watchUrl: String(payload?.watchUrl || '').trim(),
        payload
      });
      addReq.onerror = () => reject(addReq.error);
      addReq.onsuccess = () => {
        const getReq = idx.getAll(liveId);
        getReq.onerror = () => reject(getReq.error);
        getReq.onsuccess = () => {
          const all = Array.isArray(getReq.result) ? getReq.result : [];
          all.sort(
            (a, b) =>
              (Number(a?.exportedAt || 0) - Number(b?.exportedAt || 0)) ||
              (Number(a?.id || 0) - Number(b?.id || 0))
          );
          const overflow = Math.max(0, all.length - AUTO_BACKUP_MAX_PER_LIVE);
          for (let i = 0; i < overflow; i += 1) {
            const id = Number(all[i]?.id || 0);
            if (id > 0) store.delete(id);
          }
        };
      };

      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

/**
 * 自動バックアップの控え(IndexedDB)のうち、もう見張っていない配信の分を消す。
 * 配信ごとの上限(AUTO_BACKUP_MAX_PER_LIVE)はあるが、配信をまたぐ上限が無く、見た配信の数だけ
 * コメント全件の控えが残り続けていた。見張りの一覧(state.lives・content 側で新しい 40 本)に無い配信の控えを消す。
 * 一覧が空のときは何も消さない(読み損ねで全部消さないため)。
 * @param {Iterable<string>} keepLiveIds
 */
async function pruneAutoBackupSnapshotsToLives(keepLiveIds) {
  const keep = new Set([...keepLiveIds].map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  if (!keep.size || !isIndexedDbAvailable()) return 0;
  const db = await openAutoBackupDb();
  let removed = 0;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_DB_STORE, 'readwrite');
      const store = tx.objectStore(AUTO_BACKUP_DB_STORE);
      // 中身(コメント全件)は読まず、配信 ID と主キーだけをなめる。
      const req = store.index('byLive').openKeyCursor();
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        if (!keep.has(String(cur.key || '').trim().toLowerCase())) {
          store.delete(cur.primaryKey);
          removed += 1;
        }
        cur.continue();
      };
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    /* best-effort: 次の周期でまた試す */
  } finally {
    db.close();
  }
  return removed;
}

// Same value as FOLLOWING_LIST_TTL_MS in src/lib/commenterFollowingListCap.js.
const FOLLOWING_LIST_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes the commenters' following lists once any of them is over 24 hours old.
 * Removes the whole key instead of rewriting it, so a list the user has just deleted can never come back.
 */
async function purgeExpiredFollowingLists() {
  const key = 'nls_commenter_following_list_v1';
  try {
    const lists = (await chrome.storage.local.get(key))[key];
    if (!lists) return;
    const oldest = Date.now() - FOLLOWING_LIST_KEEP_MS;
    if (Object.values(lists).some((row) => !(Number(row?.fetchedAt) >= oldest))) await chrome.storage.local.remove(key);
  } catch {
    // no-op
  }
}

async function ensureAutoBackupAlarm() {
  try {
    const existing = await chrome.alarms.get(AUTO_BACKUP_ALARM);
    if (existing) return;
    chrome.alarms.create(AUTO_BACKUP_ALARM, {
      delayInMinutes: AUTO_BACKUP_PERIOD_MINUTES,
      periodInMinutes: AUTO_BACKUP_PERIOD_MINUTES
    });
  } catch {
    // no-op
  }
}

/**
 * 自動バックアップの行を、POP・書き出しの読み(src/lib/readAllCommentsForLive.js)と同じ行で読む。
 *   dist/comment-merge-sw.js の束の readAllCommentsForBackup(POP と同じ物: チャンクの印付きの行を畳む・
 *   テールを本体の末尾と突き合わせる・IDB と重ねる・取り置きを重ねる)を使う。
 *   2026-12-28: 以前はここに手書きの重ね方の写しがあり、同じコメントの決め方が保存の正本(buildDedupeKey)から遅れていた。
 *   2026-12-29: 以前はチャンクとテールをつないでいたので、畳み込みの途中(チャンクは書けたがテールを空にする前)だと
 *   同じ行が2件入り、取り置き(nls_swbf_staged_<lv>)の行は入っていなかった。
 *   束が読めない・本体やテールが読めないときは投げる(この周期は控えを作らない。違う決まりで重ねた控えを作らない)。
 * @param {string} liveId
 * @param {unknown[]|null} dbRows 昔 IDB へ移した配信の IDB の行(移していなければ null)
 * @param {() => void} [onPartial] 本体の一部が読めなかったときに呼ぶ
 */
function readAllCommentsForBackupLocal(liveId, dbRows, onPartial) {
  return globalThis.__nlsCommentMerge.readAllCommentsForBackup(liveId, {
    dbRows,
    getMany: (keys) => chrome.storage.local.get(keys),
    nowMs: Date.now(),
    onPartial
  });
}

async function backupLiveCommentsIfNeeded(liveId, meta, lastWatchUrl) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return null;
  if ((Number(meta?.commentCount) || 0) <= 0) return null;
  if ((Number(meta?.updatedAt) || 0) <= (Number(meta?.lastBackedUpdatedAt) || 0)) {
    return null;
  }

  // v0.1.509: 全チャンク＋テールを連結して backup（チャンク移行後も取りこぼさない）。
  // v0.1.514: IDB 移行済みの live は IDB も読む（移行後〜2026-06-01 の行は IDB にしか無い）。
  let comments = [];
  const mKey = commentDbMigratedKeyLocal(lid);
  const mbag = await chrome.storage.local.get(mKey);
  const migratedToDb = mbag[mKey] === true;
  // 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
  //   移行済みの印は昔 IDB を使った配信に残るので、印があっても chrome.storage を必ず読み、IDB の行と重ねる。
  //   IDB が読めないときは今まで通り投げる(この周期は控えを作らない=読めない分を「無い」として控えにしない)。
  let fromDb = null;
  if (migratedToDb && isIndexedDbAvailable()) {
    const db = await openCommentDb();
    try {
      fromDb = await readAllCommentsForLiveDb(db, lid);
    } finally {
      db.close();
    }
  }
  let partial = false;
  comments = await readAllCommentsForBackupLocal(lid, fromDb, () => { partial = true; });
  if (!comments.length) return null;
  // 一部しか読めず、前の控えより多くもないなら残さない(1配信の控えは数に上限があり、前の良い控えを押し出す)。
  if (partial && comments.length <= (Number(meta?.lastBackupCount) || 0)) {
    return { liveId: lid, backupAt: 0, backedUpdatedAt: Number(meta?.updatedAt) || 0, backupCount: 0, partial };
  }

  const exportedAt = Date.now();
  const payload = {
    kind: 'nicolivelog-auto-backup',
    version: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    exportedAtEpochMs: exportedAt,
    liveId: lid,
    watchUrl: canonicalWatchUrl(lid, meta?.watchUrl || lastWatchUrl),
    commentCount: comments.length,
    updatedAt: Number(meta?.updatedAt) || 0,
    lastCommentAt: Number(meta?.lastCommentAt) || 0,
    comments
  };
  const saved = await saveInternalAutoBackup(payload);
  if (!saved) return null;
  return {
    liveId: lid,
    backupAt: exportedAt,
    backedUpdatedAt: Number(meta?.updatedAt) || 0,
    backupCount: comments.length,
    partial
  };
}

/** 一部しか読めなかった配信を、コメントが増えなくても読み直す回数。欠けたまま戻らない記録を毎周期読み続けない。 */
const AUTO_BACKUP_PARTIAL_RETRIES = 3;

/** @type {Promise<void>} 遅い PC で前の周期が終わる前に次の周期が来ても、重ねて動かさない */
let autoBackupCycleChain = Promise.resolve();
function runAutoBackupCycleQueued() {
  autoBackupCycleChain = autoBackupCycleChain.then(runAutoBackupCycle).catch(() => {});
  return autoBackupCycleChain;
}

async function runAutoBackupCycle() {
  const bag = await chrome.storage.local.get([KEY_AUTO_BACKUP_STATE, KEY_AUTO_BACKUP_CURSOR, KEY_LAST_WATCH_URL]);
  const state = normalizeAutoBackupState(bag[KEY_AUTO_BACKUP_STATE]);
  const cursor = bag[KEY_AUTO_BACKUP_CURSOR] || {};
  const lastWatchUrl = String(bag[KEY_LAST_WATCH_URL] || '').trim();
  const entries = Object.entries(state.lives).sort(
    (a, b) => (Number(a[1]?.updatedAt) || 0) - (Number(b[1]?.updatedAt) || 0)
  );
  if (!entries.length) return;

  /** 台帳に残っている配信の位置だけを持ち越す @type {Record<string, { at: number, updatedAt: number, count: number, partialTries?: number }>} */
  const next = {};
  let changed = false;
  for (const [liveId, meta] of entries) {
    // 位置がまだ無い配信は、台帳にある前の版の印から始める(更新した直後に全部を作り直さない)
    const lastBackedUpdatedAt = Number(cursor[liveId]?.updatedAt) || meta.lastBackedUpdatedAt;
    const lastBackupCount = Number(cursor[liveId]?.count) || Number(meta.lastBackupCount) || 0;
    if (cursor[liveId]) next[liveId] = cursor[liveId];
    try {
      const done = await backupLiveCommentsIfNeeded(liveId, { ...meta, lastBackedUpdatedAt, lastBackupCount }, lastWatchUrl);
      if (!done) continue;
      const saved = { at: done.backupAt || Number(cursor[liveId]?.at) || 0, count: done.backupCount || lastBackupCount };
      const tries = Number(cursor[liveId]?.partialTries) || 0;
      next[liveId] = done.partial && tries < AUTO_BACKUP_PARTIAL_RETRIES
        ? { ...saved, updatedAt: lastBackedUpdatedAt, partialTries: tries + 1 }
        : { ...saved, updatedAt: done.backedUpdatedAt };
      changed = true;
    } catch {
      // no-op
    }
  }
  if (!changed) return;

  await chrome.storage.local.set({ [KEY_AUTO_BACKUP_CURSOR]: next });
  const freshState = normalizeAutoBackupState((await chrome.storage.local.get(KEY_AUTO_BACKUP_STATE))[KEY_AUTO_BACKUP_STATE]);
  await pruneAutoBackupSnapshotsToLives(Object.keys(freshState.lives));
}

async function queryTargetTabs() {
  try {
    return await chrome.tabs.query({ url: MATCH_PATTERNS });
  } catch {
    return [];
  }
}

/** 配信の視聴以外(トップ・動画ページ)には、1.5MB の記録エンジンを入れない。 */
function isNicoWatchUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const host = u.hostname.toLowerCase();
    const path = u.pathname || '';
    if ((host === '127.0.0.1' || host === 'localhost') && u.port === '3456') return /\/watch\//.test(path);
    if (host === 'koken.nicovideo.jp' || host === 'audition.nicovideo.jp') return true;
    if (host === 'nicoad.nicovideo.jp') return /\/live\/publish\/lv\d+/i.test(path);
    if (host === 'live.nicovideo.jp' || host === 'sp.live.nicovideo.jp') return /\/watch\//.test(path) || /\/embed\//.test(path);
    return /\/watch\/(lv|ch)\d+/i.test(path);
  } catch {
    return false;
  }
}

/**
 * 拡張の更新で読み直すタブか。記録や会場の仕組みが載る視聴ページ(ニコ生の配信・ニコニコ動画の視聴)だけ。
 * トップ・大百科・アカウント設定などを読み直すと、書きかけの文や見ていた位置が消える。
 */
function isNicoUpdateReloadTarget(url) {
  if (isNicoWatchUrl(url)) return true;
  try {
    const u = new URL(String(url || ''));
    const host = u.hostname.toLowerCase();
    return (host === 'www.nicovideo.jp' || host === 'sp.nicovideo.jp' || host === 'nicovideo.jp') && /^\/watch\//.test(u.pathname || '');
  } catch {
    return false;
  }
}

const NLS_BOOT_FILES = new Set(['dist/content.js', 'dist/yt-venue-inline.js', 'dist/nico-video-watch.js']);
/** @type {Set<string>} */
const nlsBootedFrames = new Set();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'NLS_BOOT_ENGINE') return;
  const file = String(msg.file || '');
  const tabId = sender?.tab?.id;
  const frameId = typeof sender?.frameId === 'number' ? sender.frameId : 0;
  if (!NLS_BOOT_FILES.has(file) || typeof tabId !== 'number') {
    sendResponse({ ok: false });
    return;
  }
  const key = `${tabId}:${frameId}:${file}`;
  if (nlsBootedFrames.has(key)) {
    sendResponse({ ok: true, already: true });
    return;
  }
  nlsBootedFrames.add(key);
  chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: [file] })
    .then(() => sendResponse({ ok: true }))
    .catch(() => {
      nlsBootedFrames.delete(key);
      sendResponse({ ok: false });
    });
  return true;
});

try {
  chrome.webNavigation.onCommitted.addListener((details) => {
    nlsBootedFrames.delete(`${details.tabId}:${details.frameId}:dist/content.js`);
    nlsBootedFrames.delete(`${details.tabId}:${details.frameId}:dist/yt-venue-inline.js`);
    nlsBootedFrames.delete(`${details.tabId}:${details.frameId}:dist/nico-video-watch.js`);
  });
} catch {
  /* 権限が無くても、ページを開いたときの入口スクリプトが頼み直す */
}

async function injectIntoExistingTabs() {
  const tabs = await queryTargetTabs();
  for (const tab of tabs) {
    if (!tab.id || tab.id === chrome.tabs.TAB_ID_NONE) continue;
    if (!isNicoWatchUrl(tab.url || tab.pendingUrl || '')) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['dist/page-intercept.js'],
        world: 'MAIN'
      });
    } catch {
      // タブがクラッシュ済み等
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['dist/content-boot.js']
      });
    } catch {
      // no-op
    }
  }
}

/**
 * ★v0.1.1384: 拡張更新時に watch タブを自動リロードする(既存機能)。
 *   ここに【実行痕跡】を残す。
 *
 * ■ なぜ計器が要るか(2026-08-13 ユーザーの困りごとから)
 *   ユーザーは拡張を更新するたび「chrome://extensions で🔄 → watch タブで F5」を
 *   手作業でやっていた(1日11版=11回)。「戻す作業が大変」。
 *   ★しかしこの関数が効いているなら **F5 は元々不要**。
 *   ところが「効いているか」を誰も測っておらず、私(司令塔)は毎回 F5 を依頼し続けていた。
 *   ＝**余計な1手を私が生み出していた疑い**がある。
 *
 * ■ 判定の仕方
 *   拡張更新の直後に状態速報を見て、`nls_last_auto_tab_reload` が
 *   「更新時刻とほぼ同時 / tabCount≧1 / reason:'update'」なら**自動で効いている**
 *   → 反映手順から F5 を消してよい。
 *   逆に痕跡が無ければ、この経路に到達していない(SW停止 or reason 不一致)と分かる。
 *   ★どちらに転んでも次の一手が決まる([[instrument-value-is-measured-by-fixes-2026-08-12]])。
 *
 * @param {string} reason onInstalled の details.reason(痕跡に残して経路を特定する)
 */
async function reloadExistingWatchTabs(reason = '') {
  const tabs = await queryTargetTabs();
  // 開発版が自分で入れ替わったときは、開いている配信タブを全部同時に読み直さない。前面のタブだけ。
  const devUpdate = String(reason || '') === 'update' && !chrome.runtime.getManifest()?.update_url;
  /** @type {Set<number> | null} */
  let foregroundIds = null;
  if (devUpdate) {
    try {
      const active = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      foregroundIds = new Set(active.map((t) => t.id).filter((id) => typeof id === 'number'));
    } catch {
      foregroundIds = new Set();
    }
  }
  let reloaded = 0;
  for (const tab of tabs) {
    if (!tab.id || tab.id === chrome.tabs.TAB_ID_NONE) continue;
    if (!isNicoUpdateReloadTarget(tab.url || tab.pendingUrl || '')) continue;
    if (foregroundIds && !foregroundIds.has(tab.id)) continue;
    try {
      await chrome.tabs.reload(tab.id);
      reloaded += 1;
    } catch {
      // no-op
    }
  }
  /*
   * ★痕跡は【リロードの後】に書く(先に書くと、失敗したのに「やった」と嘘をつく)。
   *   1キーだけの小さな書き込み=storage を圧迫しない。
   */
  try {
    await chrome.storage.local.set({
      nls_last_auto_tab_reload: {
        at: Date.now(),
        reason: String(reason || ''),
        tabCount: tabs.length,
        reloaded
      }
    });
  } catch {
    // no-op: 痕跡が残せなくてもリロード自体は済んでいる
  }
}

/**
 * 横の欄を開く人(既定)は、ツールバーを押したら Chrome 自身に開かせる。
 *   onClicked を待つと、裏方が起きるのを待つ・ほかの仕事でふさがっている秒数だけ、押しても何も出ない(2026-12-26 りんく「POP がすぐでなかった」)。
 *   ページの中に出す・別窓で開くを選んだ人は onClicked が要るので、Chrome には開かせない。
 * @param {'prefer_focus_inline' | 'always_open_popup' | 'side_panel'} policy
 */
function letChromeOpenSidePanel(policy) {
  try {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: policy === 'side_panel' }).catch(() => {});
  } catch {
    // API 未対応・ポリシー制限。onClicked が今までどおり開く
  }
}

/**
 * 内容は src/lib/migrateInlinePanelFloatToDock.js と同一（SW は ESM バンドル外のため重複）。
 */
async function migrateFloatingPanelToDockProfileOnce() {
  const K_PLACEMENT = 'nls_inline_panel_placement';
  const K_DONE = 'nls_inline_panel_float_to_dock_migrated';
  // popup で自分で選んだ配置(ポップアップ風を含む)は戻さない。src/lib/migrateInlinePanelFloatToDock.js と同一の前段ガード。
  const K_EXPLICIT = 'nls_inline_panel_placement_user_explicit_v1';
  try {
    const bag = await chrome.storage.local.get([K_PLACEMENT, K_DONE, K_EXPLICIT]);
    if (bag[K_EXPLICIT] === true) return;
    if (bag[K_DONE] === true) return;
    if (String(bag[K_PLACEMENT] || '').trim().toLowerCase() !== 'floating') {
      return;
    }
    await chrome.storage.local.set({
      [K_PLACEMENT]: 'dock_bottom',
      [K_DONE]: true
    });
  } catch {
    // no-op
  }
}

/**
 * 0.1.63 (AS): below → dock_bottom のワンショット移行（SW 側コピー）。
 * 内容は src/lib/migrateInlinePanelBelowToDock.js と同一。
 */
async function migrateBelowPanelToDockProfileOnce() {
  const K_PLACEMENT = 'nls_inline_panel_placement';
  const K_DONE = 'nls_inline_panel_below_to_dock_migrated';
  // src/lib/migrateInlinePanelBelowToDock.js と同一の前段ガード（SW 二重記載）。
  const K_EXPLICIT = 'nls_inline_panel_placement_user_explicit_v1';
  try {
    const bag = await chrome.storage.local.get([K_PLACEMENT, K_DONE, K_EXPLICIT]);
    // ユーザー明示選択済みなら値もフラグも触らない（明示選択の巻き戻し防止）。
    if (bag[K_EXPLICIT] === true) return;
    if (bag[K_DONE] === true) return;
    const p = String(bag[K_PLACEMENT] || '').trim().toLowerCase();
    if (p !== 'below') {
      // 既に dock_bottom 等なら値は変えず flag だけ立てる
      await chrome.storage.local.set({ [K_DONE]: true });
      return;
    }
    await chrome.storage.local.set({
      [K_PLACEMENT]: 'dock_bottom',
      [K_DONE]: true
    });
  } catch {
    // no-op
  }
}

/**
 * 他サービス版(横の欄 yt-sidepanel.html)で選んだ「軽い辛口もネガティブに数える」を、全サービス共通のキーへ引き継ぐ(更新時)。
 *   12-08〜12-24 の版は、他サービス版の画面の設定を仕切りの中(「ytm:」付きのキー)に保存していた。
 *   12-24(#1975)で素のキー1つに変えたとき引き継がず、外していた人が更新のあと既定の ON に戻っていた。
 *   素のキーが未保存のときだけ写す(ニコ生版や今の版で選んだ値は上書きしない)。「ytm:」付きの値は消さない。
 *   キーは src/lib/moodPrefs.js の KEY_MOOD_LIGHT_NEGATIVE と ytMergedIsolation.js の頭の写し(SW は ESM を読めない)。
 */
async function carryYtMergedMoodChoiceToSharedKey() {
  const K_SHARED = 'nls_mood_light_negative_v1';
  const K_OLD = 'ytm:' + K_SHARED;
  try {
    const bag = await chrome.storage.local.get([K_SHARED, K_OLD]);
    if (bag[K_SHARED] !== undefined || typeof bag[K_OLD] !== 'boolean') return;
    await chrome.storage.local.set({ [K_SHARED]: bag[K_OLD] });
  } catch {
    // no-op（次の更新でまた試す）
  }
}

/**
 * 0.1.7 / 0.1.8 / 0.1.9 で焼き込まれた古い `selfPosted: true` を全 `nls_comments_*` から
 * 剥がす後方互換 migration（D-4）。SW は ESM バンドル外のため、純関数を import せず
 * 同等ロジックを SW 内にハードコピー（`migrateInlinePanelFloatToDockProfileOnce` と同パターン）。
 *
 * 起動条件:
 *   ・details.previousVersion が `'0.1.0'`〜`'0.1.9'` のいずれか（fresh install では走らない）
 *   ・nls_migration_clear_stale_selfposted_done_v1 がまだ true でない
 *
 * 動作:
 *   ・chrome.storage.local の全 key を走査し、`nls_comments_` プレフィックスを集める
 *   ・各配列の各行から `selfPosted` フィールドを物理削除
 *   ・done flag を立てて再実行を防ぐ
 *
 * 副作用:
 *   ・真に自コメだった行は、次の persist サイクルで content-entry の
 *     `consumeMatchedSelfPostedRecents` が KEY_SELF_POSTED_RECENTS の pending と
 *     再マッチして `selfPosted: true` を再付与する（24h TTL 内なら）。
 *
 * @param {string|undefined} previousVersion
 */
async function migrateClearStaleSelfPostedOnce(previousVersion) {
  const K_DONE = 'nls_migration_clear_stale_selfposted_done_v1';
  const BASELINE = '0.1.10';
  try {
    // semver 比較（major.minor.patch）。不正な値は走らせない（fresh install を含む）。
    const m = String(previousVersion || '').trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return;
    const prev = [Number(m[1]), Number(m[2]), Number(m[3])];
    const base = BASELINE.split('.').map(Number);
    let runRequired = false;
    for (let i = 0; i < 3; i += 1) {
      if (prev[i] < base[i]) {
        runRequired = true;
        break;
      }
      if (prev[i] > base[i]) break;
    }
    if (!runRequired) return;

    const allBag = await chrome.storage.local.get(null);
    if (allBag[K_DONE] === true) return;

    /** @type {Record<string, unknown>} */
    const writes = {};
    let touchedKeys = 0;
    let strippedRows = 0;
    for (const [key, value] of Object.entries(allBag)) {
      if (!key.startsWith('nls_comments_')) continue;
      if (!Array.isArray(value)) continue;
      let changed = false;
      const next = value.map((row) => {
        if (row == null || typeof row !== 'object') return row;
        if (!('selfPosted' in row)) return row;
        if (row.selfPosted === true) strippedRows += 1;
        const cleaned = { ...row };
        delete cleaned.selfPosted;
        changed = true;
        return cleaned;
      });
      if (changed) {
        writes[key] = next;
        touchedKeys += 1;
      }
    }
    writes[K_DONE] = true;
    await chrome.storage.local.set(writes);
    if (typeof console !== 'undefined' && console?.info) {
      console.info(
        `[nicolivelog] stale selfPosted cleanup migration: ${strippedRows} rows ` +
          `stripped across ${touchedKeys} live(s) (previousVersion=${previousVersion})`
      );
    }
  } catch (err) {
    if (typeof console !== 'undefined' && console?.warn) {
      console.warn('[nicolivelog] stale selfPosted cleanup migration failed:', err);
    }
  }
}

/**
 * 2026-12-05 はじめにページ(welcome.html): ストアなどから【新しく入れた直後に1回だけ】開く。
 *   入れても何も開かず、何をすればよいか分からなかった(初回体験の通し確認)。
 *   開発版の読み込み(installType=development)では開かない=自動試験・自己更新・りんくの手元を邪魔しない。
 *   更新(update)では開かない。いつでも横の欄の「はじめての方へ」から開ける。
 * @param {{ reason?: string } | undefined} details
 */
async function openWelcomeOnFirstInstall(details) {
  if (details?.reason !== 'install') return;
  let initialized = false;
  /** @param {boolean} ok */
  const done = (ok) => {
    initialized = true;
    globalThis.__nlsEndInitialConsentWrite?.(ok);
  };
  try {
    const self = await chrome.management.getSelf();
    if (self.installType === 'development') { done(true); return; }
    await globalThis.__nlsRecordingConsent.begin(); // 同意をもらうまで記録しない。ページを開くより先に止める
    done(true);
    await chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  } catch {
    /* 開けなくても拡張は動く */
  } finally {
    // 同意待ちを書けなかったときは、自動の通信を送らない。
    if (!initialized) done(false);
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  // 他の処理より先に、同意待ちの書き込みを待つ約束を作る。
  if (details?.reason === 'install') globalThis.__nlsBeginInitialConsentWrite?.();
  const welcomed = openWelcomeOnFirstInstall(details);
  if (details?.reason === 'update') void globalThis.__nlsRecordingConsent?.noticeOnUpdate().catch(() => {});
  ensureSelfUpdateAlarm();
  void ensureAutoBackupAlarm();
  void ensureBackfillBgKickAlarm();
  void ensureMcpDiagDumpAlarm();
  void runMcpDiagDumpTick(); // v0.1.802: 反映直後に1回書いて司令塔がすぐ読めるように(alarm の1分を待たない)
  /*
   * ★v0.1.1855: 前処理(移行・孤児タブ掃除)を prep にまとめ、更新時のタブ読み込み直しは最大 3 秒しか待たない。
   *   2026-11-03 実機: 自己更新の後に watch タブが読み込み直されず、古い版のまま止まった(前回の更新でも同じ)。
   *   大配信中は storage の読み書きが詰まりやすく、前処理の await が長引くと reloadExistingWatchTabs に届くのが遅れる
   *   (docs/handoff/sw-reload-toil-council-MATERIAL.md の仮説 a)。ページ側の自力復帰(orphanTabAutoReload.js)と二重の安全網。
   */
  const prep = (async () => {
    await migrateFloatingPanelToDockProfileOnce();
    await migrateBelowPanelToDockProfileOnce();
    if (details?.reason === 'install') {
      try {
        await chrome.storage.local.set({
          [KEY_INSTALL_PANEL_PLACEMENT_PENDING]: true
        });
      } catch {
        // no-op
      }
    }
    /*
     * 拡張「更新」でも、配置キーが一度も保存されていないプロファイルには
     * pending を立てる。初回 watch で content がタブ幅に応じた既定（横付き等）を
     * 書けるようにする（install 以外では従来 pending が立たず横付きにならない件）。
     */
    if (details?.reason === 'update') {
      try {
        const K_PL = 'nls_inline_panel_placement';
        const K_EXPLICIT = 'nls_inline_panel_placement_user_explicit_v1';
        const bagU = await chrome.storage.local.get([K_PL, K_EXPLICIT]);
        const rawU = bagU[K_PL];
        const unset =
          rawU === undefined ||
          rawU === null ||
          (typeof rawU === 'string' && !String(rawU).trim());
        // 明示選択済みプロファイルでは pending を立てない
        // （suggestInitial が幅依存の既定で明示選択を上書きする経路を断つ）。
        if (unset && bagU[K_EXPLICIT] !== true) {
          await chrome.storage.local.set({
            [KEY_INSTALL_PANEL_PLACEMENT_PENDING]: true
          });
        }
      } catch {
        // no-op
      }
    }
    if (details?.reason === 'update') {
      await carryYtMergedMoodChoiceToSharedKey();
    }
    // D-4: 0.1.10 未満からの自動更新で「他人コメントへの誤焼き込み selfPosted」を剥がす。
    // 'install'（fresh）では走らないよう previousVersion を渡す。
    if (details?.reason === 'update') {
      await migrateClearStaleSelfPostedOnce(details?.previousVersion);
    }
    // v0.1.921: 過去 autopatrol が開いた孤児裏タブ(マーカーを失って復活し続ける)を先に掃除。
    //   reload より前に消すことで「孤児を reload して延命」を避ける。前面/手動視聴タブは触らない。
    await sweepOrphanAutopatrolTabsOnce();
  })().catch(() => {
    /* 前処理の失敗でタブの読み込み直しを止めない */
  });
  void (async () => {
    if (details?.reason === 'update') {
      await Promise.race([prep, new Promise((r) => setTimeout(r, 3000))]);
      await reloadExistingWatchTabs(String(details?.reason || ''));
    } else {
      await Promise.all([prep, welcomed]);
      await injectIntoExistingTabs();
    }
    await prep;
    await resumeAutopatrolIfEnabled();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  ensureSelfUpdateAlarm();
  void purgeExpiredFollowingLists();
  void ensureAutoBackupAlarm();
  void ensureBackfillBgKickAlarm();
  void ensureMcpDiagDumpAlarm();
  void migrateFloatingPanelToDockProfileOnce();
  void migrateBelowPanelToDockProfileOnce();
  // v0.1.921: ブラウザ起動時(セッション復元直後)に孤児巡回タブを掃除する。
  //   セッション復元で素URLに化けて復活した過去の巡回裏タブを、ここで安全に閉じる。
  //   復元が遅れて来るケースを拾うため、即時 + 3秒後の2回だけ走らせる(前面/手動視聴タブは不変)。
  void sweepOrphanAutopatrolTabsOnce();
  try {
    setTimeout(() => { void sweepOrphanAutopatrolTabsOnce(); }, 3000);
  } catch { /* no-op */ }
  void injectIntoExistingTabs();
  void resumeAutopatrolIfEnabled();
});

/* ================================================================== */
/* ★サイドパネルは【グローバル】(v0.1.1696)                              */
/*                                                                      */
/* ■ 公式の仕様(developer.chrome.com/docs/extensions/reference/api/sidePanel) */
/*   - open({tabId}) は、そのタブにタブ専用のパネルがあればそのタブだけで開く。    */
/*     無ければ【グローバルのパネル】を、そのタブと、タブ専用が開いていない全タブで開く。*/
/*   - タブ専用のパネルは、別のタブへ移ると【隠れ】、戻ると【再表示】される。     */
/* ■ 今まで(v0.1.1439〜1695)は watch タブごとに setOptions({tabId, path:'…?lv='}) で  */
/*   タブ専用にしていた。タブを切り替えるたびに隠れて再表示され、再表示のたびに Chrome 標準の */
/*   【読み込み中表示】(ダークでは黒地に灰色の横縞)が最初のフレームまで見えていた=縞。   */
/* ■ 今回: タブ専用の path を焼かない。パネルはグローバル(manifest の default_path)で、 */
/*   タブを切り替えても隠れない(再表示そのものが起きない)。どの配信を見せるかは、        */
/*   パネル自身が決める(src/extension/sidepanel-iframe-boot-entry.js が、現在のウィンドウの */
/*   アクティブなタブの lv を優先し、タブの切り替えに追従する=src/lib/sidePanelLvFromTabs.js)。*/
/*   「別の配信を掴む」過去事故の再発防止は、パネル側の pickPanelLv(曖昧なら空)が担う。  */
/* ■ ツールバーを押したときに Chrome 自身へ開かせるのは、横の欄を選んでいる人だけ         */
/*   (letChromeOpenSidePanel)。全員に効かせると onClicked が発火せず、埋め込み派の         */
/*   ツールバーが死ぬ(src/lib/sidePanel.wiring.test.js が機械照合)。                     */
/* ================================================================== */
/** このSWが起きた時刻(押下時の「SWが起きた直後か」を記録するため)。 */
const __swBootAt = Date.now();

// 2026-12-06: Chrome を開いたまま配布先を入れ替える(scripts/copy-ext.mjs)。新しく開いた拡張の画面が
//   「自分(新版)と本体(旧版)の版がずれている」と気づいたら、2分おきの見回りを待たずにすぐ見回る。
//   版が上がっていなければ何もしない・前面で拡張の画面を使っている間は待つ(判定は self-update.js のまま)。
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'NL_SELF_UPDATE_CHECK_NOW') return;
  const selfUpdate = globalThis.__nlsSelfUpdate;
  if (!selfUpdate) return;
  void selfUpdate.checkForNewVersion().catch((e) => console.warn('[self-update]', String(e?.message || e)));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  const selfUpdate = globalThis.__nlsSelfUpdate;
  if (selfUpdate && alarm?.name === selfUpdate.SELF_UPDATE_ALARM) {
    void selfUpdate.checkForNewVersion().catch((e) => console.warn('[self-update]', String(e?.message || e)));
    return;
  }
  if (alarm?.name === AUTO_BACKUP_ALARM) {
    void purgeExpiredFollowingLists();
    void runAutoBackupCycleQueued();
    return;
  }
  if (alarm?.name === AUTOPATROL_ALARM) {
    void runAutopatrolTick();
    return;
  }
  if (alarm?.name === BACKFILL_BG_KICK_ALARM) {
    void runBackfillBgKickTick();
    return;
  }
  if (alarm?.name === MCP_DIAG_DUMP_ALARM) {
    void runMcpDiagDumpTick();
  }
});

/* ================================================================== */
/* 自動巡回（Autopatrol / Phase 2b）                                          */
/*                                                                      */
/* 目的: ユーザーが配信を見ていない間も、ニコ生ランキング(公開・無認証)から      */
/*   現在放送中の lv を拾い、背景タブで 1 つずつ短時間開いて同接推定の較正データ  */
/*   を貯める。記録自体は content-entry の maybeLogConcurrentCalibrationSample   */
/*   が KEY_CONCURRENT_CALIBRATION_RING_V1 へ throttled で積む（SW は「どの配信を */
/*   開くか」のオーケストレーションだけ）。                                       */
/*                                                                      */
/* 安全側の既定:                                                          */
/*   ・既定 ON（KEY_AUTOPATROL_ENABLED が明示的に false のときだけ止まる）       */
/*   ・同時に開く巡回タブは常に 1 枚。HOLD 経過で閉じて次へ。                  */
/*   ・alarm 駆動の状態機械（alarm が rotation スケジューラ兼 SW キープアライブ）。*/
/*   ・巡回タブには #nls_autopatrol=1 を付け、content が source=autopatrol で記録。*/
/*   ・発見は公開ランキング HTML の特権 fetch + lv 正規表現抽出（API契約に非依存）。*/
/* ================================================================== */

const KEY_AUTOPATROL_ENABLED = 'nls_autopatrol_enabled_v1';
const KEY_AUTOPATROL_STATE = 'nls_autopatrol_state_v1';
const AUTOPATROL_ALARM = 'nls_autopatrol_tick';
/** alarm 周期（分）。Chrome は最小 0.5 分=30秒。古い版では 1 分に丸められても動く。 */
const AUTOPATROL_TICK_MINUTES = 0.5;
/** 1 配信を背景タブで保持する時間。content が ~30秒ごとに記録するので数サンプル取れる。 */
const AUTOPATROL_HOLD_MS = 120000;
/** queue がこの数未満になったら発見を補充する。 */
const AUTOPATROL_QUEUE_MIN = 4;
/** queue の上限（肥大防止）。 */
const AUTOPATROL_QUEUE_MAX = 200;
/** 直近に訪れた lv を覚えておく上限（すぐ再訪しないため）。 */
const AUTOPATROL_VISITED_MAX = 400;
/** 発見 fetch の最小間隔（連打で公開ページを叩かない）。 */
const AUTOPATROL_DISCOVER_MIN_INTERVAL_MS = 60000;
const AUTOPATROL_DISCOVER_TIMEOUT_MS = 8000;
const AUTOPATROL_DISCOVERY_URL = 'https://live.nicovideo.jp/ranking';
const AUTOPATROL_WATCH_BASE = 'https://live.nicovideo.jp/watch/';
const AUTOPATROL_TAB_MARK = '#nls_autopatrol=1';
const AUTOPATROL_LV_RE = /lv\d{5,12}/g;
const AUTOPATROL_LV_ONE_RE = /^lv\d{5,12}$/;

/** 同時実行ガード（alarm と storage 変更が重なっても tick を二重に走らせない）。 */
let _autopatrolTickInFlight = false;

/** @param {unknown} raw */
function normalizeAutopatrolState(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const arr = (v) =>
    Array.isArray(v) ? v.filter((x) => AUTOPATROL_LV_ONE_RE.test(String(x))) : [];
  return {
    queue: arr(s.queue).slice(0, AUTOPATROL_QUEUE_MAX),
    visited: arr(s.visited).slice(-AUTOPATROL_VISITED_MAX),
    currentTabId:
      typeof s.currentTabId === 'number' && Number.isFinite(s.currentTabId)
        ? s.currentTabId
        : null,
    currentLiveId: AUTOPATROL_LV_ONE_RE.test(String(s.currentLiveId)) ? s.currentLiveId : null,
    openedAt: Math.max(0, Number(s.openedAt) || 0),
    visitedCount: Math.max(0, Number(s.visitedCount) || 0),
    lastDiscoverAt: Math.max(0, Number(s.lastDiscoverAt) || 0),
    lastError: String(s.lastError || '').slice(0, 64),
    updatedAt: Math.max(0, Number(s.updatedAt) || 0)
  };
}

async function loadAutopatrolState() {
  try {
    const bag = await chrome.storage.local.get(KEY_AUTOPATROL_STATE);
    return normalizeAutopatrolState(bag[KEY_AUTOPATROL_STATE]);
  } catch {
    return normalizeAutopatrolState(null);
  }
}

async function saveAutopatrolState(st) {
  const next = normalizeAutopatrolState(st);
  next.updatedAt = Date.now();
  try {
    await chrome.storage.local.set({ [KEY_AUTOPATROL_STATE]: next });
  } catch {
    /* no-op */
  }
}

/*
 * 緊急停止フラグ(v0.1.919): 自動巡回(autopatrol)そのものを無効化する。
 * 真因確定=「拡張を起動した瞬間に、毎回違う配信(ランキング由来)が裏で複数タブで開く」症状の
 *   正体はこの autopatrol。resumeAutopatrolIfEnabled が起動/更新時に runAutopatrolTick を呼び、
 *   openAutopatrolTab が chrome.tabs.create({active:false}) でランキングの lv を裏タブで開いていた。
 *   既定 ON(v0.1.528)のためユーザーは意図せず動いていた。
 * false にすると getAutopatrolEnabled が常に false を返す=runAutopatrolTick の停止パスを通り、
 *   現存の巡回タブを閉じ・alarm を clear し・新規タブを一切開かなくなる(既存の正規停止処理を再利用)。
 * 原因(なぜユーザーの意図と違って動いたか)を整理し、トグル UI で明示 OFF できる導線を用意してから
 *   再開を検討する。記録(録画)や手動の視聴には影響しない。
 */
const AUTOPATROL_KILL_SWITCH = true;

async function getAutopatrolEnabled() {
  if (AUTOPATROL_KILL_SWITCH) return false;
  try {
    const bag = await chrome.storage.local.get(KEY_AUTOPATROL_ENABLED);
    // v0.1.528: 既定 ON。ユーザーが明示的に false を保存したときだけ OFF。
    //   「拡張を開いていなくても背後でデータを貯めたい」要望に対応（未設定=ON）。
    return bag[KEY_AUTOPATROL_ENABLED] !== false;
  } catch {
    // 読めないときも貯め続けたい（背景収集を止めない）＝ON 側に倒す。
    return true;
  }
}

async function ensureAutopatrolAlarm() {
  try {
    const existing = await chrome.alarms.get(AUTOPATROL_ALARM);
    if (existing) return;
    chrome.alarms.create(AUTOPATROL_ALARM, {
      delayInMinutes: AUTOPATROL_TICK_MINUTES,
      periodInMinutes: AUTOPATROL_TICK_MINUTES
    });
  } catch {
    /* no-op */
  }
}

async function clearAutopatrolAlarm() {
  try {
    await chrome.alarms.clear(AUTOPATROL_ALARM);
  } catch {
    /* no-op */
  }
}

/** 公開ランキング HTML を特権 fetch して lv を抽出（無認証・本文は SW のみ読める）。 */
async function discoverOnairLvIds() {
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, AUTOPATROL_DISCOVER_TIMEOUT_MS);
  try {
    const res = await fetch(AUTOPATROL_DISCOVERY_URL, {
      method: 'GET',
      credentials: 'omit', // 匿名ランキング（偏りのない公開順位）。cookie を送らない
      cache: 'no-store',
      signal: ac.signal
    });
    if (!res || !res.ok) return [];
    const text = await res.text();
    const matches = text.match(AUTOPATROL_LV_RE) || [];
    /** @type {string[]} */
    const out = [];
    const seen = new Set();
    for (const m of matches) {
      const lv = String(m).toLowerCase();
      if (seen.has(lv)) continue;
      seen.add(lv);
      out.push(lv);
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** @param {string[]} arr Fisher–Yates シャッフル（巡回の偏りを減らす）。 */
function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

/** @param {number} tabId @returns {Promise<chrome.tabs.Tab|null>} */
async function getTabSafe(tabId) {
  try {
    return await chrome.tabs.get(tabId);
  } catch {
    return null;
  }
}

/** 巡回タブだけを安全に閉じる（マーカー URL を確認してユーザータブを誤爆しない）。 */
async function closeAutopatrolTab(tabId, expectLiveId) {
  if (typeof tabId !== 'number') return;
  const tab = await getTabSafe(tabId);
  if (!tab) return;
  const url = String(tab.url || tab.pendingUrl || '');
  const looksPatrol =
    url.includes('nls_autopatrol') ||
    (expectLiveId && url.includes(String(expectLiveId)));
  if (!looksPatrol) return; // 念のため: マーカーが無いタブは閉じない
  try {
    await chrome.tabs.remove(tabId);
  } catch {
    /* already closed */
  }
}

/*
 * v0.1.921: 「拡張リロード/ブラウザ再起動のたびに知らない配信タブが復活する」真因への対応。
 * 真因(ユーザー実機で確定)=過去に autopatrol が #nls_autopatrol=1 付きで開いた裏タブを、
 *   ニコ生の SPA が URL ハッシュ(#nls_autopatrol=1)を消して素の watch URL に正規化する。
 *   その結果 closeAutopatrolTab の「マーカーが無いタブは閉じない」誤爆防止(L1238)に引っかかって
 *   閉じられず孤児化し、Chrome のセッション復元が起動のたびに素URLで復活させ続けていた。
 *   ユーザーが手で閉じて Chrome 完全再起動しても復活=セッション復元が焼き付いている状態。
 * autopatrol を止めるだけでは既に居座る孤児タブは消えないので、起動時に1回だけ安全に掃除する。
 *
 * ★誤爆防止の絶対条件(ユーザーが自分で見ている配信は1つも閉じない)=以下を全て満たす裏タブだけ閉じる:
 *   (1) live.nicovideo.jp/watch/<lv> の watch タブで
 *   (2) その lv が autopatrol の visited 履歴に在る(=過去に拡張が自動で開いた・手動視聴は履歴に無い)で
 *   (3) active:false(=今ユーザーが前面で見ていない裏タブ)
 *   (4) #nls_autopatrol=1 マーカーが残っているタブも当然対象(マーカー有無どちらの孤児も拾う)。
 * 手で開いた配信は visited に無いので閉じない。見ている配信は active:true なので閉じない。
 */
async function sweepOrphanAutopatrolTabsOnce() {
  if (!AUTOPATROL_KILL_SWITCH) return; // 巡回が正規に動く版では掃除しない(通常の保持/回転に任せる)
  let visitedSet;
  try {
    const st = await loadAutopatrolState();
    visitedSet = new Set(
      (Array.isArray(st.visited) ? st.visited : []).map((x) =>
        String(x || '').trim().toLowerCase()
      )
    );
  } catch {
    return;
  }
  if (visitedSet.size === 0) return; // 過去に自動で開いた履歴が無ければ掃除対象も無い
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: 'https://*.nicovideo.jp/watch/*' });
  } catch {
    return;
  }
  for (const tab of tabs || []) {
    try {
      if (!tab || typeof tab.id !== 'number') continue;
      if (tab.active) continue; // 前面で見ているタブは絶対に閉じない
      const url = String(tab.url || tab.pendingUrl || '');
      const hasMarker = url.includes('nls_autopatrol');
      const lvMatch = url.match(/\/watch\/(lv\d{1,15})/);
      const lv = lvMatch ? lvMatch[1].toLowerCase() : '';
      // マーカー有り=明確な巡回タブ / マーカー無しでも visited 履歴に在る裏タブ=孤児
      const isOrphan = hasMarker || (lv && visitedSet.has(lv));
      if (!isOrphan) continue;
      await chrome.tabs.remove(tab.id);
    } catch {
      /* already closed / 1 件の失敗は他を止めない */
    }
  }
}

/** 巡回タブを背景で開く（active:false）。 */
async function openAutopatrolTab(lv) {
  const url = AUTOPATROL_WATCH_BASE + encodeURIComponent(lv) + AUTOPATROL_TAB_MARK;
  const tab = await chrome.tabs.create({ url, active: false });
  return tab && tab.id != null ? tab.id : null;
}

/**
 * 自動巡回の 1 tick（alarm / storage 変更 / 起動から呼ばれる）。
 * 1 tick = 「今開いている巡回タブの面倒を見る」or「次の配信を 1 つ開く」のどちらか。
 */
async function runAutopatrolTick() {
  if (_autopatrolTickInFlight) return;
  _autopatrolTickInFlight = true;
  try {
    const enabled = await getAutopatrolEnabled();
    const st = await loadAutopatrolState();

    if (!enabled) {
      if (st.currentTabId != null) {
        await closeAutopatrolTab(st.currentTabId, st.currentLiveId);
      }
      st.currentTabId = null;
      st.currentLiveId = null;
      st.openedAt = 0;
      await saveAutopatrolState(st);
      await clearAutopatrolAlarm();
      return;
    }

    // alarm が消えていたら張り直す（起動直後・更新後の自己回復）。
    await ensureAutopatrolAlarm();

    // 1) 既に巡回タブがあるなら、保持時間/生存を見て「待つ or 閉じる」。
    if (st.currentTabId != null) {
      const tab = await getTabSafe(st.currentTabId);
      const age = Date.now() - (st.openedAt || 0);
      if (tab && age < AUTOPATROL_HOLD_MS) {
        await saveAutopatrolState(st); // updatedAt 更新（生存ハートビート）
        return;
      }
      if (tab) await closeAutopatrolTab(st.currentTabId, st.currentLiveId);
      st.currentTabId = null;
      st.currentLiveId = null;
      st.openedAt = 0;
    }

    // 2) queue が少なければ発見で補充（公開ページを叩きすぎないよう間隔ガード）。
    const now = Date.now();
    if (
      st.queue.length < AUTOPATROL_QUEUE_MIN &&
      now - (st.lastDiscoverAt || 0) >= AUTOPATROL_DISCOVER_MIN_INTERVAL_MS
    ) {
      st.lastDiscoverAt = now;
      const ids = await discoverOnairLvIds();
      if (ids.length) {
        const visitedSet = new Set(st.visited);
        const inQueue = new Set(st.queue);
        const fresh = ids.filter((id) => !visitedSet.has(id) && !inQueue.has(id));
        shuffleInPlace(fresh);
        st.queue = st.queue.concat(fresh).slice(0, AUTOPATROL_QUEUE_MAX);
        st.lastError = st.queue.length ? '' : 'queue_empty_after_discover';
      } else {
        st.lastError = 'discover_empty';
      }
    }

    // 3) 次の配信を 1 つ開く。
    const next = st.queue.shift();
    if (!next) {
      await saveAutopatrolState(st);
      return; // 次の tick で再発見
    }
    try {
      const tabId = await openAutopatrolTab(next);
      if (tabId != null) {
        st.currentTabId = tabId;
        st.currentLiveId = next;
        st.openedAt = Date.now();
        st.visited.push(next);
        if (st.visited.length > AUTOPATROL_VISITED_MAX) {
          st.visited = st.visited.slice(-AUTOPATROL_VISITED_MAX);
        }
        st.visitedCount = (st.visitedCount || 0) + 1;
        st.lastError = '';
      } else {
        st.lastError = 'open_no_tabid';
      }
    } catch {
      st.lastError = 'open_failed';
    }
    await saveAutopatrolState(st);
  } catch {
    /* best-effort: 次の tick で立て直す */
  } finally {
    _autopatrolTickInFlight = false;
  }
}

/** 起動/更新時: トグルが ON なら巡回を再開（alarm 張り直し＋遺児タブの後始末）。 */
async function resumeAutopatrolIfEnabled() {
  try {
    if (!(await getAutopatrolEnabled())) return;
    // 前セッションの巡回タブ参照は無効（タブは消えている）。状態を綺麗にしてから再開。
    const st = await loadAutopatrolState();
    if (st.currentTabId != null) {
      await closeAutopatrolTab(st.currentTabId, st.currentLiveId);
    }
    st.currentTabId = null;
    st.currentLiveId = null;
    st.openedAt = 0;
    await saveAutopatrolState(st);
    await ensureAutopatrolAlarm();
    void runAutopatrolTick();
  } catch {
    /* no-op */
  }
}

/* ================================================================== */
/* v0.1.795: 背面(全タブ裏)でも過去ログ backfill を取り切る SW alarm kick        */
/*                                                                      */
/* 真因(council/backfill-background-tabs-SYNTHESIS.md): backfill は content の    */
/*   setInterval tick と crawl 内 setTimeout だけで駆動され、Chrome が背面タブの */
/*   タイマーを間引く(1/分)ため全タブ裏だと seed すら取れず seg:0 のまま止まる。  */
/*   chrome.alarms は間引き/凍結に強い。ここで content が書いたハートビート       */
/*   (nls_backfill_hb_<lid>)を読み、前面タブが居ない配信だけ既存 SW crawl エンジン */
/*   で掘る。SW crawl は tabId 無し→staging に退避→content が畳み込む。           */
/*   退行ゼロ: 前面タブが居る配信は kick しない(v0.1.758 前面優先は不変)。        */
/*                                                                      */
/* 判定の純ロジックは src/lib/backfillHeartbeat.js(契約 test 付き)。background は  */
/* ESM import 不可なのでキー式/しきい値/判定をミラー(lib 側 test が drift 検知)。 */
/* ================================================================== */

const BACKFILL_BG_KICK_ALARM = 'nls_backfill_bg_kick';
/** alarm 周期(分)。Chrome 最小 0.5 分=30秒。背面 backfill は遅くて良いので 1 分で十分。 */
const BACKFILL_BG_KICK_MINUTES = 1;
// src/lib/backfillHeartbeat.js のミラー(lib 側 test が文字列/しきい値の drift を検知)。
const BACKFILL_HEARTBEAT_KEY_PREFIX = 'nls_backfill_hb_';
const KEY_BACKFILL_HEARTBEAT_INDEX = 'nls_backfill_hb_lids_v1';
const KEY_BACKFILL_BG_KICK_ENABLED = 'nls_backfill_bg_kick_enabled_v1';
const BACKFILL_HEARTBEAT_STALE_MS = 6 * 60 * 1000;
const BACKFILL_HEARTBEAT_MIN_GAP = 30;
const BACKFILL_BG_LV_RE = /^lv\d{1,15}$/;

async function ensureBackfillBgKickAlarm() {
  try {
    // 既定 OFF。明示 ON のときだけ alarm を張る。OFF なら既存 alarm も消し、毎分 SW を起こさない。
    const bag = await chrome.storage.local.get(KEY_BACKFILL_BG_KICK_ENABLED);
    if (bag?.[KEY_BACKFILL_BG_KICK_ENABLED] !== true) {
      try { await chrome.alarms.clear(BACKFILL_BG_KICK_ALARM); } catch { /* no-op */ }
      return;
    }
    const existing = await chrome.alarms.get(BACKFILL_BG_KICK_ALARM);
    if (existing) return;
    chrome.alarms.create(BACKFILL_BG_KICK_ALARM, {
      delayInMinutes: BACKFILL_BG_KICK_MINUTES,
      periodInMinutes: BACKFILL_BG_KICK_MINUTES
    });
  } catch {
    /* no-op */
  }
}

/* ================================================================== */
/* v0.1.798: ローカル診断ダンプ — Claude Code(司令塔)が状態を貼らずに読む仕組み              */
/*                                                                      */
/* ユーザー要望「watch tab を読まなくても、ローカルで Claude Code が確認できる仕組み」。     */
/*   status.html は chrome-extension:// で外部ツールから開けず、重いと開けない。スマホ送信も */
/*   遠回り。そこで SW が alarm(1分)で診断 JSON(nls_ai_share_fast_diag_v1)を                  */
/*   ダウンロードフォルダの固定パス nicolivelog-mcp/status-latest.json に上書き保存する。     */
/*   Claude Code はそのファイルを Read するだけで実機状態を確認できる(ブラウザ/貼り付け不要)。 */
/*                                                                      */
/* 軽量化: 読むのは fastDiag の1キーだけ(小)。書き込みは chrome.storage でなくディスク        */
/*   (downloads)なので記録の共有 storage を圧迫しない。毎回 downloads.erase で履歴(シェルフ) */
/*   を消し、通知/履歴を溜めない。conflictAction:'overwrite' で同一パスを保つ。               */
/* ================================================================== */

const MCP_DIAG_DUMP_ALARM = 'nls_mcp_diag_dump';
/** ダンプ周期(分)。1分で十分(司令塔が随時 Read する)。 */
const MCP_DIAG_DUMP_MINUTES = 1;
/** ダウンロードフォルダ内の固定相対パス(Claude Code が Read する先)。 */
const MCP_DIAG_DUMP_PATH = 'nicolivelog-mcp/status-latest.json';
const KEY_AI_SHARE_FAST_DIAG_BG = 'nls_ai_share_fast_diag_v1';
/**
 * v0.1.805: 既定 OFF(opt-in)へ格下げ。理由=実機で Chrome の「各ファイルの保存場所を毎回確認する」
 *   設定や上書き挙動により、1分ごとの自動ダンプが保存ダイアログを連発してユーザーの操作を妨げた。
 *   裏方の状態確認機能が作業を邪魔するのは本末転倒なので既定では一切ダウンロードしない。
 *   このキーを明示 true にしたときだけ alarm を張り、ダンプする(司令塔が必要なときだけ有効化)。
 */
const KEY_MCP_DIAG_DUMP_ENABLED = 'nls_mcp_diag_dump_enabled_v1';

/** v0.1.805: ダンプが明示 ON のときだけ true。OFF(既定)なら alarm を張らない・ダンプもしない。 */
async function isMcpDiagDumpEnabled() {
  try {
    const flagBag = await chrome.storage.local.get(KEY_MCP_DIAG_DUMP_ENABLED);
    return flagBag[KEY_MCP_DIAG_DUMP_ENABLED] === true;
  } catch {
    return false;
  }
}

async function ensureMcpDiagDumpAlarm() {
  try {
    // v0.1.805: 既定 OFF。明示 ON のときだけ alarm を張る。OFF なら既存 alarm も掃除して連発を止める。
    if (!(await isMcpDiagDumpEnabled())) {
      try { await chrome.alarms.clear(MCP_DIAG_DUMP_ALARM); } catch { /* no-op */ }
      return;
    }
    const existing = await chrome.alarms.get(MCP_DIAG_DUMP_ALARM);
    if (existing) return;
    chrome.alarms.create(MCP_DIAG_DUMP_ALARM, {
      delayInMinutes: MCP_DIAG_DUMP_MINUTES,
      periodInMinutes: MCP_DIAG_DUMP_MINUTES
    });
  } catch {
    /* no-op */
  }
}

/**
 * v0.1.802: UTF-8 文字列を base64 に変換する(SW で data: URL を作るため)。
 *   btoa は Latin-1 しか扱えず日本語で例外になるので、TextEncoder でバイト列にしてから base64 化する。
 * @param {string} str
 * @returns {string}
 */
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const CHUNK = 0x8000; // String.fromCharCode のスタック超過を避ける
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** 診断 JSON をローカル固定パスへ1回書き出す(履歴は消してシェルフを汚さない)。 */
async function runMcpDiagDumpTick() {
  try {
    // v0.1.805: 既定 OFF(opt-in)。明示 true のときだけ書く(保存ダイアログ連発を止める)。
    if (!(await isMcpDiagDumpEnabled())) return;
    if (!chrome.downloads || typeof chrome.downloads.download !== 'function') return;

    // 診断は fastDiag の1キーだけ読む(軽い)。タブ一覧も少量で足す(どの配信が記録中か司令塔が分かるように)。
    let fastDiag = null;
    try {
      const bag = await chrome.storage.local.get(KEY_AI_SHARE_FAST_DIAG_BG);
      fastDiag = bag[KEY_AI_SHARE_FAST_DIAG_BG] || null;
    } catch {
      fastDiag = null;
    }
    let watchTabs = [];
    try {
      const tabs = await chrome.tabs.query({ url: 'https://*.nicovideo.jp/watch/*' });
      watchTabs = (tabs || []).map((t) => ({
        lid: (String(t?.url || '').match(/watch\/(lv\d{1,15})/) || [])[1] || '',
        active: !!t?.active,
        discarded: !!t?.discarded,
        // status:'complete'|'loading' で「ローディングが終わらない」タブを司令塔が見分けられる。
        status: String(t?.status || '')
      }));
    } catch {
      watchTabs = [];
    }

    let otherServiceTabs = [];
    let otherServiceDiags = {};
    const mcpSvc = globalThis.__nlsMcpDiagServices;
    if (mcpSvc) {
      try {
        const diagBag = await chrome.storage.local.get(mcpSvc.OTHER_SERVICE_DIAG_KEYS);
        otherServiceDiags = mcpSvc.pickOtherServiceDiags(diagBag);
      } catch {
        otherServiceDiags = {};
      }
      try {
        const svcTabs = await chrome.tabs.query({ url: mcpSvc.OTHER_SERVICE_WATCH_TAB_PATTERNS });
        otherServiceTabs = mcpSvc.summarizeOtherServiceTabs(svcTabs);
      } catch {
        otherServiceTabs = [];
      }
    }

    const payload = {
      writtenBy: 'sw',
      writtenAtIso: new Date().toISOString(),
      manifestVersion: (() => {
        try { return chrome.runtime.getManifest()?.version || ''; } catch { return ''; }
      })(),
      watchTabs,
      otherServiceTabs,
      fastDiag,
      otherServiceDiags
    };
    const json = JSON.stringify(payload, null, 2);
    // v0.1.802 修正: Service Worker には blob URL を作る API が無く(throw)、v0.1.798 の blob 方式は
    //   ファイルを書けていなかった(eventDomLvCount は減ったのに status-latest.json が生成されなかった
    //   真因)。SW でも使える data: URL(UTF-8→base64)に切替える。
    const url = 'data:application/json;charset=utf-8;base64,' + utf8ToBase64(json);
    let downloadId = null;
    try {
      downloadId = await chrome.downloads.download({
        url,
        filename: MCP_DIAG_DUMP_PATH,
        saveAs: false,
        conflictAction: 'overwrite'
      });
    } catch {
      downloadId = null;
    }
    // シェルフ/履歴を汚さないよう、完了後にダウンロード記録だけ消す(ファイル本体は残る)。
    if (downloadId != null && chrome.downloads.erase) {
      try { await chrome.downloads.erase({ id: downloadId }); } catch { /* no-op */ }
    }
  } catch {
    /* best-effort: 次の alarm で立て直す */
  }
}

/**
 * src/lib/backfillHeartbeat.js の shouldSwKickBackfillForLive を SW 用にミラーした純判定。
 * 戻り値: kick=true なら背面 crawl を起動して良い。lib 側 test が分岐の正本。
 */
function shouldSwKickBackfillForLiveLocal({
  heartbeat,
  now,
  swAlreadyCrawling,
  hasForegroundTab,
  enabled
}) {
  if (enabled === false) return { kick: false, reason: 'disabled' };
  const hb = heartbeat && typeof heartbeat === 'object' ? heartbeat : null;
  if (!hb || hb.v !== 1) return { kick: false, reason: 'no_hb' };
  const lid = String(hb.lid || '').trim().toLowerCase();
  if (!BACKFILL_BG_LV_RE.test(lid)) return { kick: false, reason: 'bad_lid' };
  const viewBase = String(hb.viewBase || '').trim();
  if (!/^https?:\/\//i.test(viewBase)) return { kick: false, reason: 'no_view_base' };
  const nowMs = Number(now);
  const ts = Number(hb.ts) || 0;
  if (Number.isFinite(nowMs) && ts > 0 && nowMs - ts > BACKFILL_HEARTBEAT_STALE_MS) {
    return { kick: false, reason: 'stale_hb' };
  }
  if (hasForegroundTab === true) return { kick: false, reason: 'foreground_present' };
  if (swAlreadyCrawling === true) return { kick: false, reason: 'already_crawling' };
  const official = hb.officialCount;
  if (official != null && Number.isFinite(Number(official))) {
    const recorded = Math.max(0, Number(hb.recordedCount) || 0);
    const gap = Math.max(0, Number(official) - recorded);
    if (gap < BACKFILL_HEARTBEAT_MIN_GAP) return { kick: false, reason: 'no_gap' };
  }
  return { kick: true, reason: 'ok' };
}

// src/lib/storageKeys.js の KEY_CH_PROGRAM_ALIAS と broadcastUrl.js の CH_PROGRAM_ALIAS_FRESH_MS のミラー
//   (src/lib/chStorageLiveId.wiring.test.js が文字列のずれを検知)。
const KEY_CH_PROGRAM_ALIAS_BG = 'nls_ch_program_alias_v1';
const CH_PROGRAM_ALIAS_FRESH_MS_BG = 12 * 60 * 60 * 1000;

/**
 * 今「前面(focused window の active)」になっている watch タブの lid 集合を返す。
 * 2026-12-14(PR B2): チャンネル放送(watch/ch…)のタブは、content が番組(lv…)のキーに記録する(遡り取得の hb も lv…)。
 *   ch… だけを足すと前面の番組を「前面なし」とみなして背面 crawl を二重に起こすので、対応表(content が書く)で
 *   今の番組の lv… も足す。対応が無い・古い(12 時間)ときは ch… だけ(=今までどおり)。
 */
async function foregroundWatchLiveIds() {
  const out = new Set();
  try {
    const tabs = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
      url: 'https://*.nicovideo.jp/*'
    });
    let aliasBag = null;
    for (const tab of tabs) {
      const m = String(tab?.url || '').toLowerCase().match(/watch\/(lv\d{1,15}|ch\d{1,15})/);
      if (!m) continue;
      out.add(m[1]);
      if (!m[1].startsWith('ch')) continue;
      if (aliasBag == null) aliasBag = (await chrome.storage.local.get(KEY_CH_PROGRAM_ALIAS_BG))[KEY_CH_PROGRAM_ALIAS_BG] || {};
      const e = aliasBag && typeof aliasBag === 'object' ? aliasBag[m[1]] : null;
      const lv = String(e?.lv || '').trim().toLowerCase();
      const at = Number(e?.at);
      if (BACKFILL_BG_LV_RE.test(lv) && Number.isFinite(at) && Math.abs(Date.now() - at) <= CH_PROGRAM_ALIAS_FRESH_MS_BG) out.add(lv);
    }
  } catch {
    /* no-op: 判定不能は「前面なし」に倒す=背面 kick を許す(取りこぼし優先) */
  }
  return out;
}

/** alarm 駆動の背面 backfill kick(1 tick)。全 hb を見て、掘るべき配信だけ SW crawl を起こす。 */
async function runBackfillBgKickTick() {
  try {
    if (!globalThis.__nlsSwBackfill || typeof globalThis.__nlsSwBackfill.startSwCrawl !== 'function') {
      return; // SW crawl エンジン未ロード=従来動作(content 経路のみ)
    }
    // v0.1.796: 既定 OFF(明示 true のみ ON)。実機で v0.1.795 反映後に記録が止まった報告→SW 背面 crawl が
    //   共有 storage/SW を圧迫し記録 IDB append を巻き込んだ疑い。記録(コア機能)保護のため opt-in に格下げ。
    let enabled = false;
    try {
      const bag = await chrome.storage.local.get(KEY_BACKFILL_BG_KICK_ENABLED);
      enabled = bag[KEY_BACKFILL_BG_KICK_ENABLED] === true; // 既定 OFF
    } catch {
      enabled = false;
    }
    if (!enabled) return;

    // get(null)(全件・大きいと stall 誘発)を避け、content が維持する索引(小配列)→該当 hb だけ get する。
    const idxBag = await chrome.storage.local.get(KEY_BACKFILL_HEARTBEAT_INDEX);
    const lids = Array.isArray(idxBag[KEY_BACKFILL_HEARTBEAT_INDEX])
      ? idxBag[KEY_BACKFILL_HEARTBEAT_INDEX]
          .map((x) => String(x || '').trim().toLowerCase())
          .filter((x) => BACKFILL_BG_LV_RE.test(x))
      : [];
    if (!lids.length) return;
    const hbKeys = lids.map((lid) => `${BACKFILL_HEARTBEAT_KEY_PREFIX}${lid}`);
    const all = await chrome.storage.local.get(hbKeys);

    const fgLids = await foregroundWatchLiveIds();
    const runningLids = new Set(
      (typeof globalThis.__nlsSwBackfill.runningLids === 'function'
        ? globalThis.__nlsSwBackfill.runningLids()
        : []
      ).map((x) => String(x || '').trim().toLowerCase())
    );
    const now = Date.now();

    for (const key of hbKeys) {
      const hb = all[key];
      const lid = hb && typeof hb === 'object' ? String(hb.lid || '').trim().toLowerCase() : '';
      const decision = shouldSwKickBackfillForLiveLocal({
        heartbeat: hb,
        now,
        swAlreadyCrawling: lid ? runningLids.has(lid) : false,
        hasForegroundTab: lid ? fgLids.has(lid) : false,
        enabled
      });
      if (!decision.kick) continue;
      try {
        // tabId 無し=staging 経路。startSwCrawl は内部スロット(slots=2)で並列を有界化する。
        globalThis.__nlsSwBackfill.startSwCrawl({
          lid,
          viewBase: String(hb.viewBase || '').trim(),
          programBeginAtMs:
            hb.programBeginAtMs != null && Number.isFinite(Number(hb.programBeginAtMs))
              ? Number(hb.programBeginAtMs)
              : null,
          // vpos の基準(vposBaseTime)。無ければ SW 側で programBeginAtMs に落ちる(lib/vposBase.js)。
          vposBaseAtMs:
            hb.vposBaseAtMs != null && Number.isFinite(Number(hb.vposBaseAtMs))
              ? Number(hb.vposBaseAtMs)
              : null,
          deterministic: hb.deterministic === true,
          tabId: undefined,
          mirrorLegacyProgress: false,
          officialCount:
            hb.officialCount != null && Number.isFinite(Number(hb.officialCount))
              ? Number(hb.officialCount)
              : null
        });
        runningLids.add(lid); // 同 tick 内の二重起動防止
      } catch {
        /* 1 配信の起動失敗は他を止めない */
      }
    }
  } catch {
    /* best-effort: 次の alarm で立て直す */
  }
}

// 背面 backfill の ON/OFF(KEY_BACKFILL_BG_KICK_ENABLED)に合わせて alarm を張る・消す。
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[KEY_BACKFILL_BG_KICK_ENABLED]) return;
  void ensureBackfillBgKickAlarm();
});

// popup のトグル（KEY_AUTOPATROL_ENABLED の書き込み）に反応して即 ON/OFF。
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[KEY_AUTOPATROL_ENABLED]) return;
  const enabled = changes[KEY_AUTOPATROL_ENABLED].newValue === true;
  if (enabled) {
    void ensureAutopatrolAlarm();
    void runAutopatrolTick(); // すぐ 1 件目を開く
  } else {
    void runAutopatrolTick(); // OFF 後始末（巡回タブを閉じ alarm 解除）
  }
});

/* ------------------------------------------------------------------ */
/* koken 公式ギフト貢献度ランキング 無認証 API の CORS バイパス fetch proxy   */
/* content は live.nicovideo.jp origin のため API を直 fetch しても CORS で  */
/* 本文を読めない。SW の host_permissions 特権 fetch のみ本文を読める        */
/* （MV3 拡張発リクエストは Web の CORS 制約外）。content は liveId だけ送り、 */
/* URL は SW がここで固定リテラル(host/path/contributionType=gift)から自作  */
/* するので、メッセージ由来文字列で任意 URL を作らせない（SSRF 面遮断）。     */
/* 契約・正規化は src/lib/kokenContributionRankingApi.js（lib 側に契約 test）。*/
/* メモリ reference_koken_contribution_ranking_api 参照。                    */
/* ------------------------------------------------------------------ */

// src/lib/kokenContributionRankingApi.js の KOKEN_CONTRIB_FETCH_MESSAGE_TYPE と
// 文字列同期（background は ESM import 不可の手書き成果物。lib 側に契約 test）。
const KOKEN_CONTRIB_FETCH_MESSAGE_TYPE = 'NLS_KOKEN_CONTRIB_FETCH';
const KOKEN_LIVE_ID_RE = /^lv\d{1,15}$/;
const KOKEN_CONTRIB_FETCH_TIMEOUT_MS = 8000;

async function fetchKokenContribRankingJson(liveId) {
  const lid = String(liveId == null ? '' : liveId)
    .trim()
    .toLowerCase();
  if (!KOKEN_LIVE_ID_RE.test(lid)) return { ok: false };
  const url =
    'https://api.koken.nicovideo.jp/v1/userperspective/contents/gift/live/' +
    encodeURIComponent(lid) +
    '/ranking?rank=20';
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, KOKEN_CONTRIB_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 無認証 API。cookie を不要に送らない
      cache: 'no-store', // サーバが no-store。毎回フレッシュ
      redirect: 'error', // 想定外リダイレクトは失敗扱い（abuse 面の保守）
      // x-frontend-id/x-frontend-version ヘッダは削除済み。
      // カスタムヘッダがあると CORS preflight (OPTIONS) が必須になり、
      // niconico API が OPTIONS を返さないため preflight 失敗→CORSエラー。
      // 実機確認済み「ヘッダ全省略でも 200 を返す」ため削除で解決。
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // 自拡張の content からのみ受理。type 不一致は他 listener / popup を妨げ
  // ないよう undefined を返して素通り（async 応答 channel も予約しない）。
  if (!msg || msg.type !== KOKEN_CONTRIB_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  // 必ず一度だけ応答（応答漏れは content 側 port を開きっぱなしにする）。
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchKokenContribRankingJson(msg.liveId)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* 「次の上位配信へ」: ランキング巡回を手動で1歩進める。                */
/*   status の手動ボタンから呼ばれる。autopatrol の queue/visited を    */
/*   流用し、未訪問の lv を1つ選んで現在の watch タブを置き換える       */
/*   （タブを増やさない）。watch タブが無ければ新規タブで開く。         */
/* ------------------------------------------------------------------ */
const NEXT_LIVE_REQUEST_MESSAGE_TYPE = 'NLS_NEXT_LIVE_REQUEST';

/** queue/visited から未訪問の次 lv を1つ選ぶ（excludeLv は今いる配信）。 */
function pickNextPatrolLvInState(st, candidates, excludeLv) {
  const visitedSet = new Set(st.visited);
  if (excludeLv) visitedSet.add(String(excludeLv).toLowerCase());
  const remaining = [];
  let chosen = null;
  for (const lv of st.queue) {
    if (chosen == null && !visitedSet.has(lv)) {
      chosen = lv;
      continue;
    }
    remaining.push(lv);
  }
  if (chosen == null) {
    const inQueue = new Set(remaining);
    for (const lv of candidates || []) {
      if (visitedSet.has(lv) || inQueue.has(lv)) continue;
      if (chosen == null) {
        chosen = lv;
      } else {
        remaining.push(lv);
        inQueue.add(lv);
      }
    }
  }
  st.queue = remaining.slice(0, AUTOPATROL_QUEUE_MAX);
  if (chosen) {
    st.visited = st.visited.concat([chosen]).slice(-AUTOPATROL_VISITED_MAX);
  }
  return chosen;
}

async function handleNextLiveRequest() {
  const st = await loadAutopatrolState();
  // queue が薄ければ公開ランキングから補充（叩きすぎガード付き）。
  let candidates = [];
  const now = Date.now();
  if (
    st.queue.length < AUTOPATROL_QUEUE_MIN &&
    now - (st.lastDiscoverAt || 0) >= AUTOPATROL_DISCOVER_MIN_INTERVAL_MS
  ) {
    st.lastDiscoverAt = now;
    candidates = await discoverOnairLvIds();
  }
  // 今いる watch タブ（あれば）を取得。
  let watchTab = null;
  try {
    const tabs = await chrome.tabs.query({
      url: ['https://live.nicovideo.jp/watch/*', 'https://sp.live.nicovideo.jp/watch/*']
    });
    watchTab = Array.isArray(tabs) && tabs.length ? tabs[0] : null;
  } catch {
    /* tabs 取得失敗時は新規タブにフォールバック */
  }
  const curMatch = String(watchTab?.url || '').match(/\/watch\/(lv\d{5,12})/);
  const excludeLv = curMatch ? curMatch[1].toLowerCase() : null;

  const lv = pickNextPatrolLvInState(st, candidates, excludeLv);
  st.updatedAt = now;
  await saveAutopatrolState(st);

  if (!lv) {
    return { ok: false, reason: 'no_more_lives' };
  }
  const url = AUTOPATROL_WATCH_BASE + lv;
  try {
    if (watchTab && watchTab.id != null) {
      await chrome.tabs.update(watchTab.id, { url, active: true });
    } else {
      await chrome.tabs.create({ url, active: true });
    }
    return { ok: true, lv };
  } catch (err) {
    return { ok: false, reason: 'navigate_failed', error: String(err && err.message) };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== NEXT_LIVE_REQUEST_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port closed */
    }
  };
  handleNextLiveRequest()
    .then(reply)
    .catch((err) => reply({ ok: false, reason: 'internal', error: String(err && err.message) }));
  return true; // 非同期 sendResponse
});

/* ------------------------------------------------------------------ */
/* v0.1.716: 会場モード(content script)から「コメビュを開く」要求を受けて、SW が  */
/*   comeview.html を別ウィンドウ popup で開く。content script は chrome.windows を  */
/*   直接呼べない(会議 Codex 指摘)ので SW 経由。status.html の btnComeview と同型。 */
/*   ?lv= を付けて配信を固定(comeview 側は無指定なら nls_last_watch_url で自己解決)。*/
/* ------------------------------------------------------------------ */
// 2026-12-17 りんく: コメビュの別窓は元の窓の右上に寄せ、会場の下の操作の段を空けて出す(正本 src/lib/comeviewWindowPlacement.js と同じ決まり)
function comeviewWindowPlacement(parent, size) {
  const width = (size && size.width) || 400;
  const height = (size && size.height) || 640;
  const pw = Number(parent && parent.width);
  const ph = Number(parent && parent.height);
  if (!(pw > 0 && ph > 0)) return { width, height };
  const pl = Number(parent && parent.left) || 0;
  const pt = Number(parent && parent.top) || 0;
  const w = Math.min(width, pw);
  const h = Math.max(Math.min(height, 320), Math.min(height, ph - 190));
  return { width: Math.round(w), height: Math.round(h), left: Math.round(pl + pw - w), top: Math.round(Math.max(0, pt)) };
}
const OPEN_COMEVIEW_MESSAGE_TYPE = 'NLS_OPEN_COMEVIEW';
// ch…(チャンネル枠)も通す(src/lib/broadcastUrl.js の isBroadcastId と同じ規約)。ch… が渡されたら捨てずに ?lv= へ載せる(無指定だとコメビュは nls_last_watch_url で自己解決)。
const COMEVIEW_LV_RE = /^(lv|ch)\d{1,15}$/;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== OPEN_COMEVIEW_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  const reply = (v) => {
    try {
      sendResponse(v);
    } catch {
      /* port closed */
    }
  };
  // lv は content から渡る生値。固定リテラル path に正規化済み lv だけ載せる(injection 面遮断)。
  const lv = COMEVIEW_LV_RE.test(String(msg.liveId || '')) ? String(msg.liveId) : '';
  const base = chrome.runtime.getURL('comeview.html');
  const url = lv ? `${base}?lv=${lv}` : base;
  (async () => {
    try {
      let place = {};
      try {
        const pw = sender.tab && sender.tab.windowId != null ? await chrome.windows.get(sender.tab.windowId) : null;
        place = comeviewWindowPlacement(pw, { width: 400, height: 640 });
      } catch {
        /* 元の窓が取れなければ今までどおり Chrome の既定位置 */
      }
      await chrome.windows.create({ url, type: 'popup', ...place, width: place.width || 400, height: place.height || 640 });
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: String(err && err.message) });
    }
  })();
  return true; // 非同期 sendResponse
});

/* ------------------------------------------------------------------ */
/* v0.1.1259: サイドパネルを開く。NLS_OPEN_COMEVIEW と同型(既存の作法に揃える)。 */
/*                                                                      */
/* ★過去の撤退記録(本ファイル 3200 行付近)を繰り返さないための設計:      */
/*   「0.1.67 では sidePanel.open を試したが、環境・タブ種別で空／未表示に */
/*     見え『いつもの POP が出ない』報告があり popup 窓へ戻した」          */
/*   真因は sidepanel.html が静的HTMLで ?lv= を持てず、かつ公式仕様で      */
/*   サイドパネルが【既定で全タブ共有】のため前面タブの配信を掴むこと。    */
/*                                                                      */
/*   → 対処は3点:                                                       */
/*     1. setOptions({ tabId, path }) で【タブ固有】にし ?lv= を焼く      */
/*     2. watch タブでないなら開かない(空のパネルを出さない)             */
/*     3. ツールバーを Chrome に任せるのは横の欄を選んだ人だけ            */
/*        (letChromeOpenSidePanel)。埋め込み・別窓の人の押下は奪わない     */
/* ------------------------------------------------------------------ */
const OPEN_SIDE_PANEL_MESSAGE_TYPE = 'NLS_OPEN_SIDE_PANEL';
// ch…(チャンネル枠)も通す(src/lib/broadcastUrl.js の isBroadcastId と同じ規約)。lv だけだと ch のタブでパネルが配信を見失う。
const SIDE_PANEL_LV_RE = /^(lv|ch)\d{1,15}$/;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== OPEN_SIDE_PANEL_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try { sendResponse({ ok: false }); } catch { /* no-op */ }
    return false;
  }
  const reply = (v) => {
    try { sendResponse(v); } catch { /* port closed */ }
  };
  (async () => {
    try {
      if (!chrome.sidePanel || typeof chrome.sidePanel.open !== 'function') {
        reply({ ok: false, error: 'sidePanel-unavailable' });
        return;
      }
      const tabId = sender.tab && Number.isFinite(sender.tab.id) ? sender.tab.id : null;
      if (tabId == null) {
        reply({ ok: false, error: 'no-tab' });
        return;
      }
      // lv は呼び出し元から渡る生値。固定リテラル path に正規化済み lv だけ載せる。
      const lv = SIDE_PANEL_LV_RE.test(String(msg.liveId || '')) ? String(msg.liveId) : '';
      // v0.1.1696: タブ専用にしない(グローバルのパネル=タブを切り替えても隠れない)。どの配信を見せるかはパネル自身が決める
      //   (アクティブなタブの lv を優先・曖昧なら空=別配信を掴まない)。
      // open() はユーザー操作への応答でのみ許される(公式仕様)。
      // 呼び出し元はパネル内のボタン=ユーザー操作なので満たす。
      await chrome.sidePanel.open({ tabId });
      reply({ ok: true, liveId: lv });
    } catch (err) {
      // ★失敗しても popup 窓へ落とさない。従来動作を一切変えないため。
      reply({ ok: false, error: String(err && err.message) });
    }
  })();
  return true; // 非同期 sendResponse
});

const OPEN_VENUE_MESSAGE_TYPE = 'NLS_OPEN_VENUE';
// src/lib/venueWindowGeometry.js と同じ判定(background は import 不可の手書き)。直すときは両方。
const VENUE_WINDOW_GEOMETRY_KEY = 'nls_venue_window_geometry_v1';
const VENUE_WINDOW_SHAPE = { width: 1000, height: 720, minWidth: 320, minHeight: 240 };
const PICKUP_WINDOW_GEOMETRY_KEY = 'nls_pickup_window_geometry_v1';
const PICKUP_WINDOW_SHAPE = { width: 560, height: 220, minWidth: 240, minHeight: 100 };
function buildVenueWindowOptions(url, saved, at, shape = VENUE_WINDOW_SHAPE) {
  const o = saved && typeof saved === 'object' ? saved : {};
  const p = at && typeof at === 'object' ? at : {};
  const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
  const w = int(o.width);
  const h = int(o.height);
  const atX = int(p.x);
  const atY = int(p.y);
  const dropped = atX !== null && atY !== null;
  const left = dropped ? atX - 120 : int(o.left); // 離した点の下に持ち手(VENUE_WINDOW_GRAB)
  const top = dropped ? atY - 90 : int(o.top);
  const opts = {
    url,
    type: 'popup',
    width: w !== null && w >= shape.minWidth && w <= 8000 ? w : shape.width,
    height: h !== null && h >= shape.minHeight && h <= 8000 ? h : shape.height
  };
  if (left !== null && top !== null && Math.abs(left) < 8000 && Math.abs(top) < 8000) {
    opts.left = left;
    opts.top = top;
  }
  return opts;
}
function venueWindowPlacements(opts, at) {
  const p = at && typeof at === 'object' ? at : {};
  const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
  const x = int(p.x);
  const y = int(p.y);
  const free = { ...opts };
  delete free.left;
  delete free.top;
  if (opts.left === undefined) return [free];
  if (x === null || y === null) return [opts, free];
  const centered = (width, height) => ({ ...free, width, height, left: Math.round(x - width / 2), top: Math.round(y - height / 2) });
  return [opts, centered(opts.width, opts.height), centered(Math.min(opts.width, 480), Math.min(opts.height, 360)), free];
}

// PICK UP だけの別ウィンドウ(pickup.html)。全サービス共通。中身は、頼んだ会場のタブと直接つながって受け取る。
const OPEN_PICKUP_MESSAGE_TYPE = 'NLS_OPEN_PICKUP';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== OPEN_VENUE_MESSAGE_TYPE && msg.type !== OPEN_PICKUP_MESSAGE_TYPE)) return undefined;
  const pickup = msg.type === OPEN_PICKUP_MESSAGE_TYPE;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  const reply = (v) => {
    try {
      sendResponse(v);
    } catch {
      /* port closed */
    }
  };
  if (Number.isInteger(msg.windowId)) {
    // つかんだまま運んでいる窓(venueMoveDrag.js)。at=いまのポインタ・drop=離した
    const to = buildVenueWindowOptions('', null, msg.at);
    // 表示倍率の違うモニターをまたぐと大きさが変わるので、開いたときの大きさも毎回渡す
    const size = Number.isInteger(msg.width) && Number.isInteger(msg.height) ? { width: msg.width, height: msg.height } : {};
    chrome.windows
      .update(msg.windowId, msg.drop === true ? { ...size, focused: true } : { ...size, left: to.left, top: to.top })
      .then(() => reply({ ok: true }), (err) => reply({ ok: false, error: String(err && err.message) }));
    return true;
  }
  const lv = COMEVIEW_LV_RE.test(String(msg.liveId || '')) ? String(msg.liveId) : '';
  const base = chrome.runtime.getURL('venue.html');
  // ページ内の会場に入力欄が出ていないとき(タイムシフトなど)は、別ウィンドウにも出さない印を渡す(venue-entry.js が読む)。
  const noCompose = msg.noCompose === true ? '&nocompose=1' : '';
  const url = pickup
    ? `${chrome.runtime.getURL('pickup.html')}?tab=${Number(sender.tab?.id)}&frame=${Number(sender.frameId) || 0}`
    : lv ? `${base}?lv=${lv}${noCompose}` : base;
  const geometryKey = pickup ? PICKUP_WINDOW_GEOMETRY_KEY : VENUE_WINDOW_GEOMETRY_KEY;
  (async () => {
    try {
      // 映像セーフエリア＋ひな壇を確保するため、少し広めのウィンドウで開く。
      // 2026-12-19: 前に置いた場所と大きさで開く(別のモニターにも)。判定は src/lib/venueWindowGeometry.js の写し。
      let g = null;
      try {
        g = (await chrome.storage.local.get(geometryKey))[geometryKey];
      } catch {
        /* 読めなければ今までの大きさ */
      }
      const opts = buildVenueWindowOptions(url, g, msg.at, pickup ? PICKUP_WINDOW_SHAPE : VENUE_WINDOW_SHAPE); // 前に置いた形で開く・at=会場を窓の外で離した画面上の点(そこに開く)
      let win = null;
      let placeErr = null;
      // その位置が画面の外(外したモニター・画面の端)だと Chrome は開かないので、次の置き方を試す
      for (const place of venueWindowPlacements(opts, msg.at)) {
        try {
          // つかんだまま運んでいる間は、つかんでいる窓から操作を奪わない
          win = await chrome.windows.create({ ...place, focused: msg.carrying !== true });
          break;
        } catch (err) {
          placeErr = err;
        }
      }
      if (!win) throw placeErr;
      reply({ ok: true, windowId: win.id, width: win.width, height: win.height });
    } catch (err) {
      reply({ ok: false, error: String(err && err.message) });
    }
  })();
  return true; // 非同期 sendResponse
});

/* ------------------------------------------------------------------ */
/* nicoad（ニコニ広告）貢献度ランキング 無認証 API の CORS バイパス fetch proxy   */
/* koken と同型。広告ランキングは従来 HTML scrape で取得していたが DOM に uid が   */
/* 出ず、記名広告主のアカウントリンク/アバターが付かなかった。本 API は記名行に    */
/* userId/userPageUrl を返す（無認証・2026-05-23 実機確証）。content は liveId だけ */
/* 送り、URL は SW がここで固定リテラル(host/path/limit)から自作する（SSRF面遮断）。*/
/* 契約・正規化は src/lib/nicoadContributionRankingApi.js（lib 側に契約 test）。    */
/* ------------------------------------------------------------------ */

// src/lib/nicoadContributionRankingApi.js の NICOAD_CONTRIB_FETCH_MESSAGE_TYPE と
// NICOAD_CONTRIB_DEFAULT_LIMIT に文字列/数値同期（background は ESM import 不可の
// 手書き成果物。lib 側に契約 test）。
const NICOAD_CONTRIB_FETCH_MESSAGE_TYPE = 'NLS_NICOAD_CONTRIB_FETCH';
const NICOAD_LIVE_ID_RE = /^lv\d{1,15}$/;
const NICOAD_CONTRIB_FETCH_TIMEOUT_MS = 8000;
// v0.1.1667: 10→100(ユーザー決定 2026-10-18「正確な数を知りたい」)。公式 API は limit=100 でも実際の広告主の数だけ返す(実測: 23行・約5KB)。
//   帯の表示は NICOAD_RANKING_STRIP_ROWS(10)で絞り、社数・合計・タイルの📣ptは全行から出す。lib の値との一致は nicoadLimitContract.test.js が見る。
const NICOAD_CONTRIB_DEFAULT_LIMIT = 100;

async function fetchNicoadContribRankingJson(liveId) {
  const lid = String(liveId == null ? '' : liveId)
    .trim()
    .toLowerCase();
  if (!NICOAD_LIVE_ID_RE.test(lid)) return { ok: false };
  const url =
    'https://api.nicoad.nicovideo.jp/v1/contents/live/' +
    encodeURIComponent(lid) +
    '/ranking/contribution?limit=' +
    NICOAD_CONTRIB_DEFAULT_LIMIT;
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, NICOAD_CONTRIB_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 無認証 API。cookie を不要に送らない
      cache: 'no-store',
      redirect: 'error',
      // x-frontend-id/x-frontend-version ヘッダは削除済み（koken と同じ理由）。
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== NICOAD_CONTRIB_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchNicoadContribRankingJson(msg.liveId)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* 企画イベント「参加番組一覧」公式 API の CORS バイパス fetch proxy           */
/* 第2弾「同じイベントに参加している他の配信者」。koken/nicoad と同型。         */
/* この API は無認証で本文が取れる（2026-05-25 実機 event472 で確証）が、       */
/* ブラウザ content/MAIN world からの fetch は CORS で全滅＝本文を読めるのは     */
/* host_permissions 特権を持つ SW のみ。content は planningEventId(数値)だけ     */
/* 送り、URL は SW が固定 host/path から自作する（SSRF面遮断）。               */
/* 契約・正規化は src/lib/eventParticipationProgramsApi.js（lib 側に契約 test）。*/
/* ------------------------------------------------------------------ */

// src/lib/eventParticipationProgramsApi.js の EVENT_PARTICIPATION_FETCH_MESSAGE_TYPE
// と文字列同期（background は ESM import 不可の手書き成果物。lib 側に契約 test）。
const EVENT_PARTICIPATION_FETCH_MESSAGE_TYPE = 'NLS_EVENT_PARTICIPATION_FETCH';
const EVENT_PARTICIPATION_ID_RE = /^[1-9]\d{0,17}$/;
const EVENT_PARTICIPATION_FETCH_TIMEOUT_MS = 8000;

async function fetchEventParticipationJson(planningEventId) {
  const id = String(planningEventId == null ? '' : planningEventId).trim();
  if (!EVENT_PARTICIPATION_ID_RE.test(id)) return { ok: false };
  const url =
    'https://api.live2.nicovideo.jp/api/v1/planning-event/participation-programs?planningEventId=' +
    encodeURIComponent(id);
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, EVENT_PARTICIPATION_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 無認証で本文が取れる API。cookie を不要に送らない
      cache: 'no-store',
      redirect: 'error',
      // x-frontend-id/x-frontend-version ヘッダは削除済み（koken/nicoad と同じ理由）。
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== EVENT_PARTICIPATION_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchEventParticipationJson(msg.planningEventId)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* koken ギフト履歴（個別イベント）無認証 API の CORS バイパス fetch proxy        */
/* 「ギフト履歴もすぐとりたい」（2026-06-01）: 従来は koken iframe のサイドバー DOM */
/* を開いたときだけ scrape できた gift-history-list を、無認証 capi から即時取得    */
/* する。koken 貢献度ランキングと同 namespace の /histories（実機で無認証200を確証）。*/
/* content は liveId だけ送り、URL は SW が固定 host/path から自作する（SSRF面遮断）。*/
/* 契約・正規化は src/lib/kokenGiftHistoryApi.js（lib 側に契約 test）。            */
/* ------------------------------------------------------------------ */

// src/lib/kokenGiftHistoryApi.js の KOKEN_GIFT_HISTORY_FETCH_MESSAGE_TYPE と文字列同期。
const KOKEN_GIFT_HISTORY_FETCH_MESSAGE_TYPE = 'NLS_KOKEN_GIFT_HISTORY_FETCH';
const KOKEN_GIFT_HISTORY_LIVE_ID_RE = /^lv\d{1,15}$/;
const KOKEN_GIFT_HISTORY_FETCH_TIMEOUT_MS = 8000;
// v0.1.1669: /histories?limit=100 (the official max; 200+ -> HTTP 400). Default was 10 rows; limit=100 returns the whole history in one request
// (measured: 80 rows, sum == official totalPoint). Must equal KOKEN_GIFT_HISTORY_LIMIT in src/lib/kokenGiftHistoryApi.js (checked by a contract test).
const KOKEN_GIFT_HISTORY_LIMIT = 100;

async function fetchKokenGiftHistoryJson(liveId, nextCursor) {
  const lid = String(liveId == null ? '' : liveId)
    .trim()
    .toLowerCase();
  if (!KOKEN_GIFT_HISTORY_LIVE_ID_RE.test(lid)) return { ok: false };
  let url =
    'https://api.koken.nicovideo.jp/v1/userperspective/contents/gift/live/' +
    encodeURIComponent(lid) +
    '/histories?limit=' + KOKEN_GIFT_HISTORY_LIMIT;
  const cursor =
    nextCursor != null && Number.isFinite(Number(nextCursor)) && Number(nextCursor) > 0
      ? Math.floor(Number(nextCursor))
      : null;
  if (cursor != null) {
    url += '&nextCount=' + encodeURIComponent(String(cursor));
  }
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, KOKEN_GIFT_HISTORY_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 無認証で本文が取れる API。
      cache: 'no-store',
      redirect: 'error',
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== KOKEN_GIFT_HISTORY_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchKokenGiftHistoryJson(msg.liveId, msg.nextCursor)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* audition イベント💎ランキング 無認証 API の CORS バイパス fetch proxy（2段）   */
/* 「対象の場所をひらかないとでない」（2026-06-01）: richview iframe を mount せずに */
/* イベント💎ランキングを即時取得する。SW が liveId から (1) entry_items を引いて   */
/* audition.key を取り、(2) rankings を引く 2 段 fetch を行う。key は厳格 regex で   */
/* 検証してから rankings URL を組む（任意文字列 fetch=SSRF 防止）。実機で無認証200。 */
/* 契約・正規化は src/lib/auditionEventRankingApi.js（lib 側に契約 test）。        */
/* ------------------------------------------------------------------ */

// src/lib/auditionEventRankingApi.js の AUDITION_EVENT_RANKING_FETCH_MESSAGE_TYPE /
// AUDITION_KEY_RE と文字列/正規表現同期（background は ESM import 不可の手書き成果物）。
const AUDITION_EVENT_RANKING_FETCH_MESSAGE_TYPE = 'NLS_AUDITION_EVENT_RANKING_FETCH';
const AUDITION_EVENT_LIVE_ID_RE = /^lv\d{1,15}$/;
const AUDITION_EVENT_KEY_RE = /^[a-z0-9][a-z0-9_-]{1,80}$/i;
const AUDITION_EVENT_POSITIVE_INT_RE = /^[1-9]\d{0,17}$/;
const AUDITION_EVENT_FETCH_TIMEOUT_MS = 8000;

async function fetchAuditionJsonOnce(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, AUDITION_EVENT_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 無認証で本文が取れる capi。
      cache: 'no-store',
      redirect: 'error',
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, json: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAuditionEventRankingJson(liveId) {
  const lid = String(liveId == null ? '' : liveId)
    .trim()
    .toLowerCase();
  if (!AUDITION_EVENT_LIVE_ID_RE.test(lid)) return { ok: false };

  // (1) entry_items: live → audition.key
  const entryUrl =
    'https://audition.nicovideo.jp/capi/v1/entry_items?item_type=live&item_id=' +
    encodeURIComponent(lid) +
    '&include_owner_items=true&expose_platform=live';
  const entry = await fetchAuditionJsonOnce(entryUrl);
  if (!entry.ok || entry.json == null) return { ok: false };

  // audition.key / entry_item id を取り出して厳格検証（SSRF 面遮断）。
  let auditionKey = '';
  let entryId = '';
  try {
    const items =
      entry.json && entry.json.data && Array.isArray(entry.json.data.entry_items)
        ? entry.json.data.entry_items
        : null;
    const e0 = items && items.length ? items[0] : null;
    const k = e0 && e0.audition ? String(e0.audition.key || '').trim() : '';
    if (AUDITION_EVENT_KEY_RE.test(k)) auditionKey = k;
    const idStr = e0 ? String(e0.id == null ? '' : e0.id).trim() : '';
    if (AUDITION_EVENT_POSITIVE_INT_RE.test(idStr)) entryId = idStr;
  } catch {
    auditionKey = '';
    entryId = '';
  }
  // 非イベント（entry_items 空 / key 無し）は rankings を引かず entry のみ返す。
  if (!auditionKey) {
    return { ok: true, entryItemsJson: entry.json, rankingsJson: null, votingJson: null };
  }

  // (2) rankings: audition 全体の💎順位、(3) voting_user_ranking: 応援者（投票）順
  //     entryId があれば応援者ランキングも並行取得（無ければ rankings のみ）。
  const rankUrl =
    'https://audition.nicovideo.jp/capi/v1/auditions/' +
    encodeURIComponent(auditionKey) +
    '/rankings?limit=25';
  const votingUrl = entryId
    ? 'https://audition.nicovideo.jp/capi/v1/entry_items/' +
      encodeURIComponent(entryId) +
      '/voting_user_ranking?limit=20'
    : null;
  const [rank, voting] = await Promise.all([
    fetchAuditionJsonOnce(rankUrl),
    votingUrl ? fetchAuditionJsonOnce(votingUrl) : Promise.resolve({ ok: false, json: null })
  ]);

  // 2026-11-21 Phase 2: 2つ目以降のイベント（最大4つ）も rankings を取る。さらに「次の順位まで」は
  //   25位より下だと rankings に1つ上の人が居ないので、その時だけ entry_items/<id>（score_to_next_rank）を引く。
  const events = [];
  try {
    const items = Array.isArray(entry.json?.data?.entry_items) ? entry.json.data.entry_items.slice(0, 4) : [];
    for (let i = 0; i < items.length; i++) {
      const e = items[i];
      const k = e && e.audition ? String(e.audition.key || '').trim() : '';
      if (!AUDITION_EVENT_KEY_RE.test(k)) continue;
      const ev = { key: k, rankingsJson: null, entryDetailJson: null };
      if (i === 0 && k === auditionKey) ev.rankingsJson = rank.ok ? rank.json : null;
      else {
        const r = await fetchAuditionJsonOnce(
          'https://audition.nicovideo.jp/capi/v1/auditions/' + encodeURIComponent(k) + '/rankings?limit=25'
        );
        ev.rankingsJson = r.ok ? r.json : null;
      }
      const myRank = Number(e.rank);
      const eid = String(e.id == null ? '' : e.id).trim();
      if (Number.isFinite(myRank) && myRank > 25 && AUDITION_EVENT_POSITIVE_INT_RE.test(eid)) {
        const d = await fetchAuditionJsonOnce(
          'https://audition.nicovideo.jp/capi/v1/entry_items/' + encodeURIComponent(eid)
        );
        ev.entryDetailJson = d.ok ? d.json : null;
      }
      events.push(ev);
    }
  } catch {
    /* 追加分が取れなくても従来の1イベント分は返す */
  }
  return {
    ok: true,
    entryItemsJson: entry.json,
    rankingsJson: rank.ok ? rank.json : null,
    votingJson: voting.ok ? voting.json : null,
    events
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== AUDITION_EVENT_RANKING_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchAuditionEventRankingJson(msg.liveId)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* 2026-11-21 Phase 2: イベント💎の「全員一覧」と「サーバ側の起点（推定・公式更新以降 +X）」 */
/* どちらも popup のイベント欄が開いている間だけ popup から頼まれる。SW 側でも間引く:     */
/*   全員一覧 = 同じイベントは 60 秒に1回まで（rankings を page=1..N・最大10ページ）       */
/*   起点     = 同じイベントは 5 分に1回まで（app.tsuioku-no-kirameki.com・既存の権限内）   */
/* 文字列は src/lib/auditionEventRankingApi.js の *_MESSAGE_TYPE と同期。               */
/* ------------------------------------------------------------------ */
const AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE = 'NLS_AUDITION_EVENT_FULL_LIST_FETCH';
const AUDITION_EVENT_ANNOTATION_MESSAGE_TYPE = 'NLS_AUDITION_EVENT_ANNOTATION_FETCH';
const AUDITION_EVENT_FULL_LIST_MIN_GAP_MS = 60_000;
const AUDITION_EVENT_ANNOTATION_MIN_GAP_MS = 5 * 60_000;
const AUDITION_EVENT_FULL_LIST_MAX_PAGES = 10;
/** @type {Map<string, { at: number, value: any, pending: Promise<any>|null }>} */
const _auditionFullListCache = new Map();
/** @type {Map<string, { at: number, value: any, pending: Promise<any>|null }>} */
const _auditionAnnotationCache = new Map();

async function _auditionCachedFetch(cache, key, gapMs, run) {
  const now = Date.now();
  const c = cache.get(key);
  if (c && c.pending) return c.pending;
  if (c && c.value && now - c.at < gapMs) return c.value;
  const entry = { at: now, value: c ? c.value : null, pending: null };
  entry.pending = run()
    .then((v) => {
      entry.pending = null;
      if (v && v.ok) {
        entry.value = v;
        entry.at = Date.now();
      }
      return v && v.ok ? v : entry.value || { ok: false };
    })
    .catch(() => {
      entry.pending = null;
      return entry.value || { ok: false };
    });
  cache.set(key, entry);
  while (cache.size > 8) cache.delete(cache.keys().next().value);
  return entry.pending;
}

// 全員一覧はニコニコ(audition.nicovideo.jp)から直接読む公開情報。当プロジェクトのサーバーへは送らない。
// 画面を出すために読むものなので、同意する前も読む。
async function fetchAuditionFullListPages(key) {
  const pages = [];
  for (let p = 1; p <= AUDITION_EVENT_FULL_LIST_MAX_PAGES; p++) {
    const r = await fetchAuditionJsonOnce(
      'https://audition.nicovideo.jp/capi/v1/auditions/' + encodeURIComponent(key) + '/rankings?limit=100&page=' + p
    );
    if (!r.ok || !r.json) break;
    pages.push(r.json);
    const list = Array.isArray(r.json?.data?.entry_items) ? r.json.data.entry_items : [];
    const total = Number(r.json?.data?.total_count) || 0;
    if (list.length < 100 || p * 100 >= total) break;
  }
  return pages.length ? { ok: true, key, pagesJson: pages, gotAt: Date.now() } : { ok: false };
}

async function _auditionConsentPending() {
  try {
    if (typeof globalThis.__nlsWaitForInitialConsentWrite === 'function') {
      if (!(await globalThis.__nlsWaitForInitialConsentWrite())) return true;
    }
    const pending = globalThis.__nlsIsRecordingConsentPending;
    return typeof pending === 'function' ? await pending() : true;
  } catch {
    return true;
  }
}

async function fetchAuditionAnnotation(key) {
  try {
    if (await _auditionConsentPending()) return { ok: false, consentPending: true };
    const res = await fetch(
      'https://app.tsuioku-no-kirameki.com/api/event-ranking?key=' + encodeURIComponent(key),
      { method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return { ok: false };
    const json = await res.json();
    return json && json.ok === true ? { ok: true, key, annotation: json, fetchedAt: Date.now() } : { ok: false };
  } catch {
    return { ok: false };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (
    !msg ||
    (msg.type !== AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE && msg.type !== AUDITION_EVENT_ANNOTATION_MESSAGE_TYPE)
  ) {
    return undefined;
  }
  const key = String(msg.key || '').trim();
  if (!sender || sender.id !== chrome.runtime.id || !AUDITION_EVENT_KEY_RE.test(key)) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  const p =
    msg.type === AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE
      // 全員一覧は配信サービスから直接読む。自社サーバーへ送らないので同意する前も読む。
      ? _auditionCachedFetch(_auditionFullListCache, key, AUDITION_EVENT_FULL_LIST_MIN_GAP_MS, () =>
          fetchAuditionFullListPages(key)
        )
      : _auditionConsentPending().then((pending) =>
          pending
            ? { ok: false, consentPending: true }
            : _auditionCachedFetch(_auditionAnnotationCache, key, AUDITION_EVENT_ANNOTATION_MIN_GAP_MS, () =>
                fetchAuditionAnnotation(key)
              )
        );
  p.then((v) => {
    try {
      sendResponse(v);
    } catch {
      /* port closed */
    }
  }).catch(() => {
    try {
      sendResponse({ ok: false });
    } catch {
      /* port closed */
    }
  });
  return true;
});

/* ------------------------------------------------------------------ */
/* ニコニコ ユーザープロフィール 無認証 API の CORS バイパス fetch proxy        */
/* 記名 uid から nickname + 個人サムネを引き、既存 profile cache に反映する。  */
/* content は uid だけ送り、URL は SW が固定 host/path から自作する。          */
/* 契約・正規化は src/lib/nicoUserProfileApi.js（lib 側に契約 test）。        */
/* ------------------------------------------------------------------ */

// src/lib/nicoUserProfileApi.js の NICO_USER_PROFILE_FETCH_MESSAGE_TYPE と文字列同期。
const NICO_USER_PROFILE_FETCH_MESSAGE_TYPE = 'NLS_NICO_USER_PROFILE_FETCH';
const NICO_USER_PROFILE_UID_RE = /^\d{1,18}$/;
const NICO_USER_PROFILE_FETCH_TIMEOUT_MS = 8000;
const NICO_USER_PROFILE_LRU_MAX = 512;
const NICO_USER_PROFILE_LRU_TTL_MS = 10 * 60 * 1000;
// 失敗したときは短く間引く(すぐ叩き直さないが、10分も取れないままにしない)
const NICO_USER_PROFILE_FAIL_TTL_MS = 60 * 1000;
/** @type {Map<string, { at: number, ok: boolean, status?: number, json?: unknown }>} */
const _nicoUserProfileLru = new Map();
/** @type {Map<string, Promise<{ ok: boolean, status?: number, json?: unknown, skipped?: boolean, cached?: boolean }>>} */
const _nicoUserProfileInFlight = new Map();

function _nicoUserProfileLruGet(uid, now) {
  const e = _nicoUserProfileLru.get(uid);
  if (!e) return null;
  return now - e.at < (e.ok ? NICO_USER_PROFILE_LRU_TTL_MS : NICO_USER_PROFILE_FAIL_TTL_MS) ? e : null;
}

function _nicoUserProfileLruNote(uid, entry) {
  if (_nicoUserProfileLru.has(uid)) _nicoUserProfileLru.delete(uid);
  _nicoUserProfileLru.set(uid, entry);
  while (_nicoUserProfileLru.size > NICO_USER_PROFILE_LRU_MAX) {
    const oldest = _nicoUserProfileLru.keys().next().value;
    if (oldest === undefined) break;
    _nicoUserProfileLru.delete(oldest);
  }
}

async function fetchNicoUserProfileJson(uid, force) {
  const id = String(uid == null ? '' : uid).trim();
  if (!NICO_USER_PROFILE_UID_RE.test(id) || Number(id) <= 0) return { ok: false };
  // v0.1.1670: force (report export) skips the 10-minute throttle so the report always gets the latest profile.
  if (force !== true) {
    const hit = _nicoUserProfileLruGet(id, Date.now());
    // 取れたばかりなら、取った中身を返す(別の呼び手が先に聞いても、あとの呼び手に空を返さない)
    if (hit?.ok) return { ok: true, status: hit.status, json: hit.json, cached: true };
    if (hit) return { ok: false, skipped: true, status: hit.status };
    // 同じ人を同時に聞かれたら、取りに行くのは1回だけ
    const flying = _nicoUserProfileInFlight.get(id);
    if (flying) return flying;
  }
  const p = _fetchNicoUserProfileJsonNow(id);
  _nicoUserProfileInFlight.set(id, p);
  try {
    const r = await p;
    _nicoUserProfileLruNote(id, { at: Date.now(), ok: r.ok === true && r.json != null, status: r.status, json: r.json });
    return r;
  } finally {
    if (_nicoUserProfileInFlight.get(id) === p) _nicoUserProfileInFlight.delete(id);
  }
}

async function _fetchNicoUserProfileJsonNow(id) {
  const url = 'https://nvapi.nicovideo.jp/v1/users/' + encodeURIComponent(id);
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, NICO_USER_PROFILE_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      // v0.1.1670: nvapi returns HTTP 400 (INVALID_PARAMETER) without X-Frontend-Id (measured 2026-10-18, also inside the SW).
      //   Without it the broadcaster name / icon / bio were never fetched. Host permission lets the SW send custom headers.
      headers: { 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      // x-frontend-id/x-frontend-version ヘッダは削除済み（koken/nicoad と同じ理由）。
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== NICO_USER_PROFILE_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchNicoUserProfileJson(msg.uid, msg.force === true)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true;
});

/* ------------------------------------------------------------------ */
/* コメンター フォロー一覧 nvapi（非公式・公開の一覧だけ）                       */
/* src/lib/nicoUserFollowingApi.js の NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE 同期 */
/* ------------------------------------------------------------------ */

const NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE = 'NLS_NICO_USER_FOLLOWING_FETCH';
const NICO_USER_FOLLOWING_FETCH_TIMEOUT_MS = 12_000;
const NICO_USER_FOLLOWING_PAGE_SIZE = 100;
const NICO_USER_FOLLOWING_MAX_PAGES = 2;
const NICO_USER_FOLLOWING_MAX_USER_IDS = 200;
function _buildNicoUserFollowingListUrl(uid, page) {
  const params = new URLSearchParams();
  params.set('pageSize', String(NICO_USER_FOLLOWING_PAGE_SIZE));
  if (page > 1) params.set('page', String(page));
  return (
    'https://nvapi.nicovideo.jp/v1/users/' +
    encodeURIComponent(uid) +
    '/following/users?' +
    params.toString()
  );
}

/**
 * @param {unknown} item
 * @returns {string|null}
 */
function _extractFollowingUserId(item) {
  if (item == null) return null;
  if (typeof item === 'number' || typeof item === 'string') {
    const s = String(item).trim();
    return NICO_USER_PROFILE_UID_RE.test(s) && Number(s) > 0 ? s : null;
  }
  if (typeof item === 'object' && !Array.isArray(item)) {
    const o = /** @type {Record<string, unknown>} */ (item);
    return _extractFollowingUserId(o.id ?? o.userId);
  }
  return null;
}

/**
 * @param {unknown} json
 * @returns {{ userIds: string[], totalCount?: number, hasMore: boolean, pageCount: number }|null}
 */
function _normalizeFollowingListAggregate(json) {
  if (!json || typeof json !== 'object') return null;
  const j = /** @type {Record<string, any>} */ (json);
  if (j.meta && Number(j.meta.status) !== 200) return null;
  const data = j.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  /** @type {string[]} */
  const userIds = [];
  const seen = new Set();
  for (const item of data.items) {
    const uid = _extractFollowingUserId(item);
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    userIds.push(uid);
  }
  const summary = data.summary && typeof data.summary === 'object' ? data.summary : null;
  const totalCount = Number(
    (summary && summary.followees != null ? summary.followees : null) ??
      data.totalCount ??
      data.total ??
      data.count
  );
  const nextPage = Number(data.nextPage);
  const hasMore =
    (summary != null && summary.hasNext === true) ||
    (Number.isFinite(nextPage) && nextPage > 0) ||
    (Number.isFinite(totalCount) && totalCount > userIds.length && data.items.length > 0);
  /** @type {{ userIds: string[], totalCount?: number, hasMore: boolean, pageCount: number }} */
  const out = { userIds, hasMore, pageCount: 1 };
  if (Number.isFinite(totalCount) && totalCount >= 0) out.totalCount = Math.floor(totalCount);
  return out;
}

/**
 * @param {number} status
 * @returns {'login_required'|'forbidden'|'error'}
 */
function _classifyFollowingFetchFailure(status) {
  const code = Number(status);
  if (code === 401) return 'login_required';
  if (code === 403 || code === 404) return 'forbidden';
  return 'error';
}

async function fetchNicoUserFollowingListJson(uid) {
  const id = String(uid == null ? '' : uid).trim();
  if (!NICO_USER_PROFILE_UID_RE.test(id) || Number(id) <= 0) return { ok: false };

  /** @type {string[]} */
  const allIds = [];
  const seen = new Set();
  let totalCount;
  let pageCount = 0;
  let lastStatus = 0;

  for (let page = 1; page <= NICO_USER_FOLLOWING_MAX_PAGES; page += 1) {
    const url = _buildNicoUserFollowingListUrl(id, page);
    const ac = new AbortController();
    const timer = setTimeout(() => {
      try {
        ac.abort();
      } catch {
        /* no-op */
      }
    }, NICO_USER_FOLLOWING_FETCH_TIMEOUT_MS);
    let res;
    let json = null;
    try {
      res = await fetch(url, {
        method: 'GET',
        // Same headers as the profile fetch: nvapi answers 400 without them. Public lists need no login, so no cookies are sent.
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: { 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' },
        signal: ac.signal
      });
      lastStatus = res.status;
      try {
        json = await res.json();
      } catch {
        json = null;
      }
    } catch {
      return { ok: false, followingStatus: 'error' };
    } finally {
      clearTimeout(timer);
    }

    const metaStatus =
      json && typeof json === 'object' && json.meta != null
        ? Number(/** @type {Record<string, unknown>} */ (json).meta?.status)
        : NaN;
    if (Number.isFinite(metaStatus) && metaStatus !== 200) {
      return {
        ok: false,
        status: metaStatus,
        followingStatus: _classifyFollowingFetchFailure(metaStatus)
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: lastStatus,
        followingStatus: _classifyFollowingFetchFailure(lastStatus)
      };
    }

    const normalized = _normalizeFollowingListAggregate(json);
    if (!normalized) {
      return { ok: false, status: lastStatus, followingStatus: 'error' };
    }
    pageCount += 1;
    if (totalCount == null && normalized.totalCount != null) totalCount = normalized.totalCount;
    for (const followUid of normalized.userIds) {
      if (seen.has(followUid)) continue;
      seen.add(followUid);
      allIds.push(followUid);
      if (allIds.length >= NICO_USER_FOLLOWING_MAX_USER_IDS) break;
    }
    const truncated = allIds.length >= NICO_USER_FOLLOWING_MAX_USER_IDS || (normalized.hasMore && page >= NICO_USER_FOLLOWING_MAX_PAGES);
    if (truncated || !normalized.hasMore || page >= NICO_USER_FOLLOWING_MAX_PAGES) {
      return {
        ok: true,
        status: lastStatus,
        followingStatus: 'ok',
        userIds: allIds,
        totalCount,
        truncated,
        pageCount
      };
    }
  }

  return {
    ok: true,
    status: lastStatus,
    followingStatus: 'ok',
    userIds: allIds,
    totalCount,
    truncated: allIds.length >= NICO_USER_FOLLOWING_MAX_USER_IDS,
    pageCount
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed */
    }
  };
  fetchNicoUserFollowingListJson(msg.uid)
    .then(reply)
    .catch(() => reply({ ok: false, followingStatus: 'error' }));
  return true;
});

// --- 配信者プロフィール HTML ページ取得（LV/プレミアム/フォロー/欲しいものリスト解析用）---
// src/lib/nicoUserProfileApi.js の NICO_USER_PROFILE_PAGE_FETCH_MESSAGE_TYPE と文字列同期。
const NICO_USER_PROFILE_PAGE_FETCH_MESSAGE_TYPE = 'NLS_NICO_USER_PROFILE_PAGE_FETCH';
const NICO_USER_PROFILE_PAGE_MAX_BYTES = 2_500_000;
const NICO_USER_PROFILE_PAGE_LRU_TTL_MS = 30 * 60 * 1000;
/** @type {Map<string, number>} */
const _nicoUserProfilePageLru = new Map();

async function fetchNicoUserProfilePageHtml(uid) {
  const id = String(uid == null ? '' : uid).trim();
  // SSRF 対策: 正の数値 uid のみ。URL の path 以外は固定。
  if (!NICO_USER_PROFILE_UID_RE.test(id) || Number(id) <= 0) return { ok: false };
  const now = Date.now();
  const at = _nicoUserProfilePageLru.get(id);
  if (at != null && now - at < NICO_USER_PROFILE_PAGE_LRU_TTL_MS) {
    return { ok: false, skipped: true };
  }
  if (_nicoUserProfilePageLru.has(id)) _nicoUserProfilePageLru.delete(id);
  _nicoUserProfilePageLru.set(id, now);
  while (_nicoUserProfilePageLru.size > NICO_USER_PROFILE_LRU_MAX) {
    const oldest = _nicoUserProfilePageLru.keys().next().value;
    if (oldest === undefined) break;
    _nicoUserProfilePageLru.delete(oldest);
  }
  const url = 'https://www.nicovideo.jp/user/' + encodeURIComponent(id);
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, NICO_USER_PROFILE_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      signal: ac.signal
    });
    let html = '';
    try {
      html = await res.text();
    } catch {
      html = '';
    }
    if (html.length > NICO_USER_PROFILE_PAGE_MAX_BYTES) {
      html = html.slice(0, NICO_USER_PROFILE_PAGE_MAX_BYTES);
    }
    return { ok: res.ok, status: res.status, html, finalUrl: res.url || url };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== NICO_USER_PROFILE_PAGE_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchNicoUserProfilePageHtml(msg.uid)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true;
});

/* ------------------------------------------------------------------ */
/* 配信者の評判チェック: Google サジェスト取得の CORS バイパス fetch proxy        */
/* (PR R2・[[reference_broadcaster_reputation_check_from_dns_osint]])           */
/* suggestqueries.google.com は CORS フリーで JSON を返すが、content/popup から  */
/* の直 fetch は将来の CSP/CORS 変更に弱い → host_permissions 特権の SW で取得。  */
/* content/popup は query(文字列)だけ送り、URL は SW が固定 host/path から自作    */
/* (SSRF面遮断)。契約・正規化は src/lib/googleSuggest.js（lib 側に契約 test）。   */
/* 取得結果のネガ判定は src/lib/broadcasterReputationKeywords.js（呼び出し側）。 */
/* ------------------------------------------------------------------ */

// src/lib/googleSuggest.js の GOOGLE_SUGGEST_FETCH_MESSAGE_TYPE / 定数と文字列同期
// （background は ESM import 不可の手書き成果物。lib 側に契約 test）。
const GOOGLE_SUGGEST_FETCH_MESSAGE_TYPE = 'NLS_GOOGLE_SUGGEST_FETCH';
const GOOGLE_SUGGEST_MAX_QUERY_LEN = 100;
const GOOGLE_SUGGEST_FETCH_TIMEOUT_MS = 6000;

async function fetchGoogleSuggestJson(query) {
  const q = String(query == null ? '' : query).trim();
  if (q.length < 1 || q.length > GOOGLE_SUGGEST_MAX_QUERY_LEN) return { ok: false };
  // 固定 host/path + encodeURIComponent でクエリだけ可変（SSRF面遮断）
  const url =
    'https://suggestqueries.google.com/complete/search?client=firefox&hl=ja&q=' +
    encodeURIComponent(q);
  const ac = new AbortController();
  const timer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      /* no-op */
    }
  }, GOOGLE_SUGGEST_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit', // 認証不要の公開サジェスト。cookie を送らない
      cache: 'no-store',
      signal: ac.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== GOOGLE_SUGGEST_FETCH_MESSAGE_TYPE) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) {
    try {
      sendResponse({ ok: false });
    } catch {
      /* no-op */
    }
    return false;
  }
  let answered = false;
  const reply = (v) => {
    if (answered) return;
    answered = true;
    try {
      sendResponse(v);
    } catch {
      /* port already closed: best-effort */
    }
  };
  fetchGoogleSuggestJson(msg.query)
    .then(reply)
    .catch(() => reply({ ok: false }));
  return true; // 非同期 sendResponse のため message channel を保持
});

/* ------------------------------------------------------------------ */
/* ツールバー: ページ内インラインがあれば前面化、なければ popup 窓（src/lib/uiUxOpenStrategy と整合） */
/* ------------------------------------------------------------------ */

const KEY_TOOLBAR_ACTION_POLICY = 'nls_toolbar_action_policy';

/** メモリキャッシュ（ツールバー連打時の storage 往復を削る）。storage 変更で無効化。 */
let __toolbarActionPolicyMem = /** @type {'prefer_focus_inline' | 'always_open_popup' | 'side_panel' | null} */ (
  null
);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[KEY_TOOLBAR_ACTION_POLICY]) return;
  __toolbarActionPolicyMem = null;
  // ★spike: 変更直後にキャッシュを温め直す。クリック時は同期でしか読めないため
  //   (open() が user gesture を要求する = await を挟めない)。
  void getToolbarActionPolicy();
});

/*
 * ★spike(2026-08-06): SW 起動直後にキャッシュを温める。
 *   これが無いと SW 再起動後の【最初の1クリック】だけ設定を読めず、
 *   side_panel を選んでいても従来動作に落ちる(ユーザーには「たまに効かない」に見える)。
 */
void getToolbarActionPolicy();

/**
 * @returns {'prefer_focus_inline' | 'always_open_popup' | 'side_panel'}
 */
async function getToolbarActionPolicy() {
  if (__toolbarActionPolicyMem != null) return __toolbarActionPolicyMem;
  try {
    const bag = await chrome.storage.local.get(KEY_TOOLBAR_ACTION_POLICY);
    const v = String(bag[KEY_TOOLBAR_ACTION_POLICY] || '').trim();
    /*
     * ★v0.1.1275: 既定を side_panel にした。
     *
     *   理由: ニコ生のページに埋め込む方式は、5日28版かけても点滅が止まらなかった。
     *   ページの中に居る限り、ページ側の再レンダーで消される/潰される。
     *   サイドパネルは【ブラウザのUI領域=ページの外】なので、
     *   ニコ生のDOMではない=原理的に消しようがない。
     *
     *   ★原因の追及は打ち切る。「消されない場所へ移す」ことで症状を止める。
     *   ★埋め込みに戻したい人は storage に 'prefer_focus_inline' を入れれば戻る
     *     (コードは残してある)。
     */
    const out =
      v === 'always_open_popup' ? 'always_open_popup'
        : v === 'prefer_focus_inline' ? 'prefer_focus_inline'
          : 'side_panel';
    __toolbarActionPolicyMem = out;
    letChromeOpenSidePanel(out);
    return out;
  } catch {
    // ★v0.1.1275: 読めなかったときも side_panel(既定と同じ)へ倒す。
    //   ここを 'prefer_focus_inline' のままにすると、storage 読み取り失敗時だけ
    //   点滅する埋め込み方式に戻ってしまう(「たまに点滅する」が最も厄介)。
    __toolbarActionPolicyMem = 'side_panel';
    return 'side_panel';
  }
}

/**
 * この拡張のページを載せた `type: 'popup'` をすべて閉じる。
 * 0.1.269: 空タブ等で連打したあと URL が `popup.html` と完全一致しなくても
 *   `chrome-extension://<id>/` なら掃除対象にする（孤児 popup が残り
 *   `windows.create` が失敗して「配信画面で押しても開かない」に繋がるのを抑止）。
 */
async function closeAllOurExtensionPopupWindows() {
  const extPrefix = `chrome-extension://${chrome.runtime.id}/`;
  try {
    const all = await chrome.windows.getAll({ populate: true });
    for (const w of all) {
      if (w.type !== 'popup' || w.id == null) continue;
      const tabs = w.tabs || [];
      let ours = false;
      for (const t of tabs) {
        const u = String(t?.pendingUrl || t?.url || '');
        if (u.startsWith(extPrefix)) {
          const base = u.split('?')[0].split('#')[0];
          // 独立ウィンドウ(venue/comeview/status)は孤児掃除から保護する。
          const isStandalone = 
            base === chrome.runtime.getURL('venue.html') ||
            base === chrome.runtime.getURL('comeview.html') ||
            base === chrome.runtime.getURL('status.html') ||
            // PICK UP と、ニコ生以外のサービスの別窓の会場・コメビュも独立ウィンドウ(POP を開いても閉じない)
            base === chrome.runtime.getURL('pickup.html') ||
            base === chrome.runtime.getURL('yt-venue.html') ||
            base === chrome.runtime.getURL('yt-comeview.html');
          if (!isStandalone) {
            ours = true;
          }
          break;
        }
      }
      if (!ours) continue;
      try {
        await chrome.windows.remove(w.id);
      } catch {
        // already closed
      }
    }
  } catch {
    // no-op
  }
}

/**
 * v0.1.603: ツールバー再クリックで「既存 popup を毎回閉じて開き直す」体感
 *   （閉じる→空白→再オープン→数字無いPOP→数字戻る、のチカチカ）を解消する。
 *
 * 戦略:
 *   - 当拡張の popup.html を正しく載せている既存窓があれば、それを focus + サイズ補正
 *     して再利用。中身の state（取得済みデータ・スクロール位置）は壊さない。
 *   - 同時に「孤児 popup」（chrome-extension URL だが popup.html ではないもの）は
 *     掃除する。0.1.269 で観測された「孤児が残ると create が黙殺される」対策を維持。
 *   - 戻り値:
 *     - true ... 既存窓を再利用済み（呼び出し側は windows.create をスキップして良い）
 *     - false ... 再利用先が無い（呼び出し側は通常通り create する）
 *
 * @returns {Promise<boolean>}
 */
async function focusOurExtensionPopupOrCleanupOrphans() {
  const popupUrlExact = chrome.runtime.getURL('popup.html');
  const extPrefix = `chrome-extension://${chrome.runtime.id}/`;
  let reused = false;
  try {
    const all = await chrome.windows.getAll({ populate: true });
    for (const w of all) {
      if (w.type !== 'popup' || w.id == null) continue;
      const tabs = w.tabs || [];
      let hostsPopupHtml = false;
      let hostsOurExt = false;
      let hostsStandalone = false;
      for (const t of tabs) {
        const u = String(t?.pendingUrl || t?.url || '');
        if (!u.startsWith(extPrefix)) continue;
        hostsOurExt = true;
        // クエリ・ハッシュ等を許容しつつ popup.html かどうか判定
        const base = u.split('?')[0].split('#')[0];
        if (base === popupUrlExact) {
          hostsPopupHtml = true;
          break;
        }
        const isStandalone = 
          base === chrome.runtime.getURL('venue.html') ||
          base === chrome.runtime.getURL('comeview.html') ||
          base === chrome.runtime.getURL('status.html') ||
          // PICK UP と、ニコ生以外のサービスの別窓の会場・コメビュも独立ウィンドウ(POP を開いても閉じない)
          base === chrome.runtime.getURL('pickup.html') ||
          base === chrome.runtime.getURL('yt-venue.html') ||
          base === chrome.runtime.getURL('yt-comeview.html');
        if (isStandalone) {
          hostsStandalone = true;
          break;
        }
      }
      if (!hostsOurExt) continue;
      // 独立ウィンドウはシングルトン管理の対象外として無視(閉じない/updateしない)
      if (hostsStandalone) continue;
      if (hostsPopupHtml && !reused) {
        // 正常な popup を 1 つだけ再利用（複数あれば 2 つ目以降は孤児扱いで掃除）
        try {
          await chrome.windows.update(w.id, {
            width: POPUP_WINDOW_WIDTH,
            height: POPUP_WINDOW_HEIGHT,
            focused: true,
            state: 'normal'
          });
          reused = true;
          continue;
        } catch {
          // update 失敗時は孤児扱いで閉じる
        }
      }
      // 孤児（popup.html ではない、あるいは update に失敗した重複窓）は掃除
      try {
        await chrome.windows.remove(w.id);
      } catch {
        // already closed
      }
    }
  } catch {
    // no-op: 取得失敗時は false を返して通常 create に任せる
  }
  return reused;
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 既存の popup 窓があれば前面化、なければ作成（default_popup 廃止後の代替）。
 *
 * 0.1.58 (AN) → 0.1.59 (AO): popup window のサイズを毎回 420×780 に
 *   リセットするだけでなく、Chrome が以前の resize を強く保持する
 *   ケースに対処するため、既存 popup を **閉じてから** 新規作成する形に
 *   変更。フォーカス継続は失われるが、サイズが必ず 420×780 になる。
 *   さらに `state: 'normal'` を明示して maximized 等の異常状態を解除し、
 *   `top`/`left` を画面中央寄せに。
 *
 * 0.1.269: 連打・複数孤児窓で `create` が黙殺されるのを防ぐため、
 *   当拡張の chrome-extension URL を載せる popup はすべて閉じ、
 *   操作を直列化し、create 失敗時は掃除のうえ 1 回だけ再試行する。
 */
const POPUP_WINDOW_WIDTH = 420;
const POPUP_WINDOW_HEIGHT = 780;

/** @type {Promise<void>} */
let _openPopupWindowChain = Promise.resolve();

/**
 * @param {number|undefined} anchorWindowId ツールバーを押したタブの所属ウィンドウ。
 *   未指定時は getLastFocused にフォールバック（複数の通常ウィンドウが開いていて
 *   「配信を見ているウィンドウ」と最後フォーカスウィンドウがずれると、popup が
 *   別ウィンドウ側に出て「押しても開かない」と誤認されやすい）。
 */
async function openOrFocusPopupWindow(anchorWindowId) {
  const run = async () => {
    try {
      await doOpenOrFocusPopupWindow(anchorWindowId, false);
    } catch {
      await sleep(150);
      try {
        await doOpenOrFocusPopupWindow(anchorWindowId, true);
      } catch {
        /* 最終手段でも失敗時は諦める（無限ループしない） */
      }
    }
  };
  const job = _openPopupWindowChain.then(run);
  _openPopupWindowChain = job.catch(() => {});
  // job 自体が reject しうるので、ここでも握りつぶして handler 側の未処理拒否を防ぐ
  await job.catch(() => {});
}

/**
 * @param {number|undefined} anchorWindowId
 * @param {boolean} stripPositionHints create が座標だけで連続失敗するとき用最小幅の opts
 */
async function doOpenOrFocusPopupWindow(anchorWindowId, stripPositionHints) {
  const url = chrome.runtime.getURL('popup.html');
  // v0.1.603: 正常な popup が既に開いていれば閉じずに focus + サイズ補正で再利用。
  //   孤児（chrome-extension URL だが popup.html でない窓・重複窓）は掃除する。
  //   再利用できた場合は windows.create をスキップ＝中身の取得済みデータが保たれ、
  //   ユーザーが見た「閉じる→数字無いPOP→数字戻る」のチカチカが解消される。
  if (await focusOurExtensionPopupOrCleanupOrphans()) {
    return;
  }
  await sleep(70);
  /*
   * 0.1.61 (AQ) → 0.1.62 (AR) → 0.1.64 (AT3): popup を Chrome window の
   *   「右内側」に配置する。
   *
   *   経緯:
   *     0.1.62 では Chrome の右**外**側 (left = lastNormal.left + width) に
   *     置いていた。Chrome がモニタ A の右寄りにいると、外側＝モニタ B
   *     （隣のモニタ）になる。多モニタ環境（5 モニタ等）では popup が別の
   *     モニタに飛んでしまう報告。
   *   修正:
   *     popup の left を「Chrome の右端 - POPUP_WIDTH」にし、Chrome window の
   *     **内側**右上に出す。Chrome content の右側と少し被るが、必ず Chrome の
   *     いるモニタに popup が出るので「別モニタに飛ぶ」事故を完全に防げる。
   *     ユーザー要望「Chrome から離れて出るのはおかしい」（=右側に並べたい）の
   *     趣旨も保つ。
   *     Chrome window が POPUP_WIDTH より狭い極端ケースでは window 全体に
   *     被るが、その場合は元々が異常状態なので無視（左端を超えない clamp で
   *     十分）。
   */
  /** @type {{ left?: number, top?: number }} */
  const positionHint = {};
  try {
    /** @type {chrome.windows.Window|undefined} */
    let anchor =
      typeof anchorWindowId === 'number' && Number.isFinite(anchorWindowId)
        ? await chrome.windows.get(anchorWindowId).catch(() => undefined)
        : undefined;
    if (
      !anchor ||
      (anchor.type !== 'normal' &&
        anchor.type !== 'maximized' &&
        anchor.type !== 'fullscreen')
    ) {
      anchor = await chrome.windows.getLastFocused({
        windowTypes: ['normal']
      });
    }
    if (
      anchor &&
      typeof anchor.left === 'number' &&
      typeof anchor.top === 'number' &&
      typeof anchor.width === 'number'
    ) {
      // Chrome window の右**内側**に popup の右端を合わせる（content の右側と被るが必ず同モニタ）
      const left = anchor.left + anchor.width - POPUP_WINDOW_WIDTH;
      const top = anchor.top;
      positionHint.left = Math.max(anchor.left, Math.round(left));
      positionHint.top = Math.max(0, Math.round(top));
    }
  } catch {
    // no-op: 取れなければ Chrome のデフォルト位置にする
  }
  const baseCreate = {
    url,
    type: 'popup',
    width: POPUP_WINDOW_WIDTH,
    height: POPUP_WINDOW_HEIGHT,
    focused: true,
    state: 'normal'
  };
  const createOpts = stripPositionHints
    ? baseCreate
    : { ...baseCreate, ...positionHint };
  /** @type {chrome.windows.Window | undefined} */
  let created;
  try {
    created = await chrome.windows.create(createOpts);
  } catch {
    await closeAllOurExtensionPopupWindows();
    await sleep(90);
    try {
      created = await chrome.windows.create(createOpts);
    } catch {
      // 座標付きが環境で拒否されるケースの最後の手段（位置は Chrome 任せ）
      try {
        created = await chrome.windows.create(baseCreate);
      } catch {
        /* created 未設定のまま下で throw */
      }
    }
  }
  if (created && created.id != null) {
    try {
      await chrome.windows.update(created.id, { focused: true });
    } catch {
      // no-op
    }
    return;
  }
  throw new Error('nls-popup-window-create-failed');
}

/**
 * ツールバーアイコン押下: watch ならインライン前面化、それ以外は **従来の standalone popup 窓**。
 *
 * 0.1.67 (AW) では非 watch で `chrome.sidePanel.open` を試していたが、
 * 環境・タブ種別によってサイドパネルが空／未表示に見え「いつもの POP が出ない」
 * となる報告があったため、インラインにフォーカスできないときは **常に**
 * `openOrFocusPopupWindow()` に戻す（サイドパネルは manifest の default_path の
 * まま、Chrome UI から手動で開く利用は可能）。
 *
 * - watch ページ: `NLS_FOCUS_INLINE_PANEL` で前面化、`{ focused: true }` なら終了
 * - それ以外・失敗時: `chrome.windows.create` の popup 窓（従来どおり）
 * - `getToolbarActionPolicy() === 'always_open_popup'` は常に popup のみ（互換）
 *
 * @param {import('chrome').tabs.Tab|undefined} tab
 */
/**
 * v0.1.496: chrome.tabs.sendMessage を必ず有界化する。
 *   視聴タブのメインスレッドが重い処理（大量コメントの全件マージ等）でフリーズしていると、
 *   content script の async listener が sendResponse する前に固まり、sendMessage の Promise が
 *   いつまでも resolve/reject しない。これを await するとツールバー押下ハンドラ自体がハングし、
 *   popup 窓 fallback にすら到達しない＝「アイコンを押しても無反応・Chrome を全部閉じるまで直らない」
 *   の主因になる。タイムアウトを設け、応答が無ければ未フォーカス扱いで fallback に進める。
 * @param {number} tid
 * @param {unknown} message
 * @param {number} timeoutMs
 * @returns {Promise<any>} 応答 or タイムアウト時 null
 */
function sendTabMessageWithTimeout(tid, message, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, Math.max(1, Number(timeoutMs) || 1200));
    try {
      chrome.tabs
        .sendMessage(tid, message, { frameId: 0 })
        .then((res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(res);
        })
        .catch(() => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(null);
        });
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function handleBrowserActionClick(tab) {
  try {
    const policy = await getToolbarActionPolicy();
    if (policy === 'always_open_popup') {
      // 旧設定の人は popup window を維持（互換）
      await openOrFocusPopupWindow(tab?.windowId);
      return;
    }
    const tid = tab && tab.id != null ? tab.id : chrome.tabs.TAB_ID_NONE;
    if (tid !== chrome.tabs.TAB_ID_NONE) {
      /*
       * 0.1.16 (P): frameId: 0 を明示し、top frame の listener にのみ届ける。
       * manifest.json の content.js は all_frames: true で iframe（プレイヤー埋込
       * 等）にも注入されている。frameId 指定なしで sendMessage するとすべての
       * フレームに broadcast され、iframe の listener が
       *   if (!isWatchInlinePanelTopFrame()) return false;
       * で同期 false を返して port を閉じてしまう。top frame の async listener が
       * sendResponse({focused:true}) する前に port closed エラーになり、
       * background が popup 窓を fallback として開いてしまう（user 報告：
       * インラインパネル + popup 窓が同時に出る）。
       *
       * v0.1.496: タブがフリーズしていても固まらないよう sendTabMessageWithTimeout で
       *   有界化。応答が無ければ null → fallback の popup 窓を開く。
       */
      const res = await sendTabMessageWithTimeout(
        tid,
        { type: 'NLS_FOCUS_INLINE_PANEL' },
        1200
      );
      if (res && res.focused) return;
      // v0.1.486: 初期化直後は host/iframe が未準備で focused=false になりやすい。
      //   すぐ popup fallback を開くと「一瞬開いて消える/何も出ない」体験になるため、
      //   短い猶予を置いて再確認する（最小差分・既存 fallback は維持）。
      await new Promise((r) => setTimeout(r, 700));
      const resRetry = await sendTabMessageWithTimeout(
        tid,
        { type: 'NLS_FOCUS_INLINE_PANEL' },
        1200
      );
      if (resRetry && resRetry.focused) return;
    }
    await openOrFocusPopupWindow(tab?.windowId);
  } catch {
    try {
      await openOrFocusPopupWindow(tab?.windowId);
    } catch {
      /* no-op */
    }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
  if (msg.type === 'NLS_FOCUS_INLINE_PANEL_FROM_POPUP') {
    if (!sender || sender.id !== chrome.runtime.id) return undefined;
    void (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const tid = tab && tab.id != null ? tab.id : chrome.tabs.TAB_ID_NONE;
        if (tid === chrome.tabs.TAB_ID_NONE) {
          sendResponse({ focused: false });
          return;
        }
        try {
          const res = await chrome.tabs.sendMessage(
            tid,
            { type: 'NLS_FOCUS_INLINE_PANEL' },
            { frameId: 0 }
          );
          if (res && res.focused) {
            sendResponse({ focused: true });
            return;
          }
        } catch {
          // no-op
        }
        await new Promise((r) => setTimeout(r, 700));
        try {
          const resRetry = await chrome.tabs.sendMessage(
            tid,
            { type: 'NLS_FOCUS_INLINE_PANEL' },
            { frameId: 0 }
          );
          sendResponse({ focused: Boolean(resRetry && resRetry.focused) });
        } catch {
          sendResponse({ focused: false });
        }
      } catch {
        sendResponse({ focused: false });
      }
    })();
    return true;
  }
});

/** 同梱した YouTube 版(2026-11-05): YouTube のタブでは埋め込みの設定に関係なくサイドパネル(パネルの中身は YouTube 版に切り替わる・sidepanel-iframe-boot-entry) */
const YT_TAB_URL_RE = /^https:\/\/www\.youtube\.com\//;

chrome.action.onClicked.addListener((tab) => {
  /*
   * ★spike(2026-08-06): Side Panel を「見てから判断する」ための最小プレビュー。
   *
   *   点滅の根治候補として Side Panel(Chrome公式のUI領域)がある。
   *   ニコ生のDOMの【外】なのでページから触れず、原理的に消されない。
   *   土台(sidePanel権限・side_panel宣言・sidepanel.html)は既に入っており、
   *   残っていたのは「開く処理」だけだった。
   *
   *   ★実測で判明(2026-08-06・chrome-devtools MCP):
   *     open() は【ユーザー操作の文脈でのみ】許される。
   *     `may only be called in response to a user gesture` を実際に踏んだ。
   *     await を1つでも挟むと文脈が切れるため、【リスナーの先頭・await より前】で
   *     同期的に呼ぶ必要がある。設定の読み出し(await)を待ってからでは遅い。
   *   → 設定はメモリキャッシュ(__toolbarActionPolicyMem)を同期で見る。
   *     まだ読めていない初回は従来動作にフォールバックする(安全側)。
   *
   *   ★既存動作は一切変えない。設定を 'side_panel' にした人だけこの経路に入る。
   *   ★タブ固有にする(setOptions の tabId)。過去に「全タブ共有で別配信を掴む」
   *     問題で撤退した記録があるため、その回避を最初から入れておく。
   */
  const tid = tab && tab.id != null ? tab.id : chrome.tabs.TAB_ID_NONE;
  const clickAtMs = Date.now(); // v0.1.1675: 押した時刻(パネル側が「押してから描かれるまで」を測るために控える)
  /*
   * ★v0.1.1275: 判定を【反転】した。
   *   旧: キャッシュが 'side_panel' のときだけ開く
   *       → SW再起動直後(null)や古い値が残っているときに開かず、
   *         点滅する埋め込みへ落ちる(実際に踏んだ)
   *   新: 【明示的に埋め込みを選んでいない限り】サイドパネルを開く
   *       → 未設定・キャッシュ未読込・読み取り失敗、すべてサイドパネル側に倒れる
   */
  const wantsInline =
    (__toolbarActionPolicyMem === 'prefer_focus_inline' ||
      __toolbarActionPolicyMem === 'always_open_popup') &&
    !YT_TAB_URL_RE.test(String((tab && tab.url) || ''));
  if (!wantsInline && tid !== chrome.tabs.TAB_ID_NONE) {
    try {
      /*
       * ★v0.1.1434(実機で自分の目で確認して順序を訂正):
       *   v0.1.1427 で「open() の【あと】に setOptions({path}) でパスを差し替える」
       *   形にしてしまった。開いた後にパスを変えるとパネルが読み込み直しになり、
       *   Chrome 標準の【読み込み中表示】(ダークモードでは黒地に灰色の横縞が流れる)が
       *   居座る。ユーザーが報告した「真っ黒＋横縞」の正体はこれ。
       *   ★正しい順序: path を先に確定 → そのあと open()。
       *   ★open() は【ユーザー操作の文脈】でしか呼べず await を挟むと文脈が切れるので、
       *     setOptions は await しない(Promise を捨てて即 open する)。
       *   ★lv が取れないときは setOptions を呼ばない=既定の 'sidepanel.html' のまま
       *     (無駄な差し替えで読み込み直しを起こさない)。
       */
      const lvFromTab = (() => {
        try {
          const m = /\/watch\/(lv\d{1,15}|ch\d{1,15})/.exec(String((tab && tab.url) || ''));
          return m && SIDE_PANEL_LV_RE.test(m[1]) ? m[1] : '';
        } catch {
          return '';
        }
      })();
      // v0.1.1696: タブ専用の path は焼かない(グローバルのパネルを開く=タブを切り替えても隠れない)。lv はパネル自身が決める。
      // ★同期的に開く(await を挟まない=ユーザー操作の文脈を保つ)。
      chrome.sidePanel.open({ tabId: tid });
      // v0.1.1675: open() の【あと】に控える(押下の経路を遅らせない・await しない・失敗しても開く)。
      //   キーは src/lib/sidepanelOpenTiming.js の SP_CLICK_KEY と同じ(契約テストが照合)。
      try {
        void chrome.storage.session
          .set({
            nls_sp_click_at_v1: {
              at: clickAtMs,
              swAgeMs: clickAtMs - __swBootAt,
              armed: false, // v0.1.1696: 事前用意は廃止(グローバルのパネル)。記録の形(契約テスト)を保つため残す
              hasLv: !!lvFromTab
            }
          })
          .catch(() => {});
      } catch {
        /* no-op: 計測の失敗でパネルを止めない */
      }
      return;
    } catch {
      // 開けなければ従来動作へ落ちる(消えたまま何も出ない、を避ける)
    }
  }
  void handleBrowserActionClick(tab).catch(() => {
    void openOrFocusPopupWindow(tab?.windowId);
  });
});

/* ------------------------------------------------------------------ */
/* dev 専用ホットリロード（手動 reload 卒業・2026-06-01）                       */
/* content（dev watch ビルドのみ）が NLS_DEV_RELOAD_PEEK で現在のシグナル id を   */
/* 問い合わせ、変化を検知したら NLS_DEV_RELOAD_GO を送ってくる。判定の状態機械は   */
/* content 側の純関数（src/lib/devReloadSignal.js・単体テスト済み）が持つ。       */
/* SW は「シグナルファイルを読む」「タブ reload + runtime.reload」だけ担当する。   */
/* 本番ビルドでは content がこれらを一切送らない（NL_DEV_HOTRELOAD=false で除去）  */
/* 上、シグナルファイル dist/dev-reload-id.txt も同梱されない（build.mjs/stage    */
/* スクリプトが生成・コピーしない）ため、PEEK が来ても id=null で必ず no-op になる。*/
/* ------------------------------------------------------------------ */
const DEV_RELOAD_SIGNAL_PATH = 'dist/dev-reload-id.txt';
let _devReloadGoInFlight = false;

async function readDevReloadSignalId() {
  try {
    const res = await fetch(chrome.runtime.getURL(DEV_RELOAD_SIGNAL_PATH), {
      cache: 'no-store'
    });
    if (!res || !res.ok) return null;
    const text = String(await res.text()).trim();
    if (!text || text.length > 128) return null;
    return text;
  } catch {
    return null;
  }
}

async function doDevReloadGo() {
  if (_devReloadGoInFlight) return;
  _devReloadGoInFlight = true;
  try {
    // 先にタブを reload（ブラウザ側ナビゲーションは runtime.reload を跨いで生き残り、
    //   再注入時には新しい dist/content.js が入る）→ そのあと拡張本体を reload。
    const tabs = await queryTargetTabs();
    for (const tab of tabs) {
      if (!tab.id || tab.id === chrome.tabs.TAB_ID_NONE) continue;
      try {
        await chrome.tabs.reload(tab.id);
      } catch {
        /* no-op */
      }
    }
    try {
      chrome.runtime.reload();
    } catch {
      /* no-op */
    }
  } finally {
    _devReloadGoInFlight = false;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== 'NLS_DEV_RELOAD_PEEK' && msg.type !== 'NLS_DEV_RELOAD_GO')) {
    return undefined;
  }
  if (!sender || sender.id !== chrome.runtime.id) return undefined;
  if (msg.type === 'NLS_DEV_RELOAD_PEEK') {
    readDevReloadSignalId()
      .then((id) => {
        try {
          sendResponse({ id });
        } catch {
          /* no-op */
        }
      })
      .catch(() => {
        try {
          sendResponse({ id: null });
        } catch {
          /* no-op */
        }
      });
    return true; // 非同期 sendResponse
  }
  void doDevReloadGo();
  return undefined;
});

// 2026-10-26: VOICEVOX の声を少しずつ中継する(会場モードの content script 用・/streaming_synthesis)。
//   sendMessage は1往復で丸ごとしか返せないので、ポートで届いた分ずつ送る。宛先は VOICEVOX だけ。
chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'NLS_VOICEVOX_STREAM') return;
  if (!port.sender || port.sender.id !== chrome.runtime.id) {
    try { port.disconnect(); } catch { /* no-op */ }
    return;
  }
  const controller = new AbortController();
  let closed = false;
  const send = (m) => {
    if (closed) return;
    try { port.postMessage(m); } catch { closed = true; controller.abort(); }
  };
  port.onDisconnect.addListener(() => { closed = true; controller.abort(); });
  port.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'start') return;
    let targetUrl;
    try { targetUrl = new URL(String(msg.url || '')); } catch { send({ type: 'error', error: 'Invalid URL' }); return; }
    if (!(targetUrl.hostname === '127.0.0.1' && targetUrl.port === '50021' && targetUrl.pathname === '/streaming_synthesis')) {
      send({ type: 'error', error: 'URL not allowed' });
      return;
    }
    const init = { ...(msg.init || {}), signal: controller.signal };
    fetch(targetUrl.toString(), init)
      .then(async (res) => {
        send({ type: 'head', ok: res.ok, status: res.status });
        if (!res.ok || !res.body) { send({ type: 'end' }); return; }
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done || closed) break;
          send({ type: 'chunk', data: Array.from(value) });
        }
        send({ type: 'end' });
      })
      .catch((err) => send({ type: 'error', error: String(err && err.message || err) }));
  });
});

// v0.1.1781: 会場とコメビュで VOICEVOX の使用中を分け合う(src/lib/voiceEngineActivity.js)。
//   裏の声読み込みは「どちらのページも静か」な時だけ始める。SW が落ちて値が消えても「静か」扱いで止まらない。
let voiceEngineLastActivityAt = 0;
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== 'NLS_VOICE_ENGINE_ACTIVITY' && msg.type !== 'NLS_VOICE_ENGINE_QUIET')) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) return undefined;
  if (msg.type === 'NLS_VOICE_ENGINE_ACTIVITY') voiceEngineLastActivityAt = Date.now();
  sendResponse({ quietMs: voiceEngineLastActivityAt > 0 ? Date.now() - voiceEngineLastActivityAt : 1e9 });
  return false;
});

// v0.1.1794: 同じ配信を会場とコメビュの両方で開いた時、読み上げるのは片方だけ(src/lib/voiceReaderLease.js と同じ規則)。
//   配信ごとに「いま読んでいるページ」を1つ持つ。合図が 6秒途切れたら、もう片方が引き継ぐ。
//   SW が落ちて表が消えても、次の名乗りから作り直す(どちらも読める状態から始まる)。
const voiceReaderByLive = new Map();
const VOICE_READER_LEASE_TTL_MS = 6000;
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== 'NLS_VOICE_READER_CLAIM' && msg.type !== 'NLS_VOICE_READER_RELEASE')) return undefined;
  if (!sender || sender.id !== chrome.runtime.id) return undefined;
  const holder = String(msg.holder || '');
  if (msg.type === 'NLS_VOICE_READER_RELEASE') {
    for (const [lv, cur] of voiceReaderByLive) if (cur.holder === holder) voiceReaderByLive.delete(lv);
    sendResponse({ ok: true });
    return false;
  }
  const lv = String(msg.liveId || '').trim().toLowerCase();
  const now = Date.now();
  const cur = voiceReaderByLive.get(lv);
  let granted = true;
  // 2026-11-25: 見えている会場・コメビュ(prio 1)は、閉じた会場(prio 0・声だけ)から読み手を引き継ぐ(同じ優先度は先着)。
  const prio = Number(msg.prio) > 0 ? 1 : 0;
  if (lv && holder) {
    if (!cur || cur.holder === holder || now - cur.at > VOICE_READER_LEASE_TTL_MS || prio > (Number(cur.prio) || 0)) voiceReaderByLive.set(lv, { holder, at: now, prio });
    else granted = false;
  }
  sendResponse({ granted });
  return false;
});

// v0.1.2037: 読み上げ OFF で、content script 経由の合成 fetch を止める(signal は sendMessage で運べない)。
const voicevoxProxyInflight = new Map();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'NLS_FETCH_PROXY_ABORT') return undefined;
  if (!sender || sender.id !== chrome.runtime.id) return undefined;
  const ctl = voicevoxProxyInflight.get(String(msg.id || ''));
  if (ctl) {
    try { ctl.abort(); } catch { /* no-op */ }
  }
  sendResponse({ ok: true });
  return false;
});

// v0.1.723: Proxy fetch for VOICEVOX to bypass CSP/mixed-content in content scripts
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'NLS_FETCH_PROXY') return undefined;
  // セキュリティ: 自拡張のみ許可(他の onMessage handler と同じガード)
  if (!sender || sender.id !== chrome.runtime.id) return undefined;
  // SSRF 防止: VOICEVOX ローカルホスト(host_permissions に列挙済み)のみ通す
  let targetUrl;
  try {
    targetUrl = new URL(String(msg.url || ''));
  } catch {
    sendResponse({ error: 'Invalid URL' });
    return true;
  }
  const allowed =
    (targetUrl.hostname === '127.0.0.1' && targetUrl.port === '50021') ||
    (targetUrl.hostname === '127.0.0.1' && targetUrl.port === '3456') ||
    (targetUrl.hostname === 'localhost' && targetUrl.port === '3456');
  if (!allowed) {
    sendResponse({ error: 'URL not allowed' });
    return true;
  }
  const controller = new AbortController();
  const proxyId = String(msg.id || '');
  if (proxyId) voicevoxProxyInflight.set(proxyId, controller);
  const init = { ...(msg.init || {}), signal: controller.signal };
  fetch(msg.url, init)
    .finally(() => { if (proxyId) voicevoxProxyInflight.delete(proxyId); })
    .then(res => {
      if (msg.wantBuffer) {
        return res.arrayBuffer().then(buf => ({
          ok: res.ok,
          status: res.status,
          buffer: Array.from(new Uint8Array(buf))
        }));
      } else {
        return res.text().then(text => ({
          ok: res.ok,
          status: res.status,
          text
        }));
      }
    })
    .then(data => sendResponse(data))
    .catch(err => sendResponse({ error: err.message }));
  return true; // async
});

