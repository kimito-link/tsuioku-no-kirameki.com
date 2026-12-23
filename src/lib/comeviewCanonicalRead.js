/**
 * コメビュ(comeview-entry.js)の本体の読み。IndexedDB の行と chrome.storage の行(チャンク/本体)を
 *   POP と同じ決まり(lib/mergeCommentDbRowsWithLocal.js)で1本にし、テールを足して
 *   「新しい側 recent 件の行 + 全部の件数」を返す(読むだけ・保存は書き換えない)。
 *
 * 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
 *   以前のコメビュは IndexedDB に1行でもあるとチャンクを読まず、昔 IndexedDB を使った配信では
 *   古い行と古い件数だけを出していた。
 *
 * 読み方:
 *   - IndexedDB が空 → chrome.storage(+テール)だけ(今まで通り)。
 *   - IndexedDB だけ(chrome.storage が空) → IndexedDB は新しい側 recent 件だけ読み、件数は数えるだけ(今まで通り)。
 *   - 両方にある → 重なりが分からないので IndexedDB を全部読んで重ねる。昔の配信の IndexedDB は
 *     もう書かれないので、件数と一番新しい行が同じあいだは前に読んだ行を使い回す(cache)。
 *     行は重ねたあとの新しい側 recent 件・件数は重ねたあとの1件ずつの数。
 *
 * I/O(IndexedDB を開く・chrome.storage を読む)は呼び出し側が deps で渡す。ここは重ね方だけ。
 *
 * @module comeviewCanonicalRead
 */

import { combineCanonicalComeviewRows } from './comeviewRows.js';
import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';

/**
 * @typedef {{
 *   readDbRecentWithCount: (n: number) => Promise<{ rows: unknown[], total: number }>,
 *   readDbAll: () => Promise<unknown[]|null>,
 *   readLocalRows: () => Promise<unknown[]>,
 *   readTail: () => Promise<unknown[]>,
 *   dbCache?: { key: string, rows: unknown[] }
 * }} ComeviewCanonicalReadDeps
 */

/**
 * IndexedDB の全件を読んだときの印(配信・件数・一番新しい行の id)。同じなら読み直さない。
 * @param {string} lv
 * @param {{ rows: unknown[], total: number }} recent
 */
function dbSnapshotKey(lv, recent) {
  const last = /** @type {any} */ (recent.rows[recent.rows.length - 1]);
  return `${String(lv || '').trim().toLowerCase()}|${recent.total}|${last && last.id != null ? String(last.id) : ''}`;
}

/**
 * @param {string} lv
 * @param {{ rows: unknown[], total: number }} recent
 * @param {ComeviewCanonicalReadDeps} deps
 * @returns {Promise<unknown[]>}
 */
async function readDbAllCached(lv, recent, deps) {
  const key = dbSnapshotKey(lv, recent);
  const cache = deps.dbCache;
  if (cache && cache.key === key) return cache.rows;
  const all = await deps.readDbAll();
  const rows = Array.isArray(all) ? all : [];
  if (cache) {
    cache.key = key;
    cache.rows = rows;
  }
  return rows;
}

/**
 * @param {string} lv
 * @param {number} recent 0 なら全件
 * @param {ComeviewCanonicalReadDeps} deps
 * @returns {Promise<{ rows: unknown[], total: number }>}
 */
export async function readComeviewCanonicalRows(lv, recent, deps) {
  const want = recent > 0 ? Math.floor(recent) : 0;
  /** @type {{ rows: unknown[], total: number }} */
  let db = { rows: [], total: 0 };
  try {
    const res = await deps.readDbRecentWithCount(want || 1);
    if (res && Array.isArray(res.rows) && res.rows.length) db = { rows: res.rows, total: Math.max(res.total, res.rows.length) };
  } catch {
    /* IndexedDB が読めなければ chrome.storage だけ */
  }
  /** @type {unknown[]} */
  let local = [];
  try {
    const rows = await deps.readLocalRows();
    local = Array.isArray(rows) ? rows : [];
  } catch {
    local = [];
  }
  /** @type {unknown[]} */
  let base = local;
  /** IndexedDB にあって読まなかった(古い側の)行数 */
  let unreadDbRows = 0;
  if (db.total > 0) {
    if (want > 0 && !local.length) {
      base = db.rows;
      unreadDbRows = Math.max(0, db.total - db.rows.length);
    } else {
      try {
        base = mergeCommentDbRowsWithLocal(lv, await readDbAllCached(lv, db, deps), local);
      } catch {
        base = local.length ? local : db.rows;
        if (!local.length) unreadDbRows = Math.max(0, db.total - db.rows.length);
      }
    }
  }
  let rows = base;
  try {
    rows = combineCanonicalComeviewRows(base, await deps.readTail());
  } catch {
    /* テールは任意 */
  }
  const total = rows.length + unreadDbRows;
  // 両方を重ねたときも、渡す行は新しい側 recent 件(IndexedDB だけのときと同じ量)
  if (want > 0 && db.total > 0 && local.length && rows.length > want) rows = rows.slice(rows.length - want);
  return { rows, total };
}
