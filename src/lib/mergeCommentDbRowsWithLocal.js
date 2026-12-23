/**
 * IndexedDB の行と chrome.storage の行を1本にする(読むだけ・保存は書き換えない)。
 *
 * 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
 *   昔 IndexedDB を使った配信には IndexedDB の行が残るので、どちらか片方だけを読むと
 *   「IndexedDB にしか無い行(移行後〜2026-06-01)」か「その後の chrome.storage の行」が落ちる。
 *
 * 決まり(extension/background.js の mergeCommentDbRowsWithLocalForBackup と同じ・同じことを
 *   popupReadsBothStores.test.js が確かめる。background.js は ESM を読めない手書きの SW なので写しを持つ):
 *   - 同じコメント(buildDedupeKey が同じ)は chrome.storage の行を IndexedDB の位置に置く
 *     (IndexedDB の行は項目を絞って保存している)。chrome.storage の行に無い項目(undefined・null・空文字)だけ
 *     IndexedDB の行から足す。ある値(0・false も)は上書きしない。IndexedDB の帳簿の項目(id・dkey・liveId)は足さない。
 *     両方に人の ID があって違うときは別の人の記録なので何も足さない。
 *     2026-06-01 より後に画面から読み直した chrome.storage の行は人の ID・名前・アイコン・vpos が無いことがあり、
 *     IndexedDB の行にだけ残っている(以前のコメビュの注: 実機 lv350667621 で「チャンクは uid 無し・IDB は揃う」)。
 *   - 同じコメントかは IndexedDB に残る項目で決める(画面から読んだ印 arrivalCapture は IndexedDB に入らないので鍵に使わない)。
 *   - IndexedDB に無い chrome.storage の行は、その後ろへ元の順のまま足す。
 *   - IndexedDB が空なら chrome.storage の行をそのまま返す。
 *
 * @module mergeCommentDbRowsWithLocal
 */

import { buildDedupeKey } from './commentRecord.js';

/**
 * @param {string} liveId
 * @param {unknown} dbRows IndexedDB の行
 * @param {unknown} localRows chrome.storage の行(チャンク/本体 + テール)
 * @returns {unknown[]}
 */
export function mergeCommentDbRowsWithLocal(liveId, dbRows, localRows) {
  const lid = String(liveId || '').trim().toLowerCase();
  const db = Array.isArray(dbRows) ? dbRows : [];
  const local = Array.isArray(localRows) ? localRows : [];
  if (!db.length) return local;
  // IndexedDB は arrivalCapture を保存しない(commentDb.js normalizeDbRecord)。両方の行を IndexedDB の形で比べる。
  /** @param {any} r */
  const keyOf = (r) => buildDedupeKey(lid, { ...r, arrivalCapture: undefined });
  /**
   * chrome.storage の行を元に、無い項目だけ IndexedDB の行から足す(足すものが無ければ元の行のまま・元の行は書き換えない)。
   * @param {any} localRow
   * @param {any} dbRow
   */
  const fillFromDb = (localRow, dbRow) => {
    /** @param {unknown} v */
    const missing = (v) => v === undefined || v === null || v === '';
    // 両方に人の ID があって違うなら別の人の記録なので、名前・アイコンなどを持ち込まない。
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
