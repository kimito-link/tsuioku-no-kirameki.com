/**
 * popup normalizeStoredCommentEntries 用: 同一キー重複行のマージ（PII を増やさずフラグのみ統合）
 */

import { normalizeCommentText, isOfficialCommentNo, isServerCommentRow, mergeNdgrIntoDomRow } from './commentRecord.js';

/** @param {string} text */
function storyCommentTextPenalty(text) {
  const s = normalizeCommentText(text).replace(/\n+/g, ' ').trim();
  if (!s) return Number.POSITIVE_INFINITY;
  const numberedTokens =
    s.match(/(?:^|[\s\u3000])\d{3,9}(?=\s+\S)/g)?.length || 0;
  return s.length + Math.max(0, numberedTokens - 1) * 240;
}

/**
 * 同一 commentNo 等の重複バリアントを 1 行にまとめる。
 * avatarObserved はどちらかが true なら true を保持（後から観測フラグが付いた行を落とさない）。
 *
 * @param {Record<string, unknown>} prev
 * @param {Record<string, unknown>} next
 * @returns {Record<string, unknown>}
 */
export function mergeStoredCommentDedupeVariants(prev, next) {
  // ★同じ公式番号の画面の行と通信の行は、どちらが先でも通信の版(本文・vpos・時刻)に、画面だけの名前・顔を残す
  //   (ndgrSameNoUpgrade.js)。id と並びは先の行のまま。
  const prevServer = isServerCommentRow(prev);
  if (prevServer !== isServerCommentRow(next) && isOfficialCommentNo(prev.commentNo) && String(prev.commentNo).trim() === String(next.commentNo ?? '').trim()) {
    const merged = prevServer ? mergeNdgrIntoDomRow(next, prev) : mergeNdgrIntoDomRow(prev, next);
    return { ...merged, ...('id' in prev ? { id: prev.id } : {}), ...(prev.selfPosted || next.selfPosted ? { selfPosted: true } : {}) };
  }
  const prevText = normalizeCommentText(prev.text);
  const nextText = normalizeCommentText(next.text);
  const preferNextText =
    Boolean(nextText) &&
    storyCommentTextPenalty(nextText) < storyCommentTextPenalty(prevText);
  const userId =
    String(next.userId || '').trim() || String(prev.userId || '').trim() || null;
  const nickname =
    String(next.nickname || '').trim() || String(prev.nickname || '').trim() || '';
  const avatarUrl =
    String(next.avatarUrl || '').trim() || String(prev.avatarUrl || '').trim() || '';
  const selfPosted = Boolean(prev.selfPosted) || Boolean(next.selfPosted);
  const avatarObserved =
    Boolean(prev.avatarObserved) || Boolean(next.avatarObserved);
  return {
    ...prev,
    ...(prev.vpos == null && next.vpos != null ? { vpos: next.vpos } : {}),
    ...(preferNextText ? { text: nextText || prevText } : {}),
    ...(userId ? { userId } : { userId: null }),
    ...(nickname ? { nickname } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(selfPosted ? { selfPosted: true } : {}),
    ...(avatarObserved ? { avatarObserved: true } : {})
  };
}
