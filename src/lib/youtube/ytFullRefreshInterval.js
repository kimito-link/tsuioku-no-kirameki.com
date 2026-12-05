/**
 * YouTube 系の横の欄・会場が「記録を全件読み直す」間隔(v0.1.1969)。
 *
 * ふだんは新しく記録された分だけを読み、全件は混ざった行の片付け(削除)や後から付いた顔(iconUrl)を拾うために
 * ときどき読み直す。旧版は行数に関係なく30秒ごとで、PC 実測(Kick・約5.5万行)では1回 約28MB の受け取りが
 * 30秒ごとに来ていた。行数に比例して間隔を延ばし、上限5分にする(5,000行までは従来どおり30秒)。
 */
export const YT_FULL_REFRESH_BASE_MS = 30_000;
export const YT_FULL_REFRESH_MAX_MS = 300_000;
export const YT_FULL_REFRESH_ROWS_PER_STEP = 5_000;

/**
 * @param {number} rows いま控えている行数
 * @returns {number} ms
 */
export function ytFullRefreshIntervalMs(rows) {
  const n = Number(rows);
  if (!Number.isFinite(n) || n <= YT_FULL_REFRESH_ROWS_PER_STEP) return YT_FULL_REFRESH_BASE_MS;
  return Math.min(YT_FULL_REFRESH_MAX_MS, Math.round((YT_FULL_REFRESH_BASE_MS * n) / YT_FULL_REFRESH_ROWS_PER_STEP));
}

/**
 * 視聴ページの中の控え(会場が読む行)を、今回どう読むか。
 *   'cached' = 直接届いた行(YT_LIVE_ROWS)で作り直すだけ(background に聞かない)
 *   'full'   = 記録を全件読む
 *   'since'  = 新しく記録された分だけ読む
 * ★記録を一度も全件読んでいない控え(直接届いた行で作られた・同じチャンネルの仮キーの控えを引き継いだ)は、必ず全件を読む。
 *   新着が1秒に何度も届く配信では「cached」が途切れず、開く前に記録済みのコメントが会場に入らなかった
 *   (Twitch ライブ: 会場を開いて約90秒 0 件のまま・チャットが途切れた瞬間に 1,282 件へ跳ねた)。
 * @param {{ fullAt?: number, fullFor?: string, byPk?: Map<string, any> } | undefined | null} cache
 * @param {string} vid
 * @param {number} now
 * @param {number | undefined} skipUntil
 * @returns {'cached' | 'full' | 'since'}
 */
export function ytInPageReadPlan(cache, vid, now, skipUntil) {
  const readOnce = !!cache && cache.fullFor === vid && Number(cache.fullAt) > 0;
  if (!readOnce) return 'full';
  if (Number(skipUntil) > now) return 'cached';
  return now - Number(cache.fullAt) > ytFullRefreshIntervalMs(cache.byPk ? cache.byPk.size : 0) ? 'full' : 'since';
}
