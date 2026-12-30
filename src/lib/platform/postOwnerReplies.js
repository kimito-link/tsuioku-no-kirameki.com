/**
 * 投稿した本人が返信した数。読めたコメントの中の返信だけを数える。
 *   返信に「投稿した本人」の印を付けられるのは YouTube と Instagram だけ。ほかのサービスは 0 件と書かずに「確認できず」にする。
 */

const OWNER_MARKED = new Set(['youtube', 'instagram']);

/**
 * @param {readonly any[] | null | undefined} comments 記録の行(isReply・isCreator)
 * @param {{ platformId: string, ownerKnown: boolean }} opts ownerKnown: 投稿した人がだれか読めている
 * @returns {{ read: number, byOwner: number | null }} byOwner は数えられないとき null
 */
export function countOwnerReplies(comments, opts) {
  const replies = (comments || []).filter((c) => c?.isReply === true);
  const byOwner = replies.filter((c) => c.isCreator === true).length;
  const countable = OWNER_MARKED.has(opts.platformId) && (byOwner > 0 || opts.ownerKnown);
  return { read: replies.length, byOwner: countable ? byOwner : null };
}

/** @param {{ read: number, byOwner: number | null }} count */
export function ownerRepliesText({ read, byOwner }) {
  if (!read) return '未取得（返信がまだ読めていません）';
  const total = `${read.toLocaleString('ja-JP')} 件`;
  return byOwner == null ? `確認できず（読めた返信は ${total}）` : `${byOwner.toLocaleString('ja-JP')} 件（読めた返信 ${total}のうち）`;
}
