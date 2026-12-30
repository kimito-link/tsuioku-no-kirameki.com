/**
 * 【層】L0 判定層(I/O禁止・時計は呼び出し側が渡す)
 * 【この箱に入るもの】1つの画面が持っている配信ごとの全行のうち、手放してよい配信を選ぶ
 * 【この箱に入らないもの】実際に手放す処理(extension-youtube/src/ytNicoShim.js)
 * 【書けるstorageキー】なし
 *
 * ■ なぜ要るか(2026-12-27)
 *   配信を移っても前の配信の全行を持ち続けていたので、開きっぱなしで何本も見ると、見た本数だけメモリが増えた。
 *   手放した配信へ戻ると記録から読み直す(遅い)ので、行の合計が大きくなるまでは手放さない。
 */

/** 行の多さに関係なく持っておく、最近見た配信の数 */
export const HELD_STREAMS_KEEP = 3;
/** 持つ行の合計の目安。これを超えている間だけ、前に見た配信から手放す */
export const HELD_ROWS_MAX = 50_000;
/** これより最近に聞かれた配信は手放さない(ms) */
export const HELD_STREAM_IDLE_MS = 5 * 60_000;

/**
 * @param {ReadonlyMap<string, number>} askedAt 配信 → 最後に聞かれた時刻
 * @param {(lv: string) => number} rowsOf その配信で持っている行の数
 * @param {number} now
 * @returns {string[]} 手放す配信(前に見た順)
 */
export function pickStreamsToRelease(askedAt, rowsOf, now) {
  if (askedAt.size <= HELD_STREAMS_KEEP) return [];
  const newestFirst = [...askedAt].sort((a, b) => b[1] - a[1]);
  let total = newestFirst.reduce((sum, [lv]) => sum + rowsOf(lv), 0);
  /** @type {string[]} */
  const out = [];
  for (const [lv, at] of newestFirst.slice(HELD_STREAMS_KEEP).reverse()) {
    if (total <= HELD_ROWS_MAX || now - at < HELD_STREAM_IDLE_MS) break;
    total -= rowsOf(lv);
    out.push(lv);
  }
  return out;
}
