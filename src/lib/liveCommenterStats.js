/**
 * 記録済みコメントから「ユニーク投稿者（推定）」用の集計（純関数）
 */

import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';
import { isViewerCommentRow } from './viewerCommentPace.js';
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';

/** 大きな記録で使う控えの下限(小さい配信は毎回数える)。 */
const COMMENTERS_FOLD_MIN_ROWS = 5000;

/**
 * 1行を集計に足す。
 * @param {{ total: number, noId: number, ids: Set<string>, avatars: Set<string> }} st
 * @param {any} row
 */
function addCommenterRow(st, row) {
  if (!isViewerCommentRow(row)) return;
  st.total += 1;
  const uid = normalizedUserIdFromRow(row);
  if (!uid) st.noId += 1;
  else st.ids.add(uid);
  const av = String(row.avatarUrl || '').trim();
  if (isHttpOrHttpsUrl(av)) st.avatars.add(av);
}

/** @param {string} broadcasterUid 数えない人 */
function createCommentersFold(broadcasterUid) {
  return createAppendOnlyRowsFold({
    init: () => ({ total: 0, noId: 0, ids: /** @type {Set<string>} */ (new Set()), avatars: /** @type {Set<string>} */ (new Set()) }),
    step: (st, row) => {
      if (!broadcasterUid || normalizedUserIdFromRow(row) !== broadcasterUid) addCommenterRow(st, row);
    },
    minRows: COMMENTERS_FOLD_MIN_ROWS
  });
}

/** 配信者が分かった・変わったら作り直す(除く人が変わると全員の数え直しになる)。 */
let commentersFoldOwner = '';
let commentersFold = createCommentersFold('');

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
  if (bUid !== commentersFoldOwner) {
    commentersFoldOwner = bUid;
    commentersFold = createCommentersFold(bUid);
  }
  // 横の欄は数秒ごとに呼ぶ。増えた行だけ数える(記録10万件で1回ごとに全員を数え直していた・2026-12-27)
  const st = commentersFold.fold(all);
  return {
    totalComments: st.total,
    uniqueKnownUserIds: st.ids.size,
    commentsWithoutUserId: st.noId,
    distinctAvatarUrls: st.avatars.size
  };
}
