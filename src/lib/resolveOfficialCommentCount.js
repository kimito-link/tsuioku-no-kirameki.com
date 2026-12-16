// resolveOfficialCommentCount.js
// 1つの配信の「公式コメント数」と「コメント数」の単一定義(メディアキット・HTML レポート・マーケ分析・状態ページ・横の欄)。
//
// 以前は画面ごとに決まりが違った:
//   - メディアキット: 最後の行の公式コメント数 → 無ければ最後の行の記録件数(途中の行の公式値を隠していた)
//   - HTML レポート・マーケ: watch ページの番組統計の値が 0 より大きければそれだけ(記録した公式値より古くても)
//   - 横の欄の「本家コメ」: watch ページの番組統計の値があれば 0 でも上書き(読み込み前の 0 が出ていた)
//
// ★決まり(来場の resolveBroadcastVisitorCount と同じ考え方):
//   公式コメント数 = 公式の累計は減らないので、見えた中で一番大きい値。
//     - watch ページの番組統計メニューの値(programStats.commentCount)の 0 は「まだ入っていない」
//     - 記録した公式の値(視聴スナップショット・時系列の行の officialCommentCount)は 0 も 0 件
//     - どれも無ければ null(= 未取得)
//   コメント数 = 公式コメント数と手元の記録件数の大きい方。どちらも「本当の件数以下」の値
//     (公式は最後に見えた時点まで・記録は取りこぼしがあり得る)なので、大きい方が本当の件数に近い。
//     片方しか無ければその値。どちらも無ければ null。

import { resolveMaxSeenCumulativeCount } from './resolveVisitorCount.js';

/**
 * 有限で 0 以上の数なら number、そうでなければ null。
 * @param {unknown} v
 * @returns {number|null}
 */
function countOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

/**
 * 1つの配信の公式コメント数(見えた一番大きい値)。
 * @param {{ watchPageCounts?: unknown[], recordedCounts?: unknown[] }|null|undefined} sources
 * @returns {number|null}
 */
export function resolveBroadcastOfficialCommentCount(sources) {
  return resolveMaxSeenCumulativeCount(sources);
}

/**
 * 1つの配信のコメント数 = 公式コメント数と手元の記録件数の大きい方。
 * @param {{ officialCount?: unknown, recordedCount?: unknown }|null|undefined} sources
 * @returns {number|null}
 */
export function resolveBroadcastCommentCount(sources) {
  const official = countOrNull(sources?.officialCount);
  const recorded = countOrNull(sources?.recordedCount);
  if (official == null) return recorded;
  if (recorded == null) return official;
  return Math.max(official, recorded);
}

/**
 * 時系列の行・スナップショット1件から、記録した公式コメント数を取り出す(古い名前も読む)。
 *   手元の記録件数(commentStorageCount)は公式ではないので読まない。
 * @param {unknown} row
 * @returns {number|null}
 */
export function recordedOfficialCommentCountOf(row) {
  if (!row || typeof row !== 'object') return null;
  const r = /** @type {Record<string, unknown>} */ (row);
  return countOrNull(r.officialCommentCount) ?? countOrNull(r.commentCount) ?? countOrNull(r.comments);
}

/**
 * 今見ている配信の公式コメント数(横の欄の「本家コメ」)。視聴スナップショットの記録した公式の値と
 *   watch ページの番組統計の値(0 は「まだ入っていない」)の大きい方。
 * @param {{ officialCommentCount?: unknown }|null|undefined} snapshot
 * @param {{ commentCount?: unknown }|null|undefined} programStats
 * @returns {number|null}
 */
export function resolveSnapshotOfficialCommentCount(snapshot, programStats) {
  return resolveBroadcastOfficialCommentCount({
    watchPageCounts: [programStats?.commentCount],
    recordedCounts: [snapshot?.officialCommentCount]
  });
}
