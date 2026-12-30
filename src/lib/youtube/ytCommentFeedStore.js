// ytCommentFeedStore.js — 隔離された世界(content script)で、YouTube 動画のコメントを全部ためておく入れ物。
// v0.1.2303(council/yt-all-comments-PLAN.md)。ページの世界(ytCommentFeedPage.js)が YouTube のコメントの続きの応答を
//   読んで postMessage で渡してくる。ここでは commentId で重複を除き、届いた順に並べるだけ(通信・タイマー・Observer なし)。
//   持つのは「いま見ている動画」1本だけ(別の動画に移ったら捨てる)。

import { giftRowUnits } from './ytMembershipGift.js';
import { isYtChannelId } from './ytVideoWatchMeta.js';

/** 1 動画でためるコメントの上限(これを超えたら足さない・正直に「読み込み済み N 件」と出す) */
export const YT_COMMENT_FEED_MAX = 20000;
/** ページの世界 → 隔離された世界の postMessage の印 */
export const YT_COMMENT_FEED_MSG = 'nl-yt-comment-feed';
/** 隔離された世界 → ページの世界の合図(CustomEvent・detail は '<mode>:<videoId>' の文字列) */
export const YT_COMMENT_FEED_LOAD_EVENT = 'nl-yt-comment-feed-load';
/** 別窓の会場 → 視聴タブの content script へ送る合図の型(v0.1.2304) */
export const YT_COMMENT_FEED_TAB_MSG = 'NLS_YT_COMMENT_FEED_LOAD';

/**
 * @typedef {{ loading: boolean, mode: string, done: boolean, error: string, hasMore: boolean }} YtCommentFeedState
 */

export function createYtCommentFeedStore(opts = {}) {
  const max = Number.isFinite(Number(/** @type {any} */ (opts).max)) ? Math.max(1, Number(/** @type {any} */ (opts).max)) : YT_COMMENT_FEED_MAX;
  let videoId = '';
  /** @type {Map<string, Record<string, any>>} */
  let rows = new Map();
  /** @type {number | null} */
  let total = null;
  let version = 0;
  /** @type {YtCommentFeedState} */
  let state = { loading: false, mode: '', done: false, error: '', hasMore: false };
  /** @type {Record<string, any>[] | null} */
  let listCache = null;

  const reset = (/** @type {string} */ vid) => {
    videoId = vid;
    rows = new Map();
    total = null;
    state = { loading: false, mode: '', done: false, error: '', hasMore: false };
    listCache = null;
    version += 1;
  };

  return {
    /**
     * ページの世界からの知らせを1つ受け取る。形が違えば何もしない。
     * @param {any} msg
     * @returns {boolean} 中身が変わったら true
     */
    accept(msg) {
      if (!msg || typeof msg !== 'object' || msg.source !== YT_COMMENT_FEED_MSG) return false;
      const vid = typeof msg.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(msg.videoId) ? msg.videoId : '';
      if (!vid) return false;
      if (vid !== videoId) reset(vid);
      let changed = false;
      const list = Array.isArray(msg.comments) ? msg.comments : [];
      for (const r of list) {
        if (rows.size >= max) break;
        if (!r || typeof r !== 'object' || typeof r.commentId !== 'string' || !r.commentId) continue;
        const prev = rows.get(r.commentId);
        if (prev) {
          // 同じコメントがもう一度来た(並べ替え・自分で読んだ分と YouTube の分の重なり)。新しい値で上書きするが順は保つ
          rows.set(r.commentId, { ...prev, ...r, ...(!r.avatarUrl && prev.avatarUrl ? { avatarUrl: prev.avatarUrl } : {}) });
        } else {
          rows.set(r.commentId, r);
        }
        changed = true;
      }
      const t = Number(msg.total);
      if (Number.isFinite(t) && t >= 0 && t !== total) {
        total = Math.floor(t);
        changed = true;
      }
      if (msg.state && typeof msg.state === 'object') {
        const s = msg.state;
        const next = {
          loading: s.loading === true,
          mode: typeof s.mode === 'string' ? s.mode.slice(0, 10) : '',
          done: s.done === true,
          error: typeof s.error === 'string' ? s.error.slice(0, 40) : '',
          hasMore: s.hasMore === true,
        };
        if (JSON.stringify(next) !== JSON.stringify(state)) {
          state = next;
          changed = true;
        }
      }
      if (changed) {
        version += 1;
        listCache = null;
      }
      return changed;
    },
    /** @param {string} vid いまの動画(違えば空にする) */
    forVideo(vid) {
      if (vid && vid !== videoId) reset(vid);
    },
    videoId: () => videoId,
    version: () => version,
    size: () => rows.size,
    total: () => total,
    state: () => state,
    full: () => rows.size >= max,
    /** 届いた順のコメント(同じ配列を使い回す・中身を変えないこと) */
    list() {
      if (!listCache) listCache = [...rows.values()];
      return listCache;
    },
  };
}

