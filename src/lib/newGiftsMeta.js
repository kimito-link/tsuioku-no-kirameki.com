/**
 * 新しく出たギフト(/live/gifts/)の上の1行。「〇〇から記録しています。最後の集計 〇〇」と、集計が止まったときの注意。
 *
 * 2026-12-29: 「12/24 12:00から記録しています」に年が無く、年が明けると何年の 12/24 か分からなかった。
 *   /live/total/ の「から数えています」(#2293・totalPeriodNote.js の totalSinceDay)と同じく、
 *   見ている今か最後の集計と年が違えば年を付ける(「2026/12/24 12:00から」)。最後の集計も見ている今と年が違えば年を付ける。
 *   今年の分は今までどおり「12/24 12:00」(今日の集計でも月日を付ける書き方は変えない)。
 * 2026-12-29: 集計が止まっても、最後の集計で放送中だったギフトに「放送中」が残り、古いと分からなかった。
 *   /live/ と同じしきい値と言い方(liveRankingView.js の freshness・STALE_MIN)で古いことを書き、放送中とは言わない。
 *
 * @module newGiftsMeta
 */
import { freshness, jstClock } from './liveRankingView.js';
import { totalSinceDay } from './totalPeriodNote.js';

/**
 * 日本時間の「12/24 12:00」。otherMs か見ている今と年が違えば「2026/12/24 12:00」。
 * @param {number} ms @param {number} otherMs @param {number} nowMs
 */
function dayTime(ms, otherMs, nowMs) {
  return `${totalSinceDay(ms, otherMs, nowMs)} ${jstClock(Math.floor(ms / 1000))}`;
}

/**
 * @param {number} sinceMs 記録を始めた時刻
 * @param {number} atMs 最後の集計の時刻
 * @param {number} nowMs 見ている今
 * @returns {{ text: string, staleText: string }} staleText は止まっていなければ ''。止まっていれば「放送中」は出さない
 */
export function newGiftsMeta(sinceMs, atMs, nowMs) {
  const since = Number(sinceMs) || 0;
  const at = Number(atMs) || 0;
  const f = freshness(at, nowMs);
  return {
    text: `${dayTime(since, at, nowMs)}から記録しています。最後の集計 ${dayTime(at, 0, nowMs)}`,
    staleText: f.stale ? f.text : ''
  };
}
