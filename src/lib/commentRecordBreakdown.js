/**
 * v0.1.627: コメント記録カードの「内訳」表示用・純関数。
 *
 * ユーザー証言「コメント記録の数があわないし、何処に反映されているかわからない レポートとPOPに」
 * の解消用。`公式 N / 記録 M` の M が何で構成されているかを目に見える形で出すための集計。
 *
 * 設計判断:
 *   - ギフト/広告(nicoad) は persistableCommentRow.js:32-36 で**保存時点で除外済み**のため、
 *     記録には含まれない。よって本関数の対象は「保存された後の rows」のみ。
 *   - 内訳カテゴリ:
 *       normal           - 通常コメント(一般人 + 配信者本人含む応援系)
 *       interestArrival  - ニコ生の来場通知（好きなタグ・大百科・放送者の好み・放送者のサポーター）。
 *                          公式どうしは時刻が違えばそれぞれ。約2秒で1回なのは公式と画面の二重だけ。
 *       followNotice     - フォロー通知(ページが出したときだけ。コメント件数には入れない)
 *       otherSystem      - その他システムメッセージ(運営アナウンス等)
 *       paid             - ニコ生以外でコメントと同じ記録に入る有料の応援(TikTok のギフト・YouTube のスパチャ・
 *                          メンバー・Twitch の Bits 等)。ニコ生のギフトは記録に入らないので 0 のまま。
 *                          以前は「通常」に数えていた(2026-12-05 TikTok 実ページ: 記録41のうちギフト37が「通常 41」)。
 *   - 「ギフト・広告は別カウント」をユーザーに明示するため、合計テキスト表示側で
 *     "ギフト・広告は別カードを参照" を出すのが UX 上の正解。
 *
 * @module commentRecordBreakdown
 */

import { createArrivalNoticeGate, niconicoArrivalSentence } from './arrivalNoticeRows.js';

/** 記録の行の kind のうち、有料の応援(ギフト等)。どのサービスの入口もこの名前で書く。 */
const PAID_ROW_KINDS = new Set(['superchat', 'sticker', 'superthanks', 'membership', 'membership_gift']);

/** @param {unknown} kind */
export function isPaidRecordKind(kind) {
  return PAID_ROW_KINDS.has(String(kind || ''));
}

/**
 * @typedef {{
 *   total: number,
 *   normal: number,
 *   interestArrival: number,
 *   followNotice: number,
 *   otherSystem: number,
 *   paid?: number
 * }} CommentRecordBreakdown
 */

/**
 * 保存されたコメント配列の内訳を集計する。
 *
 * @param {readonly object[]} comments 保存後の rows(各々 `{text, commentType?, isSystem?}` を持つ想定)
 * @returns {CommentRecordBreakdown}
 */
export function summarizeCommentRecordBreakdown(comments) {
  let interestArrival = 0;
  let followNotice = 0;
  let otherSystem = 0;
  let normal = 0;
  let paid = 0;
  const total = Array.isArray(comments) ? comments.length : 0;
  if (!total) {
    return { total: 0, normal: 0, interestArrival: 0, followNotice: 0, otherSystem: 0, paid: 0 };
  }
  const arrivalGate = createArrivalNoticeGate();
  for (const c of comments) {
    if (!c || typeof c !== 'object') continue;
    const arrival = arrivalGate.accept(c);
    if (arrival === 'count') {
      interestArrival += 1;
      continue;
    }
    if (arrival === 'dup') continue;
    const commentType = /** @type {any} */ (c).commentType;
    const kind = String(/** @type {any} */ (c).ytKind || /** @type {any} */ (c).kind || '');
    if (commentType === 'followNotice' || kind === 'follow') {
      followNotice += 1;
      continue;
    }
    if (isPaidRecordKind(kind)) {
      paid += 1;
      continue;
    }
    const isSystem = /** @type {any} */ (c).isSystem === true;
    if (commentType === 'generalSystemMessage' || isSystem) {
      otherSystem += 1;
      continue;
    }
    normal += 1;
  }
  return { total, normal, interestArrival, followNotice, otherSystem, paid };
}

/**
 * v0.1.2256: 記録の1行を内訳の分類に振り分ける(記録の行ごとの正本・summarizeCommentRecordBreakdown と同じ判定)。
 *   来場の二重受信(約2秒の窓)も、記録に入っている1行なので「興味来場」に数える(内訳の合計=記録の数)。
 * @param {unknown} row
 * @returns {'interestArrival'|'followNotice'|'otherSystem'|'paid'|'normal'}
 */
export function classifyRecordRow(row) {
  const c = /** @type {any} */ (row && typeof row === 'object' ? row : {});
  if (niconicoArrivalSentence(c)) return 'interestArrival';
  const kind = String(c.ytKind || c.kind || '');
  if (c.commentType === 'followNotice' || kind === 'follow') return 'followNotice';
  if (isPaidRecordKind(kind)) return 'paid';
  if (c.commentType === 'generalSystemMessage' || c.isSystem === true) return 'otherSystem';
  return 'normal';
}

/**
 * 内訳を popup の sub 行用テキストに整形する。0 件カテゴリは省略。
 * v0.1.628: 「全部 normal なら空文字」設計を撤廃(ユーザー証言「何処に反映されているか
 *   わからない」)。total > 0 なら常に「内訳: 通常 N」だけでも出して、機能の有無を
 *   ユーザーが確認できるようにする。
 * v0.1.685: broadcasterCount を受け取り「配信者 N」を表示。配信者コメントは記録に保存
 *   されるが表示から除外されるため、countToShow との差がユーザーに不透明だった問題を解消。
 *
 * @param {CommentRecordBreakdown} breakdown
 * @param {{ broadcasterCount?: number }} [opts]
 * @returns {string}
 */
export function formatCommentRecordBreakdownLine(breakdown, opts = {}) {
  if (!breakdown || breakdown.total <= 0) return '';
  /** @type {string[]} */
  const parts = [];
  if (breakdown.normal > 0) parts.push(`通常 ${breakdown.normal.toLocaleString('ja-JP')}`);
  const paidN = Number(breakdown.paid) || 0;
  if (paidN > 0) parts.push(`ギフト等 ${paidN.toLocaleString('ja-JP')}`);
  if (breakdown.interestArrival > 0) {
    parts.push(`興味来場 ${breakdown.interestArrival.toLocaleString('ja-JP')}`);
  }
  if (breakdown.followNotice > 0) {
    parts.push(`フォロー通知 ${breakdown.followNotice.toLocaleString('ja-JP')}`);
  }
  if (breakdown.otherSystem > 0) {
    parts.push(`システム ${breakdown.otherSystem.toLocaleString('ja-JP')}`);
  }
  const bc = Number(opts && opts.broadcasterCount);
  if (Number.isFinite(bc) && bc > 0) {
    parts.push(`配信者 ${bc.toLocaleString('ja-JP')}`);
  }
  if (!parts.length) return '';
  return `内訳: ${parts.join(' / ')}`;
}
