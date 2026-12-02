/**
 * 横の欄・応援レーンの顔画像を、表示サイズ（40px）に近い小さな URL にする。
 * YouTube（ggpht / ytimg / googleusercontent）の =s88 などを =s40 に揃える。
 * data: / それ以外のホストはそのまま（壊さない）。
 */

export const LANE_AVATAR_DISPLAY_PX = 40;

/**
 * @param {unknown} url
 * @param {number} [sizePx]
 * @returns {string}
 */
export function compactLaneAvatarUrl(url, sizePx) {
  const s = String(url == null ? '' : url);
  if (!s) return s;
  if (/^(data:|blob:)/i.test(s)) return s;
  const size = Number.isFinite(Number(sizePx)) && Number(sizePx) > 0
    ? Math.floor(Number(sizePx))
    : LANE_AVATAR_DISPLAY_PX;
  let host = '';
  try {
    const abs = s.startsWith('//') ? `https:${s}` : s;
    host = new URL(abs).hostname.toLowerCase();
  } catch {
    return s;
  }
  if (!/(^|\.)(ggpht\.com|googleusercontent\.com|ytimg\.com)$/.test(host)) return s;
  return s.replace(/=s(\d{2,4})(?=-|$)/, (m, n) => (Number(n) > size ? `=s${size}` : m));
}
