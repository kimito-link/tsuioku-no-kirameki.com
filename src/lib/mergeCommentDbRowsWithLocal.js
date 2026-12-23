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
 *     (IndexedDB の行は項目を絞って保存している)。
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
  /** @param {any} r */
  const keyOf = (r) => buildDedupeKey(lid, r);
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
    out.push(localByKey.has(k) ? localByKey.get(k) : r);
  }
  for (const r of local) {
    if (!r || typeof r !== 'object') continue;
    if (dbKeys.has(keyOf(r))) continue;
    out.push(r);
  }
  return out;
}
