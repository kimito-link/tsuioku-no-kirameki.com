/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】判定の間違え方の表から、場の赤・灰・青の割合を直す計算
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】割合の補正(間違え方の表の作り方と逆算)はこのファイルのみ
 *
 * moodPrevalence.js — 1件ずつの判定が外れても、外れ方の癖が分かっていれば割合は直せる。
 *
 * 表 confusion[t][p] は「本当は t の文を p と判定した割合」(行の和が1)。
 * 判定の件数 pred から、本当の件数 true を  pred = confusion^T · true  を解いて求める。
 * 並びは [positive, negative, neutral]。
 */

export const PREVALENCE_LABELS = Object.freeze(['positive', 'negative', 'neutral']);

/**
 * 正解と判定の組から、行ごとに割合にした表を作る。件数の無い行は「そのまま当たる」とみなす。
 * @param {Array<[string, string]>} pairs [正解, 判定]
 * @returns {number[][]}
 */
export function buildConfusion(pairs) {
  const counts = [0, 1, 2].map(() => [0, 0, 0]);
  for (const [truth, pred] of pairs) {
    const t = PREVALENCE_LABELS.indexOf(truth);
    const p = PREVALENCE_LABELS.indexOf(pred);
    if (t >= 0 && p >= 0) counts[t][p] += 1;
  }
  return counts.map((row, t) => {
    const sum = row[0] + row[1] + row[2];
    return sum ? row.map((c) => c / sum) : [0, 1, 2].map((p) => (p === t ? 1 : 0));
  });
}

/**
 * 判定の件数から本当の件数を逆算する。解けない(表が退化)ときや負になるときは、判定の件数を返す。
 * @param {number[]} pred [positive, negative, neutral] の判定件数
 * @param {number[][]} confusion buildConfusion の表
 * @returns {number[]}
 */
export function correctCounts(pred, confusion) {
  // A = confusion^T(A[p][t] = confusion[t][p])を解く
  const a = [0, 1, 2].map((p) => [0, 1, 2].map((t) => confusion[t][p]));
  const det =
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  if (Math.abs(det) < 1e-6) return pred.slice();
  const solved = [0, 1, 2].map((col) => {
    const m = a.map((row, r) => row.map((v, c) => (c === col ? pred[r] : v)));
    const d =
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    return d / det;
  });
  const total = pred[0] + pred[1] + pred[2];
  const clipped = solved.map((v) => Math.max(0, v));
  const sum = clipped[0] + clipped[1] + clipped[2];
  if (!sum) return pred.slice();
  return clipped.map((v) => (v * total) / sum);
}
