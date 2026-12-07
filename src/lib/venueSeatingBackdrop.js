/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【正本宣言】会場の席の箱(.nlsb-seating)のどこを濃くするかの判定はこのファイルのみ
 *
 * 席の箱は映像を見せるため薄い背景(rgba 0.28)にしている。映像の上ならそれでよいが、
 * 席の箱の下が映像ではなくページの文字のところは、文字が透けて席と重なり「残像」に見える(2026-12-07 りんく・YouTube 動画ページ)。
 * → 映像に重なっていない部分だけ濃くし、映像に重なる部分は薄いまま残す(濃い面に映像の形の穴を開ける)。全サービス・ライブ/動画共通。
 */

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Box */

/**
 * @param {Box | null | undefined} seating 席の箱の画面上の位置
 * @param {Box | null | undefined} video いちばん大きく見えている映像の位置(無ければ null)
 * @returns {{ solid: boolean, hole: Box | null }} solid=濃い面を敷くか / hole=薄いまま残す所(席の箱の左上を 0,0 とした px)
 */
export function seatingBackdropPlan(seating, video) {
  if (!seating) return { solid: false, hole: null };
  const w = seating.right - seating.left;
  const h = seating.bottom - seating.top;
  if (!(w > 0 && h > 0)) return { solid: false, hole: null };
  if (!video) return { solid: true, hole: null };
  const left = Math.max(seating.left, video.left);
  const top = Math.max(seating.top, video.top);
  const right = Math.min(seating.right, video.right);
  const bottom = Math.min(seating.bottom, video.bottom);
  if (!(right > left && bottom > top)) return { solid: true, hole: null };
  // 映像の外にはみ出している所が箱の5%未満なら、今までどおり全部薄いまま
  if ((right - left) * (bottom - top) >= w * h * 0.95) return { solid: false, hole: null };
  const r = (/** @type {number} */ v) => Math.round(v);
  return { solid: true, hole: { left: r(left - seating.left), top: r(top - seating.top), right: r(right - seating.left), bottom: r(bottom - seating.top) } };
}
