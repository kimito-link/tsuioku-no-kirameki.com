/**
 * 総合ランキング(/live/total/)の期間の見出しの小さい字と、ページの大見出し。
 *
 * ★#1232: 配信者ごとの数え上げは途中(例 12/13)から始まることがある。そのとき見出しが
 *   「今週 12月7日(月)から」のままだと、12/7 からの合計に見えて数字を読み違える。
 *   数え始めが期間の始まりより後なら、実際に数えた日から書く(「今週 12/13から」)。
 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** @param {number} ms */
function jstMonthDay(ms) {
  const t = new Date(ms + JST_OFFSET_MS);
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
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
 * @returns {string} 例「12月7日(月)から」「12月」「12/13から」
 */
export function totalPeriodNote(period, key, sinceMs) {
  const since = Number(sinceMs) || 0;
  if (period === 'all') return `${jstMonthDay(since)}から`;
  if (since > totalPeriodStartMs(period, key)) return `${jstMonthDay(since)}から`;
  if (period === 'week') {
    const [, m, d] = String(key).split('-').map(Number);
    return `${m}月${d}日(月)から`;
  }
  return `${Number(String(key).slice(5, 7))}月`;
}

/**
 * ページの大見出し。配信者を選んだら、誰の順位かを大見出しにも出す(タブ名とそろえる)。
 * @param {string} [streamerName]
 */
export function totalPageHeading(streamerName) {
  const n = String(streamerName || '').trim();
  return n ? `${n}の応援者ランキング` : '総合ランキング';
}
