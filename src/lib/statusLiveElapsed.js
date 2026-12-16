/**
 * statusLiveElapsed.js — status の「配信の経過時間[ms]」を livesData から作る(純関数)。
 *
 * ★livesData は summarizeOneLive(status-entry.js)の戻り。経過は `elapsedSec`(秒)だけを持つ。
 *   以前は openTime / startedAt(どちらも戻りに無い)を読んでいて、経過が常に 0 になり、
 *   ギフト/広告の「取得できていません(N分経過)」(giftAdPipelineCensus / northStarDetailCells)が
 *   一度も出なかった。
 *
 * @module statusLiveElapsed
 */

/**
 * @param {Array<{ elapsedSec?: number|null }|null|undefined>|null|undefined} livesData
 * @returns {number} 先頭の配信の経過[ms]。分からなければ 0(=詰まり判定をしない)
 */
export function liveElapsedMsFromLives(livesData) {
  const sec = Number(Array.isArray(livesData) ? livesData[0]?.elapsedSec : NaN);
  return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;
}
