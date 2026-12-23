/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】配信ごとの記録の件数の控え(足した分を足す・いつ数え直すか)
 * 【この箱に入らないもの】IndexedDB / storage / chrome.* / DOM
 * 【書けるstorageキー】なし
 *
 * knownRowTotals.js — 保存のたびに全件を数え直さないための、件数の控え。
 *   IndexedDB の数え直しは8万件で約0.35秒かかり、終わるまで次の保存も画面の読み出しも待つ。
 *   保存のたびに数えると、記録が増えるほど新しいコメントの保存が遅れる(2026-12-23 に 20〜60秒の遅れを計測)。
 *   小さい記録は控えず毎回数える。ほかの画面が消した分とずれないよう、1分ごとに数え直す。
 */

export const KNOWN_TOTAL_MIN_ROWS = 5000;
export const KNOWN_TOTAL_TTL_MS = 60_000;

export function createKnownRowTotals() {
  /** @type {Map<string, { total: number, at: number }>} */
  const totals = new Map();
  return {
    /**
     * 数え直さずに使える件数。無い・古いときは null。
     * @param {string} id
     * @returns {number | null}
     */
    fresh(id) {
      const known = totals.get(id);
      return known && Date.now() - known.at < KNOWN_TOTAL_TTL_MS ? known.total : null;
    },
    /** 数え直した結果を控える。 @param {string} id @param {number} total */
    counted(id, total) {
      if (total >= KNOWN_TOTAL_MIN_ROWS) totals.set(id, { total, at: Date.now() });
      else totals.delete(id);
    },
    /** 保存できた分を足す。 @param {string} id @param {number} rows */
    added(id, rows) {
      const known = totals.get(id);
      if (known) known.total += rows;
    },
    /** @param {string} id */
    forget(id) {
      totals.delete(id);
    },
    clear() {
      totals.clear();
    }
  };
}
