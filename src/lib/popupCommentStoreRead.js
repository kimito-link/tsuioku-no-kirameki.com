/**
 * 【層】L0 判定層(I/O は readLocal・readDbAll・getMany の注入だけ)
 * 【この箱に入るもの】横の欄(popup-entry.js の refresh)が、配信の記録をどの保存先から読むかの決め方と、全件読み・読み足し
 * 【この箱に入らないもの】重ね方そのもの(mergeCommentDbRowsWithLocal.js)・チャンクの読み足し(commentChunkTopUp.js)・使い回してよいかの判定(heavyChunkReadReuse.js)
 * 【書けるstorageキー】なし(読むだけ・保存した記録は書き換えない)
 *
 * ■ なぜ要るか(2026-12-23)
 *   記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
 *   横の欄は「nls_cdb_summary_<lv> があれば IndexedDB が正本」として IndexedDB だけを読んでいたので、昔 IndexedDB を
 *   使った配信をもう一度記録すると、一覧は IndexedDB の古い行(+テール)だけになり、今の記録(チャンク)が出なかった。
 *   件数・使い回しの印も IndexedDB の件数(もう増えない)のままで、新しい行を読み足す合図にならなかった。
 *
 * ■ 決まり
 *   - チャンクの印(nls_cchunk_index_<lv>)が無く、IndexedDB の集計だけがある → 今まで通り IndexedDB だけ(idbMode)。
 *     件数・直近の行も IndexedDB の集計を使う(この場合だけ集計が正しい)。
 *   - チャンクの印がある → 記録は chrome.storage にある。使い回しの印はチャンクの件数(増える)。
 *     IndexedDB の集計もあれば(dbAlongside)、全件読みは両方を共有の決まり(mergeCommentDbRowsWithLocal.js)で重ねる。
 *     読み足しは chrome.storage の行だけに今まで通りのチャンクの読み足しをして、IndexedDB の行と重ね直す
 *     (重ねた行の数はチャンクの件数より多いので、そのまま数で比べると読み足さない)。
 *   - 使い回す行が前の全件読みの結果でない(開き直したときの写しなど)ときは、両方を読み直す。
 *
 * @module popupCommentStoreRead
 */
import { isChunkIndex } from './commentChunkStore.js';
import { extendRowsWithNewerChunks } from './commentChunkTopUp.js';
import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';
import { countRecordRows } from './ndgrSameNoUpgrade.js';

/**
 * @typedef {{ v: number, liveId: string, total: number, updatedAt?: number, recent: Array<Record<string, unknown>> }} CdbSummary
 */

/**
 * 横の欄の記録の読み方を決める。
 * @param {string} lv
 * @param {unknown} cdbSummaryRaw nls_cdb_summary_<lv> の値
 * @param {unknown} chunkIndexRaw nls_cchunk_index_<lv> の値
 * @returns {{
 *   commentsChunked: boolean,
 *   cdbSummary: CdbSummary|null,
 *   idbMode: boolean,
 *   dbAlongside: boolean,
 *   idbTotal: number,
 *   currentChunkTotal: number|null
 * }} idbTotal: IndexedDB の集計の件数(集計が無ければ 0)
 */
export function resolvePopupCommentStore(lv, cdbSummaryRaw, chunkIndexRaw) {
  const lid = String(lv || '').trim().toLowerCase();
  const commentsChunked = isChunkIndex(chunkIndexRaw, lid);
  const s = /** @type {any} */ (cdbSummaryRaw);
  const cdbSummary =
    s && typeof s === 'object' && Number(s.v) === 1 && String(s.liveId || '').trim().toLowerCase() === lid && Number.isFinite(Number(s.total))
      ? /** @type {CdbSummary} */ (s)
      : null;
  const idbMode = !!cdbSummary && !commentsChunked;
  const idbTotal = cdbSummary ? Math.max(0, Number(cdbSummary.total) || 0) : 0;
  return {
    commentsChunked,
    cdbSummary,
    idbMode,
    dbAlongside: !!cdbSummary && commentsChunked,
    idbTotal,
    currentChunkTotal: idbMode
      ? idbTotal
      : commentsChunked
      ? Math.max(0, Number(/** @type {any} */ (chunkIndexRaw).total) || 0)
      : null
  };
}

/**
 * 全件が来る前に使う件数と直近の行(軽い集計)。IndexedDB の集計は IndexedDB だけの配信でしか今を表さない。
 *   両方ある配信の件数は IndexedDB の件数・chrome.storage の集計・重ねた行の数の大きい方(重ねた行は1件ずつ数えた本当の数)。
 *   直近の行は後から書かれた方の集計(updatedAt・IndexedDB の集計は 2026-06-01 から書かれない)。
 * @param {{
 *   idbMode: boolean,
 *   dbAlongside: boolean,
 *   cdbSummary: CdbSummary|null,
 *   commentSummary: { recordedCount: number, recent: unknown[], updatedAt?: number }|null,
 *   mergedCount: number|null
 * }} args
 * @returns {{ recordedCount: number|null, recent: unknown[] }}
 */
