// resolveVisitorCount.js
// v0.1.646: 「来場(累計来場者数)」の単一定義。表示場所(popup / status / レポート)で
//   来場者数がズレる("5,088 vs 5,164")問題の根治。
//
// 真因: status-entry の来場枠が `officialViewerCount ?? viewerCountFromDom ?? watchCount`
//   と officialViewerCount(= 同接 direct・その瞬間の視聴者数)を先頭 fallback にしていた。
//   officialViewerCount が取れた瞬間だけ来場が「同接値(少ない)」に化け、取れない時は
//   累計に戻るため、見るタイミング・画面ごとに別物の数字が「来場」として出ていた。
//
// 正しい定義(popup の buildWatchMetaCardAudienceViewModel と一致):
//   来場 = 累計来場者数 = viewerCountFromDom(DOM/embedded/WS の watchCount 累計) を優先し、
//   無ければ panel summary の watchCount。同接(officialViewerCount)は別概念なので来場枠に
//   入れない。同接は呼び出し側が別カードで扱う。

/**
 * 有限数なら number、そうでなければ null。
 * @param {unknown} v
 * @returns {number|null}
 */
function numOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * 来場(累計来場者数)を単一定義で解決する。
 *
 * @param {Object} sources
 * @param {unknown} [sources.viewerCountFromDom] snapshot 由来の累計来場(最優先)
 * @param {unknown} [sources.panelWatchCount]    panel summary 由来の累計来場(fallback)
 * @returns {number|null}  来場者数。どちらも無ければ null(= 未取得)。
 */
export function resolveVisitorCount(sources) {
  const fromDom = numOrNull(sources?.viewerCountFromDom);
  if (fromDom != null) return fromDom;
  return numOrNull(sources?.panelWatchCount);
}

/**
 * 1つの配信の来場(累計来場者数)を、その配信で見えたすべての値から1つに決める。
 *   メディアキット・HTML レポート・マーケ分析の共通の入口(状態ページ・横の欄はその時点の1つの値を出す)。
 *
 * ★決まり(resolveOfficialPoints.js の pt と同じ考え方):
 *   - 来場は累計で減らない → 見えた中で一番大きい値。最後の記録に値が無くても、それまでの値を隠さない。
 *   - watch ページの番組統計メニューの値(programStats.watchCount)は、0 を「まだ入っていない」とみなす
 *     (本家は読み込み前を 0/「-」で出す。pt の watch の値と同じ部品から読む)。
 *   - 記録した値(視聴スナップショットの viewerCountFromDom・時系列の行)は公式の統計なので、0 も 0 のまま。
 *     状態ページ・横の欄が 0 を 0 と出すのと同じ。
 *   - どれも無ければ null(= 未取得)。
 *
 * @param {{ watchPageCounts?: unknown[], recordedCounts?: unknown[] }|null|undefined} sources
 * @returns {number|null}
 */
export function resolveBroadcastVisitorCount(sources) {
  return resolveMaxSeenCumulativeCount(sources);
}

/**
 * 今見ている配信の来場(横の欄の「来場」チップ・「来場者数」カード)。視聴スナップショットの記録した値
 *   (viewerCountFromDom・0 も 0 人)と watch ページの番組統計の値(programStats.watchCount・0 は「まだ入っていない」)の大きい方。
 *   読み込み前の番組統計の 0 で、分かっている来場を 0 に上書きしない(resolveBroadcastVisitorCount と同じ決まり)。
 * @param {{ viewerCountFromDom?: unknown }|null|undefined} snapshot
 * @param {{ watchCount?: unknown }|null|undefined} programStats
 * @returns {number|null}
 */
export function resolveSnapshotVisitorCount(snapshot, programStats) {
  return resolveMaxSeenCumulativeCount({
    watchPageCounts: [programStats?.watchCount],
    recordedCounts: [snapshot?.viewerCountFromDom]
  });
}

/**
 * 累計で減らない公式の数(来場・公式コメント数)を、その配信で見えたすべての値から1つに決める共通の決まり。
 *   watchPageCounts: watch ページの番組統計メニューの値。0 は「まだ入っていない」。
 *   recordedCounts: 記録した公式の値。0 も 0 のまま。
 *   見えた中で一番大きい値。どれも無ければ null(= 未取得)。
 *
 * @param {{ watchPageCounts?: unknown[], recordedCounts?: unknown[] }|null|undefined} sources
 * @returns {number|null}
 */
export function resolveMaxSeenCumulativeCount(sources) {
  /** @type {number|null} */
  let best = null;
  /** @param {unknown} v @param {boolean} zeroIsMissing */
  const take = (v, zeroIsMissing) => {
    const n = numOrNull(v);
    if (n == null || n < 0 || (zeroIsMissing && n === 0)) return;
    if (best == null || n > best) best = n;
  };
  for (const v of Array.isArray(sources?.watchPageCounts) ? sources.watchPageCounts : []) take(v, true);
  for (const v of Array.isArray(sources?.recordedCounts) ? sources.recordedCounts : []) take(v, false);
  return best;
}

/**
 * 時系列の行・スナップショット1件から、来場として記録された値を取り出す(古い名前も読む)。
 * @param {unknown} row
 * @returns {unknown}
 */
export function recordedVisitorCountOf(row) {
  if (!row || typeof row !== 'object') return null;
  const r = /** @type {Record<string, unknown>} */ (row);
  return numOrNull(r.viewerCountFromDom) ?? numOrNull(r.totalVisitors) ?? numOrNull(r.watchCount) ?? numOrNull(r.visitorCount);
}
