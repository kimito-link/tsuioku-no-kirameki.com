/**
 * offscreen が知らせた「記録の件数」を、横の欄の描き直しで使うための控え(2026-12-11)。
 *
 * offscreen は行を書き終えるとすぐ BroadcastChannel で件数を知らせ、横の欄はそれで描き直しを始める。
 * ところが描き直しは件数を chrome.storage の要約(nls_cdb_summary_<lv>)から読み、その要約は
 * service worker が知らせの後で書く。知らせで始めた描き直しは古い件数を読み、「続きの行は無い」と判断して
 * 新しいコメントを足さずに終わっていた。新着は要約が書かれた後の次の描き直し(間引きの末尾)まで札に出ない。
 * (体感の数「新着が札に出るまで」は CPU 4倍遅い条件で 1210〜1239ms。)
 *
 * 知らせの件数を少しの間だけ控え、要約の件数より大きければそちらを使う。件数は IndexedDB を数えた値なので
 * 要約より新しい。古くなった控え(ttlMs 過ぎ)や別の配信の控えは使わない。
 *
 * @param {{ ttlMs?: number }} [opts]
 */
export function createCdbBroadcastTotalMemo(opts = {}) {
  const ttlMs = Number.isFinite(opts.ttlMs) ? Math.max(0, /** @type {number} */ (opts.ttlMs)) : 10_000;
  /** @type {Map<string, { total: number, at: number }>} */
  const byLv = new Map();
  const norm = (/** @type {unknown} */ lv) => String(lv || '').trim().toLowerCase();
  return {
    /**
     * @param {string} lv
     * @param {unknown} total
     * @param {number} nowMs
     */
    note(lv, total, nowMs) {
      const k = norm(lv);
      const t = Number(total);
      if (!k || !Number.isFinite(t) || t < 0) return;
      byLv.set(k, { total: Math.floor(t), at: nowMs });
    },
    /**
     * 描き直しで使う件数。控えが新しく要約より大きければ控え、そうでなければ要約のまま。
     * @param {string} lv
     * @param {number} storedTotal 要約の件数
     * @param {number} nowMs
     * @returns {number}
     */
    effectiveTotal(lv, storedTotal, nowMs) {
      const k = norm(lv);
      const rec = byLv.get(k);
      if (!rec) return storedTotal;
      if (nowMs - rec.at > ttlMs || nowMs < rec.at) {
        byLv.delete(k);
        return storedTotal;
      }
      return rec.total > storedTotal ? rec.total : storedTotal;
    },
  };
}
