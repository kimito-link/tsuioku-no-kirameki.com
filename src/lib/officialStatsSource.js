/**
 * 公式の来場者数・コメント数を「その番組の値」と分かる場所からだけ取り出す。
 *
 * 2026-12-22 #1705: 公式 18 件の配信に 11,857 件が1分ほど記録された。値の出どころを確かめずに、
 * ページの HTML で最初に見つかった commentCount や、来場者数が一緒に入っているだけの JSON も
 * 公式の数として使っていたため、別の番組の数が入り得た。
 */

/** @param {unknown} v @returns {number|null} */
function countOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * 取り直した watch ページの HTML から、そのページの番組(embedded-data の program)の数を読む。
 * @param {unknown} html
 * @returns {{ viewers: number|null, comments: number|null }}
 */
export function pickProgramStatisticsFromWatchHtml(html) {
  /** @type {{ viewers: number|null, comments: number|null }} */
  const none = { viewers: null, comments: null };
  const tag = String(html ?? '').match(/<script\b[^>]*\bid=["']embedded-data["'][^>]*?\bdata-props=(?:"([^"]*)"|'([^']*)')/i);
  if (!tag) return none;
  try {
    const raw = (tag[1] ?? tag[2]).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const stats = JSON.parse(raw)?.program?.statistics;
    return { viewers: countOrNull(stats?.watchCount), comments: countOrNull(stats?.commentCount) };
  } catch {
    return none;
  }
}

/**
 * 視聴セッションの通知(type: "statistics")か。コメント数はこの通知のものだけを公式として使う。
 * おすすめや検索の返事にも来場者数・コメント数は入っているが、それは別の番組の数。
 * @param {unknown} message
 * @returns {boolean}
 */
export function isWatchSessionStatisticsMessage(message) {
  return !!message && typeof message === 'object' && /** @type {{ type?: unknown }} */ (message).type === 'statistics';
}
