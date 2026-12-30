/**
 * 【責務】TikTok の動画(録画)のコメントを、ページと同じ一覧の口(/api/comment/list/)から 20 件ずつ読む。
 *   開いたときに最初の 1 ページ、続きは会場・横の欄を下まで送ったとき(続きを読む)だけ。タイマー・Observer は無い。
 * 【読めるもの】同じオリジンの一覧の口(ログイン不要・実測 2026-12-04: 署名なしでも 200 / 20 件 / has_more)
 * 【書けるstorageキー】なし(行はメモリだけ。呼び出し側がカードの行に入れる)
 * 【外へ送るもの】なし(TikTok 自身の一覧を読むだけ)
 */

import { createPagedCommentFeed } from '../videoWatch/pagedCommentFeed.js';
import { safeTtImageUrl } from './ttParse.js';

/** 1 ページの件数(ページ自身と同じ) */
export const TT_VOD_PAGE_SIZE = 20;
/**
 * @typedef {{ commentId: string, uid: string, uniqueId: string, nickname: string, avatarUrl: string, text: string, postedAtMs: number, likeCount?: number, replyCount?: number, followerCount?: number }} TtVodRow
 */

/** @param {string} videoId @param {number} cursor */
export function ttCommentListUrl(videoId, cursor) {
  const id = String(videoId || '').trim();
  if (!/^\d{5,25}$/.test(id)) return '';
  const c = Math.max(0, Math.floor(Number(cursor) || 0));
  return `/api/comment/list/?aweme_id=${id}&cursor=${c}&count=${TT_VOD_PAGE_SIZE}&aid=1988`;
}

/**
 * 一覧の返事から行を作る(形が違うものは捨てる)。コメントが無いとき TikTok は comments に null を入れて status_code 0 を返す。
 *   番号が 0 でない返事(空の一覧が付くことがある)や、どちらでもない返事(混み合い・断りなど)は読み終わりではなく失敗にして、あとで読み直せるようにする。
 * @param {any} json
 * @returns {{ rows: TtVodRow[], hasMore: boolean, cursor: number, total: number | null }}
 */
export function ttVodRowsFromCommentList(json) {
  const none = json?.comments === null && json.status_code === 0;
  if ((json?.status_code ?? 0) !== 0 || (!none && !Array.isArray(json?.comments))) throw new Error('tt_comment_list_shape');
  const list = none ? [] : json.comments;
  /** @type {TtVodRow[]} */
  const rows = [];
  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const u = c.user && typeof c.user === 'object' ? c.user : null;
    const commentId = String(c.cid || '').trim();
    const uid = String(u?.uid || '').trim();
    const uniqueId = String(u?.unique_id || '').trim();
    if (!commentId || !(uid || uniqueId)) continue;
    const t = Number(c.create_time);
    const digg = Number(c.digg_count);
    const repTotal = Number(c.reply_comment_total);
    const fcRaw = u?.follower_count;
    const fcNum = typeof fcRaw === 'number' ? fcRaw : (typeof fcRaw === 'string' && /^\d{1,10}$/.test(fcRaw.trim()) ? Number(fcRaw.trim()) : NaN);
    const followerCount = Number.isInteger(fcNum) && fcNum >= 0 && fcNum <= 2_000_000_000 ? fcNum : null;
    rows.push({
      commentId,
      uid,
      uniqueId,
      nickname: String(u?.nickname || uniqueId || '').trim(),
      avatarUrl: safeTtImageUrl(Array.isArray(u?.avatar_thumb?.url_list) ? String(u.avatar_thumb.url_list[0] || '') : ''),
      text: String(c.text || ''),
      postedAtMs: t > 1e12 ? Math.floor(t) : t > 1e9 ? Math.floor(t * 1000) : 0,
      ...(Number.isFinite(digg) && digg > 0 ? { likeCount: Math.floor(digg) } : {}),
      ...(Number.isFinite(repTotal) && repTotal > 0 ? { replyCount: Math.floor(repTotal) } : {}),
      ...(followerCount != null ? { followerCount } : {}),
    });
  }
  const total = Number(json?.total);
  return {
    rows,
    hasMore: Number(json?.has_more) === 1 || json?.has_more === true,
    cursor: Math.max(0, Math.floor(Number(json?.cursor) || 0)),
    total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : null,
  };
}

/** @param {string} url */
async function defaultFetchJson(url) {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`tt_comment_list_${r.status}`);
  return r.json();
}

/** @param {import('../videoWatch/pagedCommentFeed.js').PagedFeedOptions & { fetchJson?: (url: string) => Promise<any> }} [deps] */
export function createTtVodCommentFeed(deps = {}) {
  return createPagedCommentFeed({ ...deps, fetchJson: deps.fetchJson || defaultFetchJson, pageUrl: ttCommentListUrl, parsePage: ttVodRowsFromCommentList });
}
