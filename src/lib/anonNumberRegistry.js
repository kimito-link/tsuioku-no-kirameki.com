/**
 * 匿名番号の台帳を「この画面の中で」引ける形に持つ置き場(I/O なし)。
 *   読み込み・更新の受け取りは src/extension/anonNumberClient.js が chrome.storage から行い、ここへ渡す。
 *   表示名の正本 nicoUserPage.js#anonymousDisplayLabel がここを引く(台帳に無い人は予備のハッシュ番号)。
 */
import { anonIdsAfter, anonNumberMapFromLedger, isLedgerAnonId, normalizeAnonNumberLiveId } from './anonNumberLedger.js';

/** @type {Map<string, Map<string, number>>} lv → (ID → 番号) */
const byLive = new Map();
/** @type {Map<string, number>} 全放送をまとめた ID → 番号(同じ ID が2放送にあれば後から入れた方) */
let merged = new Map();
/** @type {Set<(addedIds: ReadonlySet<string>) => void>} */
const listeners = new Set();

/** @param {ReadonlySet<string>} addedIds 新しく番号が付いた ID(画面はその人の札だけ書き直す) */
function rebuild(addedIds) {
  /** @type {Map<string, number>} */
  const next = new Map();
  for (const map of byLive.values()) {
    for (const [id, n] of map) next.set(id, n);
  }
  merged = next;
  notify(addedIds);
}

/** @param {ReadonlySet<string>} addedIds */
function notify(addedIds) {
  for (const cb of listeners) {
    try {
      cb(addedIds);
    } catch {
      /* 1つの画面の失敗で他を止めない */
    }
  }
}

/**
 * @param {unknown} liveId
 * @param {unknown} rawLedger
 */
export function setAnonNumberLedger(liveId, rawLedger) {
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid) return;
  const map = anonNumberMapFromLedger(rawLedger);
  const prev = byLive.get(lid);
  if (prev && prev.size === map.size) return; // 追記だけの台帳なので人数が同じなら中身も同じ
  byLive.delete(lid);
  byLive.set(lid, map);
  // 台帳は追記だけ=前より後ろの番号が新しく付いた人。前が無ければ全員。
  const prevSize = prev ? prev.size : 0;
  /** @type {Set<string>} */
  const added = new Set();
  for (const [id, n] of map) if (n > prevSize) added.add(id);
  rebuild(added);
}

/**
 * 新しい人の分だけを足す(台帳を読み直さない)。
 * @param {unknown} liveId
 * @param {unknown} rawNew
 * @returns {boolean} false = 間が抜けていて足せない(呼び手が台帳から読み直す)
 */
export function extendAnonNumberLedger(liveId, rawNew) {
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid) return true;
  const map = byLive.get(lid) || new Map();
  const ids = anonIdsAfter(rawNew, map.size);
  if (!ids) return false;
  /** @type {Set<string>} */
  const added = new Set();
  for (const id of ids) {
    if (!isLedgerAnonId(id) || map.has(id)) continue;
    map.set(id, map.size + 1);
    merged.set(id, map.size);
    added.add(id);
  }
  if (!added.size) return true;
  byLive.set(lid, map);
  notify(added);
  return true;
}

/** @param {unknown} liveId */
export function dropAnonNumberLedger(liveId) {
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid || !byLive.has(lid)) return;
  byLive.delete(lid);
  rebuild(new Set());
}

/** @returns {string[]} 今持っている lv */
export function heldAnonNumberLiveIds() {
  return [...byLive.keys()];
}

/**
 * @param {unknown} anonId
 * @returns {number} 台帳の番号(1〜)。無ければ 0
 */
export function lookupAnonNumber(anonId) {
  if (!merged.size) return 0;
  const key = String(anonId == null ? '' : anonId).trim();
  return merged.get(key) || 0;
}

/**
 * 台帳が変わったら呼ぶ(画面の名前を描き直すため)。新しく番号が付いた ID を渡すので、
 *   画面はその人の札だけ書き直せばよい(全部の行を作り直さない=遅い PC でも軽い)。
 * @param {(addedIds: ReadonlySet<string>) => void} cb
 * @returns {() => void} 解除
 */
export function onAnonNumbersChanged(cb) {
  if (typeof cb !== 'function') return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** テスト用: 空に戻す。 */
export function resetAnonNumberRegistryForTest() {
  byLive.clear();
  merged = new Map();
  listeners.clear();
}
