/**
 * pickCountToShow.js — popup の見出し「記録コメント N 件」の元の値を選ぶ純関数(2026-10-20)。
 *
 * council/count-simplify-SYNTHESIS.md 第2: 表示の正本はサマリ(summaryRecordedCount=recordedCountForDisplay 系)。
 * 旧: max(サマリ, 表示用配列の長さ)。表示用配列(UI が組んだ行)は「並べる中身」であって件数の正本ではなく、
 *   一時的な二重合流(25→50)や暫定供給の件数を混ぜると、単調化ゲートがその過大値を居座らせた(memory: popup-count-overcount-race)。
 * 規則: サマリが取れている(>0)ならそれを使う。取れていない(null・0以下・不正)ときだけ配列の長さへ落とす
 *   (サマリが 0 のまま中身があるときに 0 に潰さない=「0潰れ」防止。AGENTS §12.8)。
 *
 * @param {number|null|undefined} summaryRecordedCount
 * @param {number} displayLength 表示用配列の長さ
 * @returns {number}
 */
export function pickCountToShow(summaryRecordedCount, displayLength) {
  const summary = Number(summaryRecordedCount);
  if (Number.isFinite(summary) && summary > 0) return Math.floor(summary);
  const len = Number(displayLength);
  return Number.isFinite(len) && len > 0 ? Math.floor(len) : 0;
}

/** 新しい動画・配信へ移った直後、content script が初回コメントを読み終えるまでの 0 確定猶予（ms） */
export const INITIAL_ZERO_SETTLE_GRACE_MS = 4000;

/**
 * 読み込みが完了する前の 0 は「0件」の確定ではないため、同一配信の既知件数（前の値）または「読み込み中」を返す。
 * スナップショット未着や公式コメント数が正（読み込み待ち）のときも 0 にしない。
 * 本当に 0 件の動画・配信は、読み込み完了かつ初回猶予（INITIAL_ZERO_SETTLE_GRACE_MS）後に 0 を返す。
 *
 * @param {number} count
 * @param {{
 *   summaryRecordedCount: number|null,
 *   commentReadState: string,
 *   heavySettled: boolean,
 *   knownRecordedCount?: number|null,
 *   fetchInflight?: boolean,
 *   settlingGraceActive?: boolean,
 *   hasSnapshot?: boolean,
 *   officialCommentCount?: number|null
 * }} state
 * @returns {number|string}
 */
export function recordedCountPaintValue(count, state) {
  const n = Number(count);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  const known = Number(state?.knownRecordedCount);
  if (Number.isFinite(known) && known > 0) return Math.floor(known);
  const summary = state?.summaryRecordedCount;
  if (summary != null && Number.isFinite(Number(summary)) && Number(summary) > 0) {
    return Math.floor(Number(summary));
  }
  if (state?.hasSnapshot === false) return '読み込み中';
  const official = Number(state?.officialCommentCount);
  if (Number.isFinite(official) && official > 0) return '読み込み中';
  const settledEmpty =
    state?.heavySettled === true &&
    state?.commentReadState === 'storage_ok' &&
    !state?.fetchInflight &&
    !state?.settlingGraceActive;
  return settledEmpty ? 0 : '読み込み中';
}
