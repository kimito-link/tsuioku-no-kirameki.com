/**
 * 保存コメント配列を「Excel / LibreOffice / Google Sheets で安全に開ける CSV」に変換する純関数。
 *
 * 設計（0.1.21 V: HTML レポート無料拡張で CSV ダウンロードボタンを追加）:
 *   - RFC 4180 準拠（CRLF 改行 / カンマ・引用符・改行を含む値はダブルクォートで囲む）。
 *   - **CSV インジェクション対策**: 値が `= + @ - \t` で始まる場合は先頭に
 *     シングルクォートを付加し、さらに二重引用符で囲む。Excel が
 *     `=cmd|"/C calc"!A1` のような値を関数として実行する事例を防ぐ。
 *   - 列: `#, commentNo, userId, nickname, text, vpos, is184, selfPosted, capturedAtIso`
 *     （`capturedAtIso` は ISO 8601、未取得は空欄）。
 *   - `capturedAtIso` は日本時間の時差付き(例 `2026-12-23T00:30:00.000+09:00`)。以前は UTC(末尾 Z)で、
 *     日本の0時〜8時59分のコメントの日付の欄が前の日になっていた(レポートの表の日時とも食い違った)。
 *     指す瞬間は同じなので、読み戻すと元の時刻になる。
 */

import { isStoredComment184 } from './nicoAnonymousDisplay.js';
import { JST_OFFSET_MS } from './kouhaku/time.js';

/**
 * epoch ms → 日本時間の ISO 8601(`YYYY-MM-DDTHH:mm:ss.sss+09:00`)。
 * @param {number} ms
 */
function toJstIso(ms) {
  return `${new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 23)}+09:00`;
}

const HEADER_COLUMNS = Object.freeze([
  '#',
  'commentNo',
  'userId',
  'nickname',
  'text',
  'vpos',
  'is184',
  'selfPosted',
  'capturedAtIso'
]);

/**
 * CSV 1 セルを RFC 4180 + Excel injection 対策でエスケープする。
 * @param {unknown} value
 * @returns {string}
 */
export function csvEscapeField(value) {
  if (value == null) return '';
  let s = String(value);
  // 頭が = + - @ タブ CR なら Excel が式にするので「'」を足す(CR は応援者 CSV の csvCell も同じく足している)
  const startsWithFormula = /^[=+\-@\t\r]/.test(s);
  if (startsWithFormula) s = `'${s}`;
  const needsQuotes = startsWithFormula || /[",\r\n]/.test(s);
  if (!needsQuotes) return s;
  const inner = s.replace(/"/g, '""');
  return `"${inner}"`;
}

/**
 * @typedef {{
 *   commentNo?: unknown,
 *   userId?: unknown,
 *   nickname?: unknown,
 *   text?: unknown,
 *   vpos?: unknown,
 *   capturedAt?: unknown,
 *   selfPosted?: unknown,
 *   is184?: unknown
 * }} CsvCommentInput
 */

/**
 * @param {CsvCommentInput[] | null | undefined} comments
 * @returns {string}
 */
export function buildReportCommentsCsv(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const rows = [HEADER_COLUMNS.join(',')];
  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    const uid = c.userId == null ? '' : String(c.userId);
    // is184 列は保存行の正本 isStoredComment184(レポートの内訳「匿名（184）」と同じ)。列名・列順は不変。
    // userId の無い行は保存された is184 の印を使う(以前は uid だけで決め、内訳と食い違っていた)。
    const is184 = isStoredComment184(c);
    const selfPosted = Boolean(c.selfPosted);
    const at = typeof c.capturedAt === 'number' && Number.isFinite(c.capturedAt) && c.capturedAt > 0
      ? toJstIso(c.capturedAt)
      : '';
    const vposStr =
      typeof c.vpos === 'number' && Number.isFinite(c.vpos) ? String(c.vpos) : '';
    const cells = [
      String(i + 1),
      csvEscapeField(c.commentNo),
      csvEscapeField(uid),
      csvEscapeField(c.nickname),
      csvEscapeField(c.text),
      vposStr,
      is184 ? 'true' : 'false',
      selfPosted ? 'true' : 'false',
      csvEscapeField(at)
    ];
    rows.push(cells.join(','));
  }
  return rows.join('\r\n') + '\r\n';
}
