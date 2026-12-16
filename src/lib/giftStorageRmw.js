import { STORAGE_OP_TIMED_OUT, runStorageOpWithTimeout } from './storageOpTimeout.js';
import { appendGiftEventsArchive, giftEventsArchiveKeyForEventsKey } from './giftEventsArchive.js';
import { appendGiftUsersArchive, giftUsersArchiveKeyForUsersKey } from './giftUsersArchive.js';

/** あふれた分の置き場: 鍵ごとに置き場の鍵と足し方(個別ギフト 500 件・送り主一覧 2,000 人)。 */
const ARCHIVES = [
  { keyFor: giftEventsArchiveKeyForEventsKey, append: appendGiftEventsArchive },
  { keyFor: giftUsersArchiveKeyForUsersKey, append: appendGiftUsersArchive }
];

/** 読み込みが timeout したときに読み直すまでの待ち(ms)。長さ = 読み直す回数。 */
export const GIFT_READ_RETRY_DELAYS_MS = Object.freeze([1000, 3000]);

/**
 * ギフトの storage 更新(get→merge→set)を有界化する共通ヘルパー(content-entry から移設)。
 *
 * v0.1.786 の真因: ギフトの read-modify-write は3経路(コメント由来 nls_gift_events / NDGR
 *   nls_gift_events / NDGR nls_gift_users)とも生の chrome.storage.local.get/set で、共有 storage が
 *   stall すると await が永久 pending 化してスロットを握り続け、記録 persist / 会場 / status を巻き込んで
 *   止めていた。get と set の両方を runStorageOpWithTimeout で有界化し、timeout したら静かに諦める
 *   (ギフトは記録本体より優先度が低い・次のギフトで再試行される)。
 *
 * 2026-12-16: 読み込み(get)の timeout だけは諦めずに読み直す。get が間に合わなければ merge も set も
 *   していない=そのギフトはどこにも書かれていない。「次のギフトで再試行される」は誤りで、次のギフトは
 *   自分の分しか足さないので、詰まった数秒に届いたギフトが記録から跡形もなく消えていた。
 *   読み直しは readRetryDelaysMs の回数だけ(既定 2 回)。それでも読めなければ onError に知らせる
 *   (ポップアップの「保存に失敗しました」に出る)。set の timeout は従来どおり静かに諦める
 *   (chrome.storage の set は timeout しても取り消されず、たいてい後で書かれる。やり直すと二重になり得る)。
 *
 * 同じキーへの更新は1本の Promise 列で順番に流す: NDGR の構造化ギフトとコメント本文のギフトは同じ
 *   nls_gift_events_<lv> を更新し、コメント1バッチに複数ギフトがあるとその数だけ同時に走る。順番が
 *   無いと全員が同じ古い配列を読み、最後に set した1件以外が上書きで消えていた。前の更新が timeout・
 *   失敗しても列は止めない(各段は有界化済みなので列が永久に詰まることもない)。
 *
 * 2026-12-16: 個別ギフト(nls_gift_events_<lv>)の 500 件からあふれた古い分(mergeFn の overflow)は、
 *   置き場(nls_giftev_old_<lv>・giftEventsArchive.js)へ移して同じ set で書く(以前は黙って捨てていた)。
 *   置き場が読めなければ新しい側を削らずに書く(次にあふれたとき、まとめて移す)。
 *   送り主一覧(nls_gift_users_<lv>)の 2,000 人からあふれた古い人も同じく置き場(nls_giftusr_old_<lv>・
 *   giftUsersArchive.js)へ移す。
 *
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   timeoutMs: number,
 *   readRetryDelaysMs?: number[]
 * }} deps
 * @returns {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }, onError?: (err: unknown) => void) => Promise<void>}
 */
export function createGiftStorageRmw(deps) {
  /** @type {Map<string, Promise<void>>} キーごとの列の末尾 */
  const tails = new Map();
  const retryDelays = Array.isArray(deps.readRetryDelaysMs) ? deps.readRetryDelaysMs : GIFT_READ_RETRY_DELAYS_MS;

  /** @param {string} storageKey @returns {Promise<Record<string, unknown>>} */
  const readWithRetry = async (storageKey) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await runStorageOpWithTimeout(() => deps.get(storageKey), deps.timeoutMs);
      } catch (err) {
        if (err !== STORAGE_OP_TIMED_OUT) throw err;
        if (attempt >= retryDelays.length) {
          throw new Error(`ギフトの記録を読み込めず保存できませんでした(${attempt + 1}回とも時間切れ)`);
        }
        const wait = Math.max(0, Number(retryDelays[attempt]) || 0);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };

  /**
   * あふれた分を置き場へ足した書き込みを作る。置き場が読めなければ新しい側を削らない(捨てない)。
   * @param {string} storageKey @param {any[]} next @param {any[]|undefined} overflow
   * @returns {Promise<Record<string, unknown>>}
   */
  const withArchive = async (storageKey, next, overflow) => {
    if (!Array.isArray(overflow) || !overflow.length) return { [storageKey]: next };
    const archive = ARCHIVES.find((a) => a.keyFor(storageKey));
    if (!archive) return { [storageKey]: overflow.concat(next) };
    const archiveKey = archive.keyFor(storageKey);
    try {
      const bag = await readWithRetry(archiveKey);
      return { [storageKey]: next, [archiveKey]: archive.append(bag?.[archiveKey], overflow) };
    } catch {
      return { [storageKey]: overflow.concat(next) };
    }
  };

  /** @type {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }, onError?: (err: unknown) => void) => Promise<void>} */
  const runOnce = async (storageKey, mergeFn, onError) => {
    try {
      const bag = await readWithRetry(storageKey);
      const existing = Array.isArray(bag?.[storageKey]) ? bag[storageKey] : [];
      const { next, storageTouched, overflow } = mergeFn(/** @type {any[]} */ (existing));
      if (!storageTouched) return;
      const items = await withArchive(storageKey, next, overflow);
      await runStorageOpWithTimeout(() => deps.set(items), deps.timeoutMs);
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
