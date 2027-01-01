/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】書き出しの記録(動画のカード・コメントの行)を、igPostReport.js の入力の形にそろえること
 * 【この箱に入らないもの】集計・HTML(igPostReport.js)・fetch / storage / DOM / chrome.*
 */

/** 保存の番号「ig:人#c番号」と素の番号を、同じ番号にする。 @param {unknown} raw */
const commentNumber = (raw) => String(raw ?? '').trim().replace(/^ig:.*#c/, '');

/**
 * @param {{
 *   videoReport?: { title?: string, ownerName?: string, ownerId?: string, head?: any, facts?: any } | null,
 *   comments?: readonly any[],
 *   postedAtMs?: number | null,
 *   nowMs?: number,
 *   profileHtml?: string,
 *   compareHtml?: string,
 *   followerTextOf?: (userId: string) => string,
 * }} src postedAtMs: 時刻まで分かるときだけ渡す。facts.publishedText は世界標準時の日付なので、日本では1日ずれることがある
 * @returns {import('./igPostReport.js').IgPostReportInput}
 */
export function igPostReportInput(src) {
  const report = src?.videoReport || {};
  const facts = report.facts || {};
  const rows = (src?.comments || []).filter((c) => c && typeof c === 'object');
  return {
    // 投稿を読み切る前のページの題は、サービス名の「Instagram」だけになる。投稿の題として扱わない
    title: String(report.title || '').trim() === 'Instagram' ? '' : String(report.title || ''),
    caption: String(report.head?.description || ''),
    postedText: String(facts.publishedText || ''),
    creatorUsername: String(report.ownerId || rows.find((c) => c.isCreator === true)?.login || ''),
    creatorName: String(report.ownerName || report.head?.channelName || ''),
    postedAtMs: src?.postedAtMs ?? null,
    nowMs: src?.nowMs,
    metrics: {
      likes: facts.likeCount ?? null,
      comments: facts.commentCount ?? null,
      shares: facts.shares ?? null,
      reposts: facts.reposts ?? null,
      views: facts.viewCount ?? null,
    },
    comments: rows.map((c) => ({
      commentId: commentNumber(c.commentId || c.id),
      parentId: commentNumber(c.parentId),
      username: String(c.login || ''),
      name: String(c.name || c.nickname || ''),
      avatarUrl: String(c.avatarUrl || ''),
      userId: String(c.userId || ''),
      followerText: src?.followerTextOf?.(String(c.userId || '')) || '',
      text: String(c.text || ''),
      postedAtMs: Number(c.capturedAt) || 0,
      ...(c.isCreator === true ? { isCreator: true } : {}),
    })),
    profileHtml: String(src?.profileHtml || ''),
    compareHtml: String(src?.compareHtml || ''),
  };
}
