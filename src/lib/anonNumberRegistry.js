/**
 * 匿名番号の台帳を「この画面の中で」引ける形に持つ置き場(I/O なし)。
 *   読み込み・更新の受け取りは src/extension/anonNumberClient.js が chrome.storage から行い、ここへ渡す。
 *   表示名の正本 nicoUserPage.js#anonymousDisplayLabel がここを引く(台帳に無い人は予備のハッシュ番号)。
 */
import { anonNumberMapFromLedger, normalizeAnonNumberLiveId } from './anonNumberLedger.js';

/** @type {Map<string, Map<string, number>>} lv → (ID → 番号) */
const byLive = new Map();
/** @type {Map<string, number>} 全放送をまとめた ID → 番号(同じ ID が2放送にあれば後から入れた方) */
let merged = new Map();
/** @type {Set<() => void>} */
const listeners = new Set();

function rebuild() {
  /** @type {Map<string, number>} */
  const next = new Map();
  for (const map of byLive.values()) {
    for (const [id, n] of map) next.set(id, n);
  }
  merged = next;
  for (const cb of listeners) {
    try {
      cb();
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
  rebuild();
}

/** @param {unknown} liveId */
export function dropAnonNumberLedger(liveId) {
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid || !byLive.has(lid)) return;
  byLive.delete(lid);
  rebuild();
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
 * 台帳が変わったら呼ぶ(画面の名前を描き直すため)。
 * @param {() => void} cb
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
