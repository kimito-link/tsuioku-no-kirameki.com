/**
 * IndexedDB の行と chrome.storage の行を1本にする(読むだけ・保存は書き換えない)。
 *
 * 記録の書き先は 2026-06-01 から常に chrome.storage(content の FORCE_DISABLE_COMMENT_IDB_PATH)。
 *   昔 IndexedDB を使った配信には IndexedDB の行が残るので、どちらか片方だけを読むと
 *   「IndexedDB にしか無い行(移行後〜2026-06-01)」か「その後の chrome.storage の行」が落ちる。
 *
 * 決まり(extension/background.js の自動バックアップもこれを使う。background.js は ESM を読めない手書きの SW なので
 *   comment-merge-sw-entry.js の束を importScripts で読む。2026-12-28 まで写しを持っていて、同じコメントの決め方が遅れていた):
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
 * ■ 同じ行の鍵を作り直さない(2026-12-25)
 *   横の欄は新しいチャンクが来るたび(読み足し)・コメビュは読み直すたびに、ここを全部の行で呼ぶ。
 *   21万行(IndexedDB 12万・chrome.storage 15万・重なり6万)で1回約0.6秒かかり、その大半が全行の鍵づくりだった
 *   (chrome.storage の行は2回作っていた)。IndexedDB の行と使い回す行は前と同じ物なので、行ごとに鍵を覚えておき、
 *   鍵を決める項目(commentRecord.js の DEDUPE_KEY_FIELDS)が前と同じ値のときだけ使い回す。
 *   行を書き換えられても項目を比べるので結果は同じ。行が消えれば覚えも消える(WeakMap)。
 *
 * @module mergeCommentDbRowsWithLocal
 */

import { DEDUPE_KEY_FIELDS, buildDedupeKey } from './commentRecord.js';

/**
 * @typedef {{ id: number, dbKeys: Map<string, number>, keys: string[], firstPos: number[], lid: string }} DbSide
 *   id: 作るたびに変わる番号 / dbKeys: 鍵 → その鍵の IndexedDB の最初の行の位置 / keys: 各行の鍵(行でないものは空文字) / firstPos: 同じ鍵の2行目以降を除いた位置
 * @typedef {{ lid: string, vals: unknown[], key: string, sideId: number, pos: number }} KeyMemo
 *   vals: 鍵を作ったときの DEDUPE_KEY_FIELDS の値(同じ順)
 *   sideId・pos: どの DbSide(id)で、同じ鍵の IndexedDB の行がどこにあったか(無ければ -1)。DbSide そのものは持たない(古い並びを残さない)
 */

/**
 * 行 → 前に作った鍵と、そのときの鍵を決める項目の値。
 * @type {WeakMap<object, KeyMemo>}
 */
const keyMemo = new WeakMap();

/**
 * 鍵を作ったときと、鍵を決める項目の値が同じか。
 * @param {unknown[]} vals
 * @param {any} r
 */
function sameKeyInputs(vals, r) {
  for (let i = 0; i < DEDUPE_KEY_FIELDS.length; i += 1) if (!Object.is(vals[i], r[DEDUPE_KEY_FIELDS[i]])) return false;
  return true;
}

/**
 * IndexedDB の形(arrivalCapture 無し)での同じコメントの鍵の覚え。項目が前と同じなら前の覚えを使う。
 * @param {string} lid
 * @param {any} r
 * @returns {KeyMemo}
 */
function keyMemoOf(lid, r) {
  const m = keyMemo.get(r);
  if (m && m.lid === lid && sameKeyInputs(m.vals, r)) return m;
  // IndexedDB は arrivalCapture を保存しない(commentDb.js normalizeDbRecord)。両方の行を IndexedDB の形で比べる。
  const key = buildDedupeKey(lid, { ...r, arrivalCapture: undefined });
  /** @type {KeyMemo} */
  const next = { lid, vals: DEDUPE_KEY_FIELDS.map((f) => r[f]), key, sideId: 0, pos: -1 };
  keyMemo.set(r, next);
  return next;
}

/**
 * IndexedDB の行の並び → DbSide。昔の配信の IndexedDB はもう書かれないので、呼び出し側は同じ配列を使い回す
 *   (横の欄の memo.db・コメビュの dbCache)。
 * @type {WeakMap<unknown[], DbSide>}
 */
const dbSideMemo = new WeakMap();
let lastDbSideId = 0;

/**
 * IndexedDB の行の鍵と、同じ鍵の2行目以降を除いた位置。前と同じ配列で全行の鍵が前と同じなら前のものを使う。
 * @param {string} lid
 * @param {unknown[]} db
 * @returns {DbSide}
 */
function dbSideOf(lid, db) {
  /** @type {string[]} */
  const keys = new Array(db.length);
  for (let i = 0; i < db.length; i += 1) {
    const r = db[i];
    keys[i] = r && typeof r === 'object' ? keyMemoOf(lid, r).key : ''; // 鍵は空にならない(必ず「|」を含む)
  }
  const prev = dbSideMemo.get(db);
  if (prev && prev.lid === lid && prev.keys.length === keys.length && prev.keys.every((k, i) => k === keys[i])) return prev;
  /** @type {number[]} */
  const firstPos = [];
  /** @type {Map<string, number>} */
  const dbKeys = new Map();
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (!k || dbKeys.has(k)) continue;
    dbKeys.set(k, i);
    firstPos.push(i);
  }
  /** @type {DbSide} */
  const side = { id: (lastDbSideId += 1), lid, keys, firstPos, dbKeys };
  dbSideMemo.set(db, side);
  return side;
}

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
  const side = dbSideOf(lid, db);
  // 同じコメントの chrome.storage の行は、IndexedDB の鍵ごとに最初の1行(IndexedDB の位置で持つ)。IndexedDB に無い鍵の行は後ろへ足す。
  /** @type {unknown[]} */
  const localAt = new Array(db.length);
  /** @type {boolean[]} */
  const inDb = new Array(local.length);
  for (let i = 0; i < local.length; i += 1) {
    const r = local[i];
    if (!r || typeof r !== 'object') {
      inDb[i] = false;
      continue;
    }
    const m = keyMemoOf(lid, r);
    if (m.sideId !== side.id) {
      m.sideId = side.id;
      const p = side.dbKeys.get(m.key);
      m.pos = p === undefined ? -1 : p;
    }
    const pos = m.pos;
    inDb[i] = pos >= 0;
    if (pos >= 0 && localAt[pos] === undefined) localAt[pos] = r;
  }
  /** @type {unknown[]} */
  const out = [];
  for (const pos of side.firstPos) {
    const lr = localAt[pos];
    out.push(lr !== undefined ? fillFromDb(lr, db[pos]) : db[pos]);
  }
  for (let i = 0; i < local.length; i += 1) {
    const r = local[i];
    if (!r || typeof r !== 'object' || inDb[i]) continue;
    out.push(r);
  }
  return out;
}
