/**
 * 【層】L0 判定層(I/O禁止・時計だけ使う)
 * 【この箱に入るもの】記録に書けなかったコメントを、書けるまで手元に持っておく控え
 * 【この箱に入らないもの】IndexedDB / storage / chrome.* / DOM(書くのは呼び出し側が渡す retry)
 * 【書けるstorageキー】なし
 *
 * ytUnwrittenChatRows.js — YouTube などのコメントは、記録係(裏方)が IndexedDB へ書けなかったとき
 *   (容量の上限 QuotaExceededError・まとまりの abort など。開き直して1回やり直しても失敗)、送ってきた画面には
 *   もう残っていない(画面は送った時点で束を空にし、同じコメントを二度送らない)。以前は裏方もそこで束を捨てたので、
 *   失敗している間のコメントは「保存に失敗しました」が出るだけで、記録から跡形もなく消えた。
 *   書けなかった束は配信ごとにここへ覚えておき、次にその配信を書くときに先頭へ足して書く。次の束が来なくても、
 *   間隔を空けて書き直す(ギフトの書き直し giftStorageRmw.js と同じ間隔)。同じコメントは記録の鍵(pk)で二重にならない。
 */

/** 書けなかったコメントを、次の束を待たずに書き直すまでの待ち(ms)。最後の値で書けるまで繰り返す。 */
export const YT_UNWRITTEN_RETRY_DELAYS_MS = Object.freeze([5000, 15000, 60000]);

/** 1つの配信で手元に持つ上限(裏方のメモリを食い尽くさない)。超えたら古い方から外す。 */
export const YT_UNWRITTEN_MAX_ROWS = 50_000;

/**
 * @param {{ retryDelaysMs?: readonly number[], maxRows?: number }} [opts]
 */
export function createYtUnwrittenChatRows(opts = {}) {
  const delays = Array.isArray(opts.retryDelaysMs) && opts.retryDelaysMs.length ? opts.retryDelaysMs : YT_UNWRITTEN_RETRY_DELAYS_MS;
  const maxRows = Number(opts.maxRows) > 0 ? Math.floor(Number(opts.maxRows)) : YT_UNWRITTEN_MAX_ROWS;
  /** @type {Map<string, { rows: any[], timer: any }>} */
  const held = new Map();
  /** @type {Map<string, number>} 続けて失敗した回数(書き直しの間隔を伸ばす) */
  const failures = new Map();

  return {
    /**
     * 書けなかった行を覚え、次の束を待たずに retry を呼ぶ予約をする。
     * @param {string} videoId
     * @param {any[]} rows 書こうとした行(先に書くべき順)
     * @param {() => unknown} retry 覚えた行を取り出して書き直す仕事
     */
    keep(videoId, rows, retry) {
      if (!Array.isArray(rows) || !rows.length) return;
      const prev = held.get(videoId);
      if (prev?.timer) clearTimeout(prev.timer);
      const all = (prev ? prev.rows : []).concat(rows);
      const entry = { rows: all.length > maxRows ? all.slice(all.length - maxRows) : all, timer: /** @type {any} */ (null) };
      held.set(videoId, entry);
      const attempt = failures.get(videoId) || 0;
      failures.set(videoId, attempt + 1);
      const wait = Math.max(0, Number(delays[Math.min(attempt, delays.length - 1)]) || 0);
      entry.timer = setTimeout(() => {
        entry.timer = null;
        if (held.get(videoId) === entry) retry();
      }, wait);
    },
    /**
     * 覚えている行を取り出す(取り出した行はもう覚えていない=書けなければもう一度 keep する)。
     * @param {string} videoId
     * @returns {any[]}
     */
    take(videoId) {
      const entry = held.get(videoId);
      if (!entry) {
        failures.delete(videoId); // 覚えている行が無い=前の書き込みは通った。次の失敗は最初の間隔から
        return [];
      }
      held.delete(videoId);
      if (entry.timer) clearTimeout(entry.timer);
      return entry.rows.slice();
    },
    /** 計器・テスト用: 覚えている行の数 @param {string} videoId */
    size(videoId) {
      return held.get(videoId)?.rows.length || 0;
    }
  };
}
