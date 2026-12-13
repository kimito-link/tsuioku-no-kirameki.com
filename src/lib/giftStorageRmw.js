import { STORAGE_OP_TIMED_OUT, runStorageOpWithTimeout } from './storageOpTimeout.js';

/**
 * ギフトの storage 更新(get→merge→set)を有界化する共通ヘルパー(content-entry から移設)。
 *
 * v0.1.786 の真因: ギフトの read-modify-write は3経路(コメント由来 nls_gift_events / NDGR
 *   nls_gift_events / NDGR nls_gift_users)とも生の chrome.storage.local.get/set で、共有 storage が
 *   stall すると await が永久 pending 化してスロットを握り続け、記録 persist / 会場 / status を巻き込んで
 *   止めていた。get と set の両方を runStorageOpWithTimeout で有界化し、timeout したら静かに諦める
 *   (ギフトは記録本体より優先度が低い・次のギフトで再試行される)。
 *
 * 同じキーへの更新は1本の Promise 列で順番に流す: NDGR の構造化ギフトとコメント本文のギフトは同じ
 *   nls_gift_events_<lv> を更新し、コメント1バッチに複数ギフトがあるとその数だけ同時に走る。順番が
 *   無いと全員が同じ古い配列を読み、最後に set した1件以外が上書きで消えていた。前の更新が timeout・
 *   失敗しても列は止めない(各段は有界化済みなので列が永久に詰まることもない)。
 *
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   timeoutMs: number
 * }} deps
 * @returns {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean }, onError?: (err: unknown) => void) => Promise<void>}
 */
export function createGiftStorageRmw(deps) {
  /** @type {Map<string, Promise<void>>} キーごとの列の末尾 */
  const tails = new Map();

  /** @type {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean }, onError?: (err: unknown) => void) => Promise<void>} */
  const runOnce = async (storageKey, mergeFn, onError) => {
    try {
      const bag = await runStorageOpWithTimeout(() => deps.get(storageKey), deps.timeoutMs);
      const existing = Array.isArray(bag?.[storageKey]) ? bag[storageKey] : [];
      const { next, storageTouched } = mergeFn(/** @type {any[]} */ (existing));
      if (!storageTouched) return;
      await runStorageOpWithTimeout(() => deps.set({ [storageKey]: next }), deps.timeoutMs);
    } catch (err) {
      if (err === STORAGE_OP_TIMED_OUT) return;
      if (typeof onError === 'function') onError(err);
    }
  };

  return function giftStorageRmw(storageKey, mergeFn, onError) {
    const prev = tails.get(storageKey) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(() => runOnce(storageKey, mergeFn, onError));
    tails.set(storageKey, run);
    void run
      .finally(() => {
        if (tails.get(storageKey) === run) tails.delete(storageKey);
      })
      .catch(() => {});
    return run;
  };
}
