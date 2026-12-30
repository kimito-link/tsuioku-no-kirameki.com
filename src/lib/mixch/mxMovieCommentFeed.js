/**
 * 【層】L1 小さな状態(DOM / storage / Observer は持たない)
 * 【この箱に入るもの】ミクチャの動画(/m/<番号>)のコメントと投稿者を、ページと同じ口から読む
 * 【この箱に入らないもの】配信アーカイブ(/u/…/live_archives・/official/archive)。ページにコメント欄が無い
 * 【書けるstorageキー】なし(行はメモリだけ。呼び出し側がカードの行に入れる)
 *
 * 形は 2026-12-27 に本物のページで測ったもの: GET /api-web/movies/<番号>/comments → { comments, commentsCount, hasNext, nextCursor }。
 *   20 件ずつ・新しい順・created は秒。ギフトも同じ並びに混ざり、本文(comment)が無くて item_name がある。
 *   最後のページにも nextCursor が入るので、終わりは hasNext で見る。
 */
import { createPagedCommentFeed } from '../videoWatch/pagedCommentFeed.js';
import { MX_ORIGIN, isMxUserId, mxPersonName, mxTimeMs, safeMxImageUrl } from './mxParse.js';

const PAGE_SIZE = 20;

/** @typedef {{ commentId: string, userId: string, name: string, avatarUrl: string, text: string, postedAtMs: number, giftName: string }} MxMovieRow */
/** @typedef {{ title: string, ownerId: string, ownerName: string, ownerIconUrl: string, likes?: number, followers?: number }} MxMovieInfo likes: 動画のハート / followers: 投稿者のファン数 */

/** @param {string} id */
export function mxMovieUrl(id) {
  return /^[A-Za-z0-9_-]{4,40}$/.test(id) ? `${MX_ORIGIN}/api-web/movies/${id}` : '';
}

/** @param {string} id @param {number} cursor */
export function mxMovieCommentsUrl(id, cursor) {
  const base = mxMovieUrl(id);
  if (!base) return '';
  return cursor > 0 ? `${base}/comments?cursor=${cursor}&limit=${PAGE_SIZE}` : `${base}/comments`;
}

/**
 * @param {any} json
 * @returns {import('../videoWatch/pagedCommentFeed.js').CommentPage<MxMovieRow>}
 */
export function parseMxMovieComments(json) {
  if (!Array.isArray(json?.comments)) throw new Error('mx_movie_shape');
  /** @type {MxMovieRow[]} */
  const rows = [];
  for (const c of json.comments) {
    const commentId = String(c?.id ?? '');
    const userId = String(c?.user_id ?? '');
    const giftName = String(c?.item_name ?? '').trim();
    const comment = String(c?.comment ?? '').trim();
    if (!/^\d{1,15}$/.test(commentId) || !isMxUserId(userId) || !(comment || giftName)) continue;
    rows.push({
      commentId,
      userId,
      name: mxPersonName(c.user_name, userId),
      avatarUrl: safeMxImageUrl(c.profile_image_url),
      text: comment || `${giftName}で応援しました`,
      postedAtMs: mxTimeMs(c.created),
      giftName,
    });
  }
  const total = json.commentsCount;
  return { rows, hasMore: json.hasNext === true, cursor: Number(json.nextCursor) || 0, total: Number.isInteger(total) && total >= 0 ? total : null };
}

/** @param {unknown} v */
const isCount = (v) => Number.isInteger(v) && Number(v) >= 0;

/** @param {any} json @returns {MxMovieInfo | null} */
export function parseMxMovieInfo(json) {
  const m = json?.movie;
  const ownerId = String(m?.userId ?? '');
  if (!isMxUserId(ownerId)) return null;
  return {
    title: String(m.title ?? '').trim(),
    ownerId,
    ownerName: String(m.userName ?? '').trim(),
    ownerIconUrl: safeMxImageUrl(m.profileImageUrl),
    ...(isCount(m.favCount) ? { likes: m.favCount } : {}),
    ...(isCount(json.ownerInfo?.fan) ? { followers: json.ownerInfo.fan } : {}),
  };
}

/** @param {string} url */
async function defaultFetchJson(url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(`mx_movie_${r.status}`);
  return r.json();
}

/** @param {import('../videoWatch/pagedCommentFeed.js').PagedFeedOptions & { fetchJson?: (url: string) => Promise<any> }} [deps] */
export function createMxMovieCommentFeed(deps = {}) {
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const feed = createPagedCommentFeed({ ...deps, fetchJson, pageUrl: mxMovieCommentsUrl, parsePage: parseMxMovieComments });
  let infoId = '';
  /** @type {MxMovieInfo | null} */
  let info = null;
  /** @param {string} id */
  const readInfo = async (id) => {
    if (infoId === id || !mxMovieUrl(id)) return;
    infoId = id;
    info = null;
    const got = parseMxMovieInfo(await fetchJson(mxMovieUrl(id)).catch(/** @returns {null} */ () => null));
    if (infoId !== id || !got) return;
    info = got;
    deps.onProgress?.(id);
  };
  return {
    ...feed,
    /** @param {string} id */
    ensure: async (id) => {
      await Promise.all([readInfo(id), feed.ensure(id)]);
    },
    /** @param {string} id */
    info: (id) => (infoId === id ? info : null),
  };
}
