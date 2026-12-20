/**
 * 記録済みコメントから「ユニーク投稿者（推定）」用の集計（純関数）
 */

import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';
import { excludeBroadcasterFromCommentEntries } from './excludeBroadcasterFromCommentEntries.js';
import { isViewerCommentRow } from './viewerCommentPace.js';

/**
 * @param {{ userId?: string|null|number, text?: string }|null|undefined} row
 * @returns {string} 正規化済み userId。未取得は空文字
 */
export function normalizedUserIdFromRow(row) {
  if (row == null || typeof row !== 'object') return '';
  const raw = row.userId;
  if (raw == null) return '';
  const s = String(raw).trim();
  return s;
}

/**
 * 配信者本人のコメントは数えない（HTML レポート・マーケ分析と同じ決まり。
 *   配信者の特定は aggregationBroadcasterUserId、除外は excludeBroadcasterFromCommentEntries）。
 *   broadcasterUserId が空（配信者不明）のときは誰も除かない。
 * 数えるのは視聴者のコメントだけ（マーケ分析の「総コメント数」・HTML レポートの「コメントした人」と同じ決まり、
 *   viewerCommentPace.js の isViewerCommentRow）。本文が空の行（ギフトだけ等）の人・来場のお知らせは数えない。
 *   保存した件数（記録の数）は呼び出し側が rows.length で数える（ここでは変えない）。
 *
 * @param {readonly { userId?: string|null|number, avatarUrl?: string|null }[]} rows
 * @param {{ broadcasterUserId?: string }} [opts]
 * @returns {{
 *   totalComments: number,
 *   uniqueKnownUserIds: number,
 *   commentsWithoutUserId: number,
 *   distinctAvatarUrls: number
 * }}
 */
export function summarizeRecordedCommenters(rows, opts = {}) {
  const all = Array.isArray(rows) ? rows : [];
  const bUid = String(opts?.broadcasterUserId ?? '').trim();
  // 配信者不明なら写しを作らない(コメントが多い配信で毎回の描画に全件コピーを足さない)
  const list = bUid ? excludeBroadcasterFromCommentEntries(/** @type {any[]} */ (all), bUid) : all;
  let commentsWithoutUserId = 0;
  const set = new Set();
  const avatars = new Set();
  let totalComments = 0;
  for (const row of list) {
    if (!isViewerCommentRow(row)) continue;
    totalComments += 1;
    const uid = normalizedUserIdFromRow(row);
    if (!uid) commentsWithoutUserId += 1;
    else set.add(uid);
    const av =
      row && typeof row === 'object'
        ? String(row.avatarUrl || '').trim()
        : '';
    if (isHttpOrHttpsUrl(av)) avatars.add(av);
  }
  return {
    totalComments,
    uniqueKnownUserIds: set.size,
    commentsWithoutUserId,
    distinctAvatarUrls: avatars.size
  };
}