/**
 * 同じ人の行を同じ ID にそろえる。続きのデータの行は UC… と @ハンドルの両方を持つが、画面から読んだ行は
 *   @ハンドルしか無い。そのまま数えると1人が2人になり、応援者トップに同じ顔が並ぶ。
 *   両方を持つ行が1つでもあれば、その @ハンドルの行に UC… を付ける(名前だけでは同じ人とみなさない)。
 * @param {readonly Record<string, any>[]} rows
 * @returns {Record<string, any>[]} 直す行が無ければ同じ行の並び
 */
export function unifyYtCommentPersonIds(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const handleOf = (/** @type {any} */ r) => {
    const h = String(r?.handle || r?.channelId || '').trim().toLowerCase();
    return h.startsWith('@') ? h : '';
  };
  /** @type {Map<string, string>} */
  const channelIdByHandle = new Map();
  for (const r of list) {
    const handle = handleOf(r);
    if (handle && isYtChannelId(r.channelId)) channelIdByHandle.set(handle, r.channelId);
  }
  return list.map((r) => {
    if (!r || isYtChannelId(r.channelId)) return r;
    const channelId = channelIdByHandle.get(handleOf(r));
    return channelId ? { ...r, channelId, ...(r.id && String(r.id).startsWith('@') ? { id: channelId } : {}) } : r;
  });
}

/**
 * コメントの行から、投稿者(1人1行)を作る。並びはコメントの並び(最初に出てきた順)。
 *   YtVideoCommentAuthor と同じ形(ytVideoWatchMeta.js)。数は作らない(書いた回数は読めた行の数)。
 * @param {readonly Record<string, any>[]} comments
 * @returns {Record<string, any>[]}
 */
export function ytAuthorsFromCommentRows(comments) {
  /** @type {Map<string, Record<string, any>>} */
  const by = new Map();
  for (const c of Array.isArray(comments) ? comments : []) {
    if (!c || typeof c !== 'object') continue;
    let key = String(c.channelId || c.handle || (c.name ? `name:${c.name}` : '')).trim();
    // 2026-12-30: 前に保存した TikTok の行は、数字だけのユーザー名でも channelId が tt:<数字>。login がその数字と同じなら tt:@<数字> としてまとめ、uid がその数字の別人と1人にしない
    const ttLogin = String(c.login || '').trim().replace(/^@/, '');
    if (/^tt:\d+$/.test(key) && ttLogin && key.slice(3) === ttLogin) key = `tt:@${ttLogin}`;
    if (!key) continue;
    const prev = by.get(key);
    const gifts = c.paid === true ? Math.max(1, Math.floor(giftRowUnits(c))) : 0;
    if (!prev) {
      by.set(key, {
        channelId: key.startsWith('tt:@') ? key : String(c.channelId || ''),
        handle: String(c.handle || ''),
        ...(String(c.login || '').trim() ? { login: String(c.login).trim() } : {}),
        name: String(c.name || ''),
        amount: null,
        currency: '',
        ...(c.avatarUrl ? { avatarUrl: String(c.avatarUrl) } : {}),
        ...(c.commentId ? { commentId: String(c.commentId) } : {}),
        commentCount: 1,
        ...(gifts ? { giftCount: gifts } : {}),
        ...(c.postedAtMs ? { postedAtMs: c.postedAtMs } : {}),
        ...(c.pageAgeMs != null ? { pageAgeMs: c.pageAgeMs } : {}),
        ...(c.heart === true && Number(c.replyLevel) === 0 ? { creatorHeart: true } : {}),
        ...(c.verified === true ? { verified: true } : {}),
      });
      continue;
    }
    prev.commentCount = (Number(prev.commentCount) || 0) + 1;
    if (gifts) prev.giftCount = (prev.giftCount || 0) + gifts;
    if (!prev.avatarUrl && c.avatarUrl) prev.avatarUrl = String(c.avatarUrl);
    if (!prev.login && String(c.login || '').trim()) prev.login = String(c.login).trim();
    if (c.verified === true) prev.verified = true;
    if (c.postedAtMs && (!prev.postedAtMs || c.postedAtMs > prev.postedAtMs)) prev.postedAtMs = c.postedAtMs;
    if (c.pageAgeMs != null && (prev.pageAgeMs == null || c.pageAgeMs < prev.pageAgeMs)) prev.pageAgeMs = c.pageAgeMs;
    if (c.heart === true && Number(c.replyLevel) === 0) prev.creatorHeart = true;
  }
  return [...by.values()];
}

