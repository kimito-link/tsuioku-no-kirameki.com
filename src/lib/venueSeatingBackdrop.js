/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【正本宣言】会場の席の箱(.nlsb-seating)の背景を濃くするかの判定はこのファイルのみ
 *
 * 席の箱は映像を見せるため薄い背景(rgba 0.28)にしている。映像の上に重なっているときはそれでよいが、
 * 窓が狭い・動画ページで映像が上にある等で、席の箱の下が映像ではなくページの文字のときは、
 * 文字が透けて席と重なり「残像」に見える(2026-12-07 りんく・YouTube 動画ページ)。
 * → 席の箱のうち映像に重なっている割合が半分未満なら濃い背景にする。全サービス・ライブ/動画共通。
 */

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Box */

/**
 * @param {Box | null | undefined} seating 席の箱の画面上の位置
 * @param {Box | null | undefined} video いちばん大きく見えている映像の位置(無ければ null)
 * @returns {boolean} 濃い背景にするか
 */
export function seatingNeedsSolidBackdrop(seating, video) {
  if (!seating) return false;
  const area = Math.max(0, seating.right - seating.left) * Math.max(0, seating.bottom - seating.top);
  if (!(area > 0)) return false;
  if (!video) return true;
  const w = Math.min(seating.right, video.right) - Math.max(seating.left, video.left);
  const h = Math.min(seating.bottom, video.bottom) - Math.max(seating.top, video.top);
  const overlap = w > 0 && h > 0 ? w * h : 0;
  return overlap / area < 0.5;
}
