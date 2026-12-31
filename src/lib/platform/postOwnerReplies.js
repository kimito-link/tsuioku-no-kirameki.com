/**
 * 投稿した本人が返信した数。読めたコメントの中の返信だけを数える。
 *   返信に「投稿した本人」の印を付けられるのは YouTube と Instagram だけ。ほかのサービスは 0 件と書かずに「確認できず」にする。
 */

/** 記録の行と、画面のスレッドから足した行で、返信の印の持ち方が違う。 @param {any} c */
const isReplyRow = (c) => c?.isReply === true || Number(c?.replyLevel) > 0 || !!c?.parentId;

/**
 * 本人の返信が 1 件も無いとき、「無い」と言い切れるか。
 *   Instagram は投稿した人のアカウントと突き合わせて印を付けるので、その人が分かれば言える。
 *   YouTube はページの印を写すだけで、印の無い行は「本人でない」と「印を読めなかった」を区別できない。印を1つでも読めたときだけ言える。
 * @param {readonly any[]} rows @param {{ platformId: string, ownerKnown: boolean }} opts
 */
function canSayNone(rows, { platformId, ownerKnown }) {
  if (platformId === 'instagram') return ownerKnown;
  return platformId === 'youtube' && rows.some((c) => c?.isCreator === true);
}

/**
 * @param {readonly any[] | null | undefined} comments 記録の行(isReply か replyLevel か parentId・isCreator)
 * @param {{ platformId: string, ownerKnown: boolean }} opts ownerKnown: 投稿した人がだれか読めている
 * @returns {{ read: number, byOwner: number | null }} byOwner は数えられないとき null
 */
export function countOwnerReplies(comments, opts) {
  const rows = comments || [];
  const replies = rows.filter(isReplyRow);
  const byOwner = replies.filter((c) => c.isCreator === true).length;
  return { read: replies.length, byOwner: byOwner > 0 || canSayNone(rows, opts) ? byOwner : null };
}

/** @param {{ read: number, byOwner: number | null }} count */
export function ownerRepliesText({ read, byOwner }) {
  if (!read) return '未取得（返信がまだ読めていません）';
  const total = `${read.toLocaleString('ja-JP')} 件`;
  return byOwner == null ? `確認できず（読めた返信は ${total}）` : `${byOwner.toLocaleString('ja-JP')} 件（読めた返信 ${total}のうち）`;
}
