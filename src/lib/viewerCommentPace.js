/**
 * 「記録できた区間の長さ」と「1分あたりのコメント（CPM）」の正本。
 *
 * HTML レポートとマーケ分析（その章として埋め込まれる HTML レポートも）が同じ数字を出すための1つの決まり。
 *   - 数える行: 視聴者のコメントだけ。本文が空の行・来場通知・ギフト/応援などの行は数えない。
 *   - 区間: その視聴者コメントのうち、記録時刻（capturedAt）がある行の最初から最後まで。
 *   - CPM: 記録時刻のある視聴者コメントの件数 ÷ 区間の分（1分未満は1分として割る）。小数1桁に丸める。
 * 配信者本人の行と、別の放送の行は呼び出し側が先に外す。
 */

import { isSupportEventRow } from './estimatedViewerSpend.js';
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { toEpochMs } from './timeAuthority.js';

/**
 * レイド・加入・ギフトなど、発言ではない行。ニコ生のコメントには ytKind が無いので false。
 * @param {unknown} c
 */
export function isMarketingSupportRow(c) {
  if (!c || typeof c !== 'object') return false;
  const k = /** @type {{ ytKind?: unknown }} */ (c).ytKind;
  if (k == null || k === '') return false;
  // 値段の分からないギフト(kind=text・名前あり)も、会場で投げの演出が出る応援なので振り返りに入れる(isSupportEventRow・v0.1.2227)
  if (String(k) === 'text') return isSupportEventRow(c);
  return true;
}

/**
 * 視聴者のコメントとして CPM に数える行か。
 * @param {unknown} row
 */
export function isViewerCommentRow(row) {
  if (!row || typeof row !== 'object') return false;
  const text = /** @type {{ text?: unknown }} */ (row).text;
  if (text == null || !String(text).trim()) return false;
  if (isMarketingSupportRow(row)) return false;
  if (niconicoArrivalSentence(/** @type {object} */ (row))) return false;
  return true;
}

/**
 * @typedef {{
 *   commentCount: number,
 *   firstCapturedAt: number|null,
 *   lastCapturedAt: number|null,
 *   durationMs: number,
 *   durationWholeMinutes: number,
 *   commentsPerMinute: number
 * }} ViewerCommentPace
 */

/**
 * すでに視聴者コメントだけに絞った行から区間と CPM を出す（マーケ分析はここを使う）。
 * @param {readonly unknown[]} viewerComments
 * @returns {ViewerCommentPace}
 */
export function paceFromViewerComments(viewerComments) {
  const list = Array.isArray(viewerComments) ? viewerComments : [];
  /** @type {number|null} */
  let first = null;
  /** @type {number|null} */
  let last = null;
  let count = 0;
  for (const row of list) {
    // 時刻の読み取りは正本（timeAuthority）に任せる。取れない行は 0。
    const at = toEpochMs(/** @type {{ capturedAt?: unknown }} */ (row || {}).capturedAt);
    if (at <= 0) continue;
    count += 1;
    if (first == null || at < first) first = at;
    if (last == null || at > last) last = at;
  }
  const durationMs = first != null && last != null ? last - first : 0;
  const divisorMinutes = Math.max(1, durationMs / 60_000);
  return {
    commentCount: count,
    firstCapturedAt: first,
    lastCapturedAt: last,
    durationMs,
    durationWholeMinutes: Math.max(1, Math.round(durationMs / 60_000)),
    commentsPerMinute: count > 0 ? Math.round((count / divisorMinutes) * 10) / 10 : 0
  };
}

/**
 * 来場通知やギフトが混ざった行から、視聴者コメントだけで区間と CPM を出す（HTML レポートはここを使う）。
 * @param {readonly unknown[]} rows
 * @returns {ViewerCommentPace}
 */
export function summarizeViewerCommentPace(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return paceFromViewerComments(list.filter(isViewerCommentRow));
}
