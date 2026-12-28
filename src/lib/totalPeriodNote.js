/**
 * 総合ランキング(/live/total/)の期間の見出しの小さい字と、ページの大見出し。
 *
 * ★#1232: 配信者ごとの数え上げは途中(例 12/13)から始まることがある。そのとき見出しが
 *   「今週 12月7日(月)から」のままだと、12/7 からの合計に見えて数字を読み違える。
 *   数え始めが期間の始まりより後なら、実際に数えた日から書く(「今週 12/13から」)。
 * 2026-12-28: 全期間の「12/13から」・「12/13から数えています」は年が無く、年が明けると何年の 12/13 か分からず、
 *   1年たつと今年の 12/13 からの1週間に見えた。最後の集計と年が違えば年も付ける(「2026/12/13から」)。
 * 2026-12-28: 「最後の集計 21:00」は時刻だけで、集計が何日も止まっても今日の 21:00 に読めた。
 *   今日(日本時間)でなければ月日も付ける(totalLastAggregated)。
 * 2026-12-28: 最後の集計そのものが去年だと「12/20から数えています。最後の集計 2025/12/25 21:00」となり、
 *   数え始めは集計と同じ年なので年が付かず、今年(見ている今)の 12/20 に読めた。見ている今と年が違っても年を付ける。
 * 2026-12-29: 今週・今月の見出し(「12月22日(月)から」「12月」)は週・月の区切りから作り、年が無かった。
 *   板が去年で止まると今年の 12/22 の週・今年の12月に読めた。全期間と同じ決まりで、最後の集計か見ている今と
 *   年が違えば年を付ける(「2025年12月22日(月)から」「2025年12月」)。同じ年なら今までどおり。
 */

import { jstWhen } from './liveRankingView.js';

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** @param {number} ms */
function jstMonthDay(ms) {
  const t = new Date(ms + JST_OFFSET_MS);
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
}

/** @param {number} ms */
function jstYear(ms) {
  return new Date(ms + JST_OFFSET_MS).getUTCFullYear();
}

/**
 * 最後の集計か見ている今(日本時間)が year と違う年か。どちらも分からなければ false。
 * @param {number} year
 * @param {unknown} atMs
 * @param {unknown} nowMs
 */
function yearDiffers(year, atMs, nowMs) {
  const other = (/** @type {unknown} */ ms) => {
    const n = Number(ms) || 0;
    return n > 0 && jstYear(n) !== year;
  };
  return other(atMs) || other(nowMs);
}

/**
 * 数え始めた日(日本時間)。最後の集計か見ている今と年が違えば年も付ける。どちらも分からなければ月日だけ。
 * @param {number} sinceMs 数え始めた時刻
 * @param {number} [atMs] 最後の集計の時刻
 * @param {number} [nowMs] 見ている今
 * @returns {string} 例「12/13」「2026/12/13」
 */
export function totalSinceDay(sinceMs, atMs, nowMs) {
  const since = Number(sinceMs) || 0;
  const year = jstYear(since);
  return yearDiffers(year, atMs, nowMs) ? `${year}/${jstMonthDay(since)}` : jstMonthDay(since);
}

/**
 * 「最後の集計 〇〇」の時刻。今日(日本時間)なら「21:00」(今までどおり)、ほかの日は「12/25 21:00」、
 * 年が違えば「2025/12/25 21:00」。書き方は /live/ の配信カード(liveRankingView.js の jstWhen)と同じ。
 * @param {number} atMs 最後の集計の時刻(ミリ秒)
 * @param {number} nowMs 見ている今
 * @returns {string}
 */
export function totalLastAggregated(atMs, nowMs) {
  // 秒に切り捨ててから渡す(分の表示は変わらない。ミリ秒÷1000の端数で前の分に読まれないように)
  return jstWhen(Math.floor((Number(atMs) || 0) / 1000), nowMs);
}

/**
 * 期間の始まり(日本時間の0時)。全期間は 0。
 * @param {string} period 'week' | 'month' | 'all'
 * @param {string} key 週は月曜の 'YYYY-MM-DD'、月は 'YYYY-MM'
 */
export function totalPeriodStartMs(period, key) {
  const parts = String(key || '').split('-').map(Number);
  if (period === 'week' && parts.length >= 3) return Date.UTC(parts[0], parts[1] - 1, parts[2]) - JST_OFFSET_MS;
  if (period === 'month' && parts.length >= 2) return Date.UTC(parts[0], parts[1] - 1, 1) - JST_OFFSET_MS;
  return 0;
}

/**
 * @param {string} period 'week' | 'month' | 'all'
 * @param {string} key その期間の板の key
 * @param {number} sinceMs 数え始めた時刻
 * @param {number} [atMs] 最後の集計の時刻(年が違えば年を付ける)
 * @param {number} [nowMs] 見ている今(年が違えば年を付ける)
 * @returns {string} 例「12月7日(月)から」「12月」「12/13から」「2026/12/13から」「2025年12月22日(月)から」「2025年12月」
 */
export function totalPeriodNote(period, key, sinceMs, atMs, nowMs) {
  const since = Number(sinceMs) || 0;
  if (period === 'all' || since > totalPeriodStartMs(period, key)) return `${totalSinceDay(since, atMs, nowMs)}から`;
  const y = Number(String(key).slice(0, 4));
  const yearText = y > 0 && yearDiffers(y, atMs, nowMs) ? `${y}年` : '';
  if (period === 'week') {
    const [, m, d] = String(key).split('-').map(Number);
    return `${yearText}${m}月${d}日(月)から`;
  }
  return `${yearText}${Number(String(key).slice(5, 7))}月`;
}

/**
 * ページの大見出し。配信者を選んだら、誰の順位かを大見出しにも出す(タブ名とそろえる)。
 * @param {string} [streamerName]
 */
export function totalPageHeading(streamerName) {
  const n = String(streamerName || '').trim();
  return n ? `${n}の応援者ランキング` : '総合ランキング';
}