export function popupStoreSummary(args) {
  const { idbMode, dbAlongside, cdbSummary, commentSummary, mergedCount } = args;
  const cdbTotal = cdbSummary ? Math.max(0, Number(cdbSummary.total) || 0) : 0;
  const csTotal = commentSummary ? Math.max(0, Number(commentSummary.recordedCount) || 0) : null;
  if (idbMode && cdbSummary) return { recordedCount: cdbTotal, recent: cdbSummary.recent };
  if (!dbAlongside || !cdbSummary) return { recordedCount: csTotal, recent: commentSummary ? commentSummary.recent : [] };
  const recent =
    commentSummary && (Number(commentSummary.updatedAt) || 0) >= (Number(cdbSummary.updatedAt) || 0) ? commentSummary.recent : cdbSummary.recent;
  return { recordedCount: Math.max(cdbTotal, csTotal || 0, Number(mergedCount) || 0), recent: Array.isArray(recent) ? recent : [] };
}

/**
 * 横の欄の全件読みと読み足し。両方ある配信では、前に読んだ IndexedDB の行と chrome.storage の行を覚えておく。
 */
export function createPopupHeavyCommentRead() {
  /** @type {{ key: string, db: unknown[], local: unknown[], merged: unknown[]|null, count: number }} */
  let memo = { key: '', db: [], local: [], merged: null, count: 0 };
  /** @param {string} lv @param {unknown} idbTotal */
  const keyOf = (lv, idbTotal) => `${String(lv || '').trim().toLowerCase()}|${Number(idbTotal) || 0}`;

  /**
   * @param {string} lv
   * @param {{
   *   idbMode: boolean,
   *   dbAlongside: boolean,
   *   idbTotal: number,
   *   readLocal: () => Promise<unknown>,
   *   readDbAll: (lv: string) => Promise<unknown[]|null>
   * }} o readLocal: chrome.storage の行(チャンク/本体・readChunkedComments の rows) / readDbAll: IndexedDB の全件(無ければ null)
   * @returns {Promise<unknown[]|null>} 読めなければ null
   */
  async function readAll(lv, o) {
    if (o.idbMode) {
      try {
        const rows = await o.readDbAll(lv);
        return Array.isArray(rows) ? rows : [];
      } catch {
        return null;
      }
    }
    try {
      const rows = await o.readLocal();
      const local = Array.isArray(rows) ? rows : [];
      if (!o.dbAlongside) return local;
      /** @type {unknown} */
      let db = null;
      try {
        db = await o.readDbAll(lv);
      } catch {
        db = null; // IndexedDB が読めなければ chrome.storage だけ
      }
      const dbRows = Array.isArray(db) ? db : [];
      const merged = mergeCommentDbRowsWithLocal(lv, dbRows, local);
      memo = { key: keyOf(lv, o.idbTotal), db: dbRows, local, merged, count: countRecordRows(merged) };
      return merged;
    } catch {
      return null;
    }
  }

  /**
   * 使い回す全件(rows)に、チャンクへ畳まれた新しい行を読み足す。
   * @param {string} lv
   * @param {unknown[]|null} rows
   * @param {{
   *   dbAlongside: boolean,
   *   idbTotal: number,
   *   total: number|null,
   *   getMany: (keys: string[]) => Promise<Record<string, unknown>>,
   *   readAll: () => Promise<unknown[]|null>
   * }} o readAll: 両方を読み直すときの全件読み(横の欄の一本化された読み)
   * @returns {Promise<unknown[]|null>}
   */
  async function topUp(lv, rows, o) {
    if (!o.dbAlongside) return extendRowsWithNewerChunks(lv, rows, o.total, o.getMany);
    if (!Array.isArray(rows) || !rows.length) return rows;
    const m = memo;
    if (m.key !== keyOf(lv, o.idbTotal) || m.merged !== rows) return o.readAll();
    const local = await extendRowsWithNewerChunks(lv, m.local, o.total, o.getMany);
    if (local === m.local) return rows;
    const merged = mergeCommentDbRowsWithLocal(lv, m.db, local);
    memo = { key: m.key, db: m.db, local, merged, count: countRecordRows(merged) };
    return merged;
  }

  /**
   * 前に重ねた行の数(1件ずつ)。両方ある配信で、まだ読んでいなければ null。
   * @param {string} lv
   * @param {number} idbTotal
   */
  function mergedCount(lv, idbTotal) {
    return memo.merged && memo.key === keyOf(lv, idbTotal) ? memo.count : null;
  }

  return { readAll, topUp, mergedCount };
}
