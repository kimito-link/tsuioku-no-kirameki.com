import { safeSlice } from '../htmlText.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画コメントの「返信」を、同じ返信かどうか見分ける鍵と、1人が受けた返信の数の決め方
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / Observer / タイマー / 画面の文言
 * 【書けるstorageキー】なし
 * 【正本宣言】返信の重ね方(鍵)と、1人が受けた返信の数はこのファイル。
 *   会場の席(videoVenueGrid.js → videoRepliesReceivedBy)と横の欄の顔の札(viewerBehaviorLiveLayout.js)が同じものを使う。
 *
 * 2026-12-22: 前は会場が「チャンネル…|本文」、横の欄が「id|本文」で別々に重ねていた。
 *   人ごとの返信(creatorReplies / viewerReplies)は本文を VIDEO_REPLY_TEXT_MAX 字で切り、
 *   コメントごとの返信(comments[].replies)はページの本文のままなので、長い返信は会場だけ2件に数え、一覧にも2回出ていた。
 */

/** 人ごとの返信(viewerBehavior.js の normalizeReply)が残す本文の長さ。鍵もここまでで比べる */
export const VIDEO_REPLY_TEXT_MAX = 180;

/**
 * 同じ返信かどうかの鍵。人は channelId → id → @ハンドル → 名前の順で最初にあるもの、本文は空白をまとめて先頭 VIDEO_REPLY_TEXT_MAX 字。
 * 人も本文も無いときは空文字(数えない)。
 * @param {any} r
 * @returns {string}
 */
export function videoReplyDedupeKey(r) {
  if (!r || typeof r !== 'object') return '';
  const text = safeSlice(String(r.text || '').replace(/\s+/g, ' ').trim(), VIDEO_REPLY_TEXT_MAX);
  const who = String(r.channelId || r.id || r.handle || r.name || '').trim();
  if (!who && !text) return '';
  return `${who}|${text}`;
}

/**
 * 人(behavior.rows の1行)が自分のコメントへ受けた返信の数。
 *   読めた返信(creatorReplies / viewerReplies / comments[].replies)を videoReplyDedupeKey で重ねた数と、
 *   コメントごとの max(ページが出した返信の数 replyCount, 読めた返信の数) の合計の、多い方(足し合わせない)。
 * @param {any} row
 * @returns {number}
 */
export function videoReplyCountOf(row) {
  const comments = Array.isArray(row?.comments) ? row.comments : [];
  const seen = new Set();
  for (const r of [
    ...(Array.isArray(row?.creatorReplies) ? row.creatorReplies : []),
    ...(Array.isArray(row?.viewerReplies) ? row.viewerReplies : []),
    ...comments.flatMap((/** @type {any} */ c) => (Array.isArray(c?.replies) ? c.replies : [])),
  ]) {
    const k = videoReplyDedupeKey(r);
    if (k) seen.add(k);
  }
  const fromComments = comments.reduce((/** @type {number} */ acc, /** @type {any} */ c) => {
    const official = Number(c?.replyCount) > 0 ? Math.floor(Number(c.replyCount)) : 0;
    const loaded = Array.isArray(c?.replies) ? c.replies.length : 0;
    return acc + Math.max(official, loaded);
  }, 0);
  return Math.max(seen.size, fromComments);
}
