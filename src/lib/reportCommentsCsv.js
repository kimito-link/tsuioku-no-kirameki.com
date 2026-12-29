/**
 * 保存コメント配列を「Excel / LibreOffice / Google Sheets で安全に開ける CSV」に変換する純関数。
 *
 * 設計（0.1.21 V: HTML レポート無料拡張で CSV ダウンロードボタンを追加）:
 *   - RFC 4180 準拠（CRLF 改行 / カンマ・引用符・改行を含む値はダブルクォートで囲む）。
 *   - **CSV インジェクション対策**: 値が `= + @ - \t` で始まる場合は先頭に
 *     シングルクォートを付加し、さらに二重引用符で囲む。Excel が
 *     `=cmd|"/C calc"!A1` のような値を関数として実行する事例を防ぐ。
 *   - 列: `#, commentNo, userId, nickname, text, vpos, is184, selfPosted, capturedAtIso, 種類, 金額, 単位`
 *     （`capturedAtIso` は ISO 8601、未取得は空欄）。
 *   - `capturedAtIso` は日本時間の時差付き(例 `2026-12-23T00:30:00.000+09:00`)。以前は UTC(末尾 Z)で、
 *     日本の0時〜8時59分のコメントの日付の欄が前の日になっていた(レポートの表の日時とも食い違った)。
 *     指す瞬間は同じなので、読み戻すと元の時刻になる。
 *   - 末尾の `種類, 金額, 単位`(2026-12-29): 応援の行(Twitch の Bits・SHOWROOM のギフト・YouTube のスーパーチャット等)の
 *     呼び名・額・単位。以前は本文(「がんばれ」「花火」)しか無く、CSV から応援だったことも額も分からなかった。
 *     前の9列の名前・順はそのまま、後ろに足すだけ(列の番号で読んでいる表計算を壊さない)。普通のコメントは3列とも空。
 *     呼び名はレポートの「応援が届いた瞬間」と同じ supportArrivalLabel(表に無い種類は記録の内訳の recordRowSupportLabel)。
 *     単位は円でない単位の正本 nativeCurrencyUnits.js、お金は通貨コード(JPY・USD)。額は桁区切りなしの数。
 */

import { isStoredComment184 } from './nicoAnonymousDisplay.js';
import { JST_OFFSET_MS } from './kouhaku/time.js';
import { supportArrivalLabel } from './platform/supportArrival.js';
import { recordRowSupportLabel } from './commentRecordBreakdown.js';
import { nativeCurrencyUnitWord } from './platform/nativeCurrencyUnits.js';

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
  'capturedAtIso',
  // ↑ ここまでの9列は名前・順を変えない。新しい列は必ずこの下(末尾)に足す。
  '種類',
  '金額',
  '単位'
]);

/** 額の代わりに人数・件数を持つ種類(レポートの「応援が届いた瞬間」の amountText と同じ単位)。 */
const COUNT_UNIT_BY_KIND = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  tw_raid: '人',
  kk_host: '人'
}));

/** @param {unknown} v @returns {number} 0 より大きい有限の数、でなければ 0 */
function positiveNumber(v) {
  if (v == null || v === '' || typeof v === 'boolean') return 0;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 応援の行の 種類・金額・単位。金額不明の名前付きギフトは text でも種類を出す。
 *   サービスは行の ytPlatform。YouTube の行はそれを持たない(ytNicoShim.js は YouTube 以外にだけ付ける)ので youtube とみなす。
 * @param {Record<string, unknown>} c
 * @returns {[string, string, string]}
 */
function supportColumns(c) {
  const kind = String(c.ytKind || '');
  if (!kind || (kind === 'text' && !c.ytGiftName)) return ['', '', ''];
  const platform = String(c.ytPlatform || '').trim().toLowerCase() || 'youtube';
  const row = { ...c, ytPlatform: platform };
  if (kind === 'text') return [supportArrivalLabel(row, platform), '', ''];
  const label = supportArrivalLabel(row, platform) || recordRowSupportLabel(row);
  if (kind === 'membership_gift') {
    const pieces = positiveNumber(c.ytGiftCount);
    return [label, pieces ? String(Math.floor(pieces)) : '', pieces ? '件' : ''];
  }
  const amount = positiveNumber(c.ytAmount);
  if (!amount) return [label, '', ''];
  const countUnit = COUNT_UNIT_BY_KIND[kind];
  if (countUnit) return [label, String(Math.floor(amount)), countUnit];
  const cur = String(c.ytCurrency || '').trim().toUpperCase();
  return [label, String(amount), nativeCurrencyUnitWord(cur) || cur];
}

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
 *   is184?: unknown,
 *   ytKind?: unknown,
 *   ytPlatform?: unknown,
 *   ytAmount?: unknown,
 *   ytCurrency?: unknown,
 *   ytGiftCount?: unknown,
 *   ytGiftName?: unknown,
 *   subEvent?: unknown
 * }} CsvCommentInput
 */

/** CSV の見出し行(改行なし)。 */
export const REPORT_COMMENTS_CSV_HEADER = HEADER_COLUMNS.join(',');

/**
 * 保存コメント1行の、`#` 以外の11列のセル(エスケープ済み・改行なし)。
 *   buildReportCommentsCsvLines と、コメントの多い配信で全件を小さく埋め込む reportAllCommentsCsv.js が同じセルを使うための共通部分。
 * @param {CsvCommentInput} c
 * @returns {string[]}
 */
export function buildReportCommentsCsvRowCells(c) {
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
  const [supportKind, supportAmount, supportUnit] = supportColumns(c);
  return [
    csvEscapeField(c.commentNo),
    csvEscapeField(uid),
    csvEscapeField(c.nickname),
    csvEscapeField(c.text),
    vposStr,
    is184 ? 'true' : 'false',
    selfPosted ? 'true' : 'false',
    csvEscapeField(at),
    csvEscapeField(supportKind),
    csvEscapeField(supportAmount),
    csvEscapeField(supportUnit)
  ];
}

/**
 * 保存コメント配列の [from, to) の行を、CSV の1行ずつ(改行なし)にする。`#` 列は配列の中の位置 + 1。
 * @param {CsvCommentInput[]} list
 * @param {number} from
 * @param {number} to
 * @returns {string[]}
 */
export function buildReportCommentsCsvLines(list, from, to) {
  const rows = [];
  for (let i = from; i < to; i++) {
    rows.push(`${i + 1},${buildReportCommentsCsvRowCells(list[i] || {}).join(',')}`);
  }
  return rows;
}

/**
 * @param {CsvCommentInput[] | null | undefined} comments
 * @returns {string}
 */
export function buildReportCommentsCsv(comments) {
  const list = Array.isArray(comments) ? comments : [];
  const rows = [REPORT_COMMENTS_CSV_HEADER, ...buildReportCommentsCsvLines(list, 0, list.length)];
  return rows.join('\r\n') + '\r\n';
}
