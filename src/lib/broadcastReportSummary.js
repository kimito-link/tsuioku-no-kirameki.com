/**
 * HTML レポート / マーケ分析の双方で使う「放送全体の純粋集計」。
 *
 * 設計（0.1.21 V: HTML レポート無料拡張）:
 *   - 配信時間 / CPM / 文字数統計 / 184比率 を 1 つのファイルに集約。
 *   - すべて純粋関数で DOM / storage 非依存（vitest で全件テスト可能）。
 *   - 入力の comment は `commentRecord.js` の StoredComment 互換最小形:
 *     `{ capturedAt: number, text: string, userId: string|null, selfPosted?: any }`。
 */

import { isStoredComment184 } from './nicoAnonymousDisplay.js';
import { summarizeViewerCommentPace } from './viewerCommentPace.js';
import { visibleCharLength } from './htmlText.js';

/**
 * @typedef {{
 *   capturedAt?: number|string|null,
 *   text?: string|null,
 *   userId?: string|null,
 *   selfPosted?: any
 * }} ReportCommentInput
 */

/**
 * @param {{ snapshot?: { broadcasterLevel?: number|null } | null, comments: ReportCommentInput[] }} input
 * @returns {{
 *   broadcasterLevel: number|null,
 *   firstCapturedAt: number|null,
 *   lastCapturedAt: number|null,
 *   durationMs: number,
 *   durationMinutes: number,
 *   commentsPerMinute: number
 * }}
 */
export function summarizeBroadcastTiming(input) {
  const snapshot = input?.snapshot ?? null;
  const comments = Array.isArray(input?.comments) ? input.comments : [];

  const lvRaw = snapshot && typeof snapshot === 'object' ? snapshot.broadcasterLevel : null;
  const broadcasterLevel =
    typeof lvRaw === 'number' && Number.isFinite(lvRaw) && lvRaw > 0 ? lvRaw : null;

  // 区間と CPM はマーケ分析と同じ決まり（viewerCommentPace.js）。来場通知・ギフト・空の行は数えない。
  const pace = summarizeViewerCommentPace(comments);
  const first = pace.firstCapturedAt;
  const last = pace.lastCapturedAt;
  const durationMs = pace.durationMs;
  const durationMinutes = durationMs / 60_000;
  const commentsPerMinute = pace.commentsPerMinute;

  return {
    broadcasterLevel,
    firstCapturedAt: first,
    lastCapturedAt: last,
    durationMs,
    durationMinutes,
    commentsPerMinute
  };
}

/**
 * @param {ReportCommentInput[]} comments
 * @returns {{
 *   totalCount: number,
 *   totalChars: number,
 *   averageChars: number,
 *   medianChars: number,
 *   maxChars: number
 * }}
 */
export function summarizeCommentBodyStats(comments) {
  const list = Array.isArray(comments) ? comments : [];
  if (!list.length) {
    return { totalCount: 0, totalChars: 0, averageChars: 0, medianChars: 0, maxChars: 0 };
  }
  /** @type {number[]} */
  const lengths = [];
  let total = 0;
  let max = 0;
  for (const c of list) {
    // 見た目の1文字で数える(「草🌱」は2字。.length だと絵文字が2字以上になっていた)
    const len = visibleCharLength(c?.text);
    lengths.push(len);
    total += len;
    if (len > max) max = len;
  }
  lengths.sort((a, b) => a - b);
  const mid = Math.floor(lengths.length / 2);
  const median =
    lengths.length % 2 === 0
      ? (lengths[mid - 1] + lengths[mid]) / 2
      : lengths[mid];
  const average = Math.round((total / lengths.length) * 100) / 100;
  return {
    totalCount: lengths.length,
    totalChars: total,
    averageChars: average,
    medianChars: median,
    maxChars: max
  };
}

/**
 * @param {ReportCommentInput[]} comments
 * @returns {{
 *   totalCount: number,
 *   numericIdCount: number,
 *   anonymous184Count: number,
 *   selfPostedCount: number,
 *   otherCount: number,
 *   unidentifiedCount: number,
 *   numericIdRatio: number,
 *   anonymous184Ratio: number
 * }}
 */
export function summarizeIdentifierStats(comments) {
  const list = Array.isArray(comments) ? comments : [];
  let numeric = 0;
  let anon = 0;
  let self = 0;
  let other = 0;
  let unidentified = 0;
  for (const c of list) {
    const uid = c?.userId == null ? '' : String(c.userId).trim();
    if (!uid) unidentified += 1;
    if (c?.selfPosted) self += 1;
    if (/^\d+$/.test(uid)) {
      numeric += 1;
    } else if (isStoredComment184(c)) {
      // v0.1.1559: 判定は正本(a: と、タイムシフトの a: 無し hashed 形)。a: 直書きだと hashed が other に落ちていた。
      // 2026-12-15: 保存行の正本 isStoredComment184(userId で決め、ID の無い行だけ is184 の印)にそろえた。
      anon += 1;
    } else {
      other += 1;
    }
  }
  const total = list.length;
  return {
    totalCount: total,
    numericIdCount: numeric,
    anonymous184Count: anon,
    selfPostedCount: self,
    otherCount: other,
    unidentifiedCount: unidentified,
    numericIdRatio: total > 0 ? Math.round((numeric / total) * 1000) / 1000 : 0,
    anonymous184Ratio: total > 0 ? Math.round((anon / total) * 1000) / 1000 : 0
  };
}