/**
 * ためたコメント(先)と、画面のコメント欄から読んだ行(後)を合わせる。同じ commentId は先の行に DOM の項目を足す。
 *   DOM にしか無い行(ページの世界が読めなかった分)は後ろに残す。
 * @param {readonly Record<string, any>[]} feed
 * @param {readonly Record<string, any>[]} dom
 * @returns {Record<string, any>[]}
 */
export function mergeYtFeedAndDomComments(feed, dom) {
  const f = Array.isArray(feed) ? feed : [];
  const d = Array.isArray(dom) ? dom : [];
  if (!f.length) return [...d];
  /** @type {Map<string, Record<string, any>>} */
  const domBy = new Map();
  for (const r of d) if (r && r.commentId) domBy.set(String(r.commentId), r);
  const used = new Set();
  const out = f.map((r) => {
    const hit = domBy.get(String(r.commentId));
    if (!hit) return r;
    used.add(hit);
    // DOM にしか無い項目(会員バッジ・固定・時刻の印など)だけ足す。本文・いいねはページのデータを正にする
    /** @type {Record<string, any>} */
    const extra = {};
    for (const k of ['member', 'badge', 'paid', 'pinned', 'timeMarks', 'pending', 'verified', 'artist']) if (hit[k] != null && r[k] == null) extra[k] = hit[k];
    if (!r.avatarUrl && hit.avatarUrl) extra.avatarUrl = hit.avatarUrl;
    return Object.keys(extra).length ? { ...r, ...extra } : r;
  });
  for (const r of d) if (r && !used.has(r)) out.push(r);
  return orderYtCommentThreads(unifyYtCommentPersonIds(out));
}

/**
 * 返信を親のすぐ後ろへ寄せる(親 → その返信たち → 次の親)。ytUnreadReplyCount はこの並びを前提にしている。
 *   親が見つからない返信は元の位置のまま。並びは安定(同じ入力なら同じ出力)。
 * @param {readonly Record<string, any>[]} rows
 * @returns {Record<string, any>[]}
 */
export function orderYtCommentThreads(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const topIds = new Set();
  for (const r of list) if (r && Number(r.replyLevel) === 0 && r.commentId) topIds.add(String(r.commentId));
  /** @type {Map<string, Record<string, any>[]>} */
  const replies = new Map();
  for (const r of list) {
    if (!r || Number(r.replyLevel) === 0) continue;
    const pid = String(r.parentId || '');
    if (!pid || !topIds.has(pid)) continue;
    if (!replies.has(pid)) replies.set(pid, []);
    /** @type {Record<string, any>[]} */ (replies.get(pid)).push(r);
  }
  if (!replies.size) return [...list];
  /** @type {Record<string, any>[]} */
  const out = [];
  for (const r of list) {
    if (!r) continue;
    if (Number(r.replyLevel) !== 0 && topIds.has(String(r.parentId || ''))) continue; // 親の後ろで出す
    out.push(r);
    const kids = Number(r.replyLevel) === 0 ? replies.get(String(r.commentId || '')) : null;
    if (kids) for (const k of kids) out.push(k);
  }
  return out;
}
