/**
 * demo-check-verdict.mjs — 実物デモ(record-demo-check.mjs)の「記録」の○×を決める純関数。
 *
 * なぜ分けたか(2026-12-11):
 *   動画のページ(ニコ動・録画など)では、横の欄の応援数(#count)は「ライブの数字の帯」(section.nl-stats)ごと隠れる
 *   (viewerBehaviorBoardPaint.js の VIDEO_WATCH_HIDE_LIVE_STATS_CSS)。ニコ動の動画は記録(IndexedDB)の行を作らず、
 *   動画のカードから読むので、隠れた #count は「-」のまま。これを読んで「× 件数が読めない」にしていた。
 *   利用者に見えていない数を × にしない。見えていて読めないときだけ ×。数字は作らない(「—」と理由)。
 */

/**
 * @param {{ c0: number | null, c1: number | null, quietOk?: boolean, countShown?: boolean }} p
 *   c0・c1: 待つ前と後の #count の数(読めなければ null)。quietOk: 動画など、待つ間に増えないもの。
 *   countShown: #count が横の欄で見えているか。
 * @returns {{ mark: '○' | '×' | '—', detail: string }}
 */
export function recordCheckVerdict(p) {
  const { c0, c1, quietOk = false, countShown = true } = p || {};
  if (c1 == null) {
    if (quietOk && !countShown) return { mark: '—', detail: '動画のページでは記録の数を出さない(横の欄は動画のカード)' };
    return { mark: '×', detail: '件数が読めない' };
  }
  if (c1 > 0) {
    const plus = c0 != null && c1 > c0 ? `(+${c1 - c0})` : '';
    return { mark: '○', detail: `${c1.toLocaleString('ja-JP')} 件${plus}` };
  }
  return { mark: quietOk ? '—' : '×', detail: '0 件(コメントが来なかった可能性)' };
}
