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
 * 同じコメントの写しは POP と同じ決まりで1行にする(件数もまとめたあとの数)。
 *
 * I/O(IndexedDB を開く・chrome.storage を読む)は呼び出し側が deps で渡す。ここは重ね方だけ。
 *
 * @module comeviewCanonicalRead
 */

import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { createStoredCommentIndex } from './storedCommentDedupeKey.js';
import { normalizeStoredCommentEntries } from './storedCommentEntriesNormalize.js';

/** @typedef {(rows: any[]) => { next: any[] }} FoldRows 同じコメントの写しを1行にまとめる(normalizeStoredCommentEntries の形) */

/**
 * 記録の行を、POP の一覧と同じ決まり(storedCommentDedupeKey.js)で1コメント1行にする。
 * @param {unknown} rows
 * @param {FoldRows} [fold]
 * @returns {any[]}
 */
export function foldStoredCommentRows(rows, fold = normalizeStoredCommentEntries) {
  const list = Array.isArray(rows) ? rows : [];
  const broken = list.some((r) => !r || typeof r !== 'object');
  return fold(broken ? list.filter((r) => r && typeof r === 'object') : list).next;
}

/**
 * 本体(チャンク)にテールを足す。コメビュと会場の発言パネルが使う。
 *   以前は番号だけで重なりを見ていたので、番号の無いコメントが本体とテールの両方にあると2行出ていた(POP は1行)。
 * @param {unknown} baseRows
 * @param {unknown} tailRows
 * @param {FoldRows} [fold] 大きな記録で前回の続きだけまとめる物(appliedEntriesMemo.js)を渡せる
 * @returns {any[]}
 */
export function combineCanonicalComeviewRows(baseRows, tailRows, fold) {
  return mergeTailRowsIntoDisplay(foldStoredCommentRows(baseRows, fold), foldStoredCommentRows(tailRows), { lookbackAll: true });
}

/**
 * rows のうち、known のどれとも同じコメントでない行だけ(画面に足す新着)。
 * @param {any[]} known
 * @param {any[]} rows
 * @returns {any[]}
 */
export function pickCommentRowsNotIn(known, rows) {
  return rows.length ? mergeTailRowsIntoDisplay(known, rows, { lookbackAll: true }).slice(known.length) : rows;
}

/**
 * もう数えたコメントの控え。takeNew は、控えのどれとも同じでない行だけを返し、返した行も控えに入れる。
 *   テールは本体へ移すたびに空になるので、直前のテールとだけ比べると、本体に移った行の読み直しを新着と数えてしまう。
 * @param {any[]} counted 直近の読み直しで数えた行
 */
export function createCountedCommentRows(counted) {
  /** @type {any[]} */
  const rows = [];
  const index = createStoredCommentIndex((i) => rows[i]);
  const add = (/** @type {any} */ row) => {
    index.add(row, rows.length);
    rows.push(row);
  };
  counted.forEach(add);
  return {
    /** @param {any[]} incoming @returns {any[]} */
    takeNew(incoming) {
      return incoming.filter((row) => {
        const at = index.find(row);
        if (at == null) add(row);
        else index.join(row, at);
        return at == null;
      });
    }
  };
}

/** 読み直しを早める最小の遅れ(件) */
const FAR_BEHIND_MIN_ROWS = 100;

/**
 * 記録の本体が、一覧に入れた分よりずっと先へ進んだか。過去のコメントはまとめて本体へ直に入り、テールの新着には出てこない。
 *   遅れの線を件数の1割にするので、大きな記録ほど読み直しの間があく(遅い PC で続けて読み直さない)。
 * @param {{ savedNow: number, savedAtRead: number, addedSinceRead: number, shown: number }} counts
 */
export function isFarBehindSavedRows({ savedNow, savedAtRead, addedSinceRead, shown }) {
  return savedNow - savedAtRead - addedSinceRead >= Math.max(FAR_BEHIND_MIN_ROWS, shown / 10);
}

/**
 * @typedef {{
 *   readDbRecentWithCount: (n: number) => Promise<{ rows: unknown[], total: number }>,
 *   readDbAll: () => Promise<unknown[]|null>,
 *   readLocalRows: () => Promise<unknown[]>,
 *   readTail: () => Promise<unknown[]>,
 *   dbCache?: { key: string, rows: unknown[] },
 *   fold?: FoldRows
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
  /** @type {unknown[]} */
  let tail = [];
  try {
    tail = await deps.readTail();
  } catch {
    /* テールは任意 */
  }
  let rows = combineCanonicalComeviewRows(base, tail, deps.fold);
  const total = rows.length + unreadDbRows;
  // 両方を重ねたときも、渡す行は新しい側 recent 件(IndexedDB だけのときと同じ量)
  if (want > 0 && db.total > 0 && local.length && rows.length > want) rows = rows.slice(rows.length - want);
  return { rows, total };
}

/**
 * 途中までしか読めなかったとき、いまの一覧と件数を残すか。
 *   全部を描けたあとは残す。まだ一部しか描けていないときも、今回の方が少なければ残す(件数が戻らない)。
 * @param {{ shown: number, shownComplete: boolean, readRows: number, total: number }} p
 *   shown=いまの件数 / readRows=今回読めた行 / total=今回の件数(テールを合わせたあと)
 */
export function keepsShownOnPartialRead({ shown, shownComplete, readRows, total }) {
  return shown > 0 && (shownComplete || !readRows || total < shown);
}

/**
 * いま出している行を、呼んだときの配信の分だけ返す関数を作る。
 *   待っているあいだに配信が替わったら、次の配信の行ではなく、替わる前に見えていた行を返す。
 * @param {() => string} getLiveId
 * @param {() => any[]} getRows
 * @returns {() => any[]}
 */
export function shownRowsOfCurrentLive(getLiveId, getRows) {
  const lv = getLiveId();
  const atStart = getRows();
  return () => (getLiveId() === lv ? getRows() : atStart);
}
