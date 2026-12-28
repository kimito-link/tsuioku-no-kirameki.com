/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】複数配信をまとめた「累計の取得率」の分子・分母の決め方
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(import も禁止)
 * 【書けるstorageキー】なし
 * 【正本宣言】累計の取得率(記録/公式)の合算はこのファイルのみ
 *
 * comparableCaptureRate.js — ★分母(公式件数)の無い配信の記録を、分子に混ぜない。
 *
 * ■ なぜ切り出したか
 *   健全度パネル(healthCells)・概要(statusFormat)・マインドマップ(statusMindmapModel)・
 *   取得率の推移(statusTrend.sumTrendKpiTotals)が、累計の取得率を
 *     分子 = 全配信の記録の合計 / 分母 = 全配信の公式の合計
 *   で出していた。公式件数がまだ取れていない配信(開いた直後・公式統計の遅延)の記録まで分子に入るため、
 *   取得率が実際より高く見えていた(診断が実態より整って見える型の嘘・B3)。
 *     例: A=記録500・公式不明 / B=記録100・公式1,000 → 実際は10%なのに60%。
 *
 * ■ 決め方
 *   記録と公式の【両方が分かっている】配信(記録が有限数・公式>0)だけを分子・分母に足す。
 *   記録が未観測(null)の配信も入れない(「まだ分からない」を0件にしない)。
 *   ★「累計 記録」「公式累計」の件数表示は対象外(全配信の合計という事実はそのまま出す)。
 *
 * @module comparableCaptureRate
 */

/** @param {unknown} v @returns {number|null} */
function finiteOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 記録と公式の両方が分かっている配信だけで、累計の取得率の分子・分母を出す。
 * @param {Array<{ recordedCount?: unknown, officialCommentCount?: unknown, officialCount?: unknown }>|null|undefined} lives
 *   officialCommentCount が無ければ officialCount を読む(推移側の入力名に合わせる)。
 * @returns {{ recorded: number, official: number, ratio: number|null, ratePct: number|null, comparableLives: number }}
 *   ratio は 記録/公式*100 の丸める前の値・ratePct はその四捨五入(比べられる配信が無ければどちらも null)。
 */
export function comparableCaptureTotals(lives) {
  let recorded = 0;
  let official = 0;
  let comparableLives = 0;
  for (const lv of Array.isArray(lives) ? lives : []) {
    if (!lv || typeof lv !== 'object') continue;
    const rec = finiteOrNull(lv.recordedCount);
    const off = finiteOrNull(lv.officialCommentCount ?? lv.officialCount);
    if (rec == null || rec < 0 || off == null || off <= 0) continue;
    recorded += rec;
    official += off;
    comparableLives += 1;
  }
  const ratio = official > 0 ? (recorded / official) * 100 : null;
  return { recorded, official, ratio, ratePct: ratio != null ? Math.round(ratio) : null, comparableLives };
}
