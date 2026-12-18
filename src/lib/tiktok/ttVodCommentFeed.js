/**
 * 【責務】TikTok の動画(録画)のコメントを、ページと同じ一覧の口(/api/comment/list/)から 20 件ずつ読む。
 *   開いたときに最初の 1 ページ、続きは会場・横の欄を下まで送ったとき(続きを読む)だけ。タイマー・Observer は無い。
 * 【読めるもの】同じオリジンの一覧の口(ログイン不要・実測 2026-12-04: 署名なしでも 200 / 20 件 / has_more)
 * 【書けるstorageキー】なし(行はメモリだけ。呼び出し側がカードの行に入れる)
 * 【外へ送るもの】なし(TikTok 自身の一覧を読むだけ)
 */

import { safeTtImageUrl } from './ttParse.js';

/** 1 ページの件数(ページ自身と同じ) */
export const TT_VOD_PAGE_SIZE = 20;
/** 続きを読む 1 回で読むページ数 */
export const TT_VOD_PAGES_PER_MORE = 3;
/** ページの間 */
export const TT_VOD_GAP_MS = 250;
/** 1 本の動画で持つ行の上限。2026-12-07: YouTube・Kick と同じ 20,000 件に */
export const TT_VOD_MAX_ROWS = 20_000;
/** 失敗したあと、次に読み直してよいまでの間 */
export const TT_VOD_RETRY_GAP_MS = 10_000;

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
 * 一覧の返事から行を作る(形が違うものは捨てる)
 * @param {any} json
 * @returns {{ rows: TtVodRow[], hasMore: boolean, cursor: number, total: number | null }}
 */
export function ttVodRowsFromCommentList(json) {
  const list = json && Array.isArray(json.comments) ? json.comments : [];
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

/**
 * @param {{ fetchJson?: (url: string) => Promise<any>, sleep?: (ms: number) => Promise<void>, now?: () => number,
 *   onProgress?: (id: string) => void, onState?: (id: string) => void, pagesPerMore?: number, maxRows?: number, gapMs?: number }} [deps]
 */
export function createTtVodCommentFeed(deps = {}) {
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const sleep = deps.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perMore = Number(deps.pagesPerMore) > 0 ? Math.floor(Number(deps.pagesPerMore)) : TT_VOD_PAGES_PER_MORE;
  const maxRows = Number(deps.maxRows) > 0 ? Math.floor(Number(deps.maxRows)) : TT_VOD_MAX_ROWS;
  const gapMs = Math.max(0, Number.isFinite(Number(deps.gapMs)) ? Number(deps.gapMs) : TT_VOD_GAP_MS);
  /** @typedef {{ cursor: number, rows: TtVodRow[], ids: Set<string>, inFlight: boolean, exhausted: boolean, error: boolean, failedAt: number, started: boolean, total: number | null }} TtSlot */
  /** @type {Map<string, TtSlot>} */
  const byVideo = new Map();
  /** @param {string} id */
  const slotOf = (id) => {
    let st = byVideo.get(id);
    if (!st) {
      byVideo.clear(); // 別の動画へ移ったら前の動画の行は捨てる
      st = { cursor: 0, rows: [], ids: new Set(), inFlight: false, exhausted: false, error: false, failedAt: 0, started: false, total: null };
      byVideo.set(id, st);
    }
    return st;
  };
  /** @param {((id: string) => void) | undefined} cb @param {string} id */
  const tell = (cb, id) => { try { cb?.(id); } catch { /* 知らせの失敗で行は捨てない */ } };

  /** @param {string} id @param {number} pages @returns {Promise<number>} 足せた行の数 */
  const read = async (id, pages) => {
    const st = slotOf(id);
    if (st.inFlight || st.exhausted) return 0;
    if (st.failedAt && now() - st.failedAt < TT_VOD_RETRY_GAP_MS) return 0;
    st.inFlight = true;
    st.started = true;
    st.error = false;
    tell(deps.onState, id);
    let added = 0;
    try {
      for (let p = 0; p < pages; p += 1) {
        if (byVideo.get(id) !== st) return added;
        if (st.rows.length >= maxRows) { st.exhausted = true; break; }
        const url = ttCommentListUrl(id, st.cursor);
        if (!url) { st.exhausted = true; break; }
        if (p > 0 && gapMs) await sleep(gapMs);
        const json = await fetchJson(url);
        if (byVideo.get(id) !== st) return added;
        const page = ttVodRowsFromCommentList(json);
        if (page.total != null) st.total = page.total;
        for (const r of page.rows) {
          if (st.ids.has(r.commentId)) continue;
          if (st.rows.length >= maxRows) break;
          st.ids.add(r.commentId);
          st.rows.push(r);
          added += 1;
        }
        // 続きが無い・カーソルが進まないときは終わり(同じページを読み続けない)
        if (!page.hasMore || page.cursor <= st.cursor) { st.exhausted = true; break; }
        st.cursor = page.cursor;
      }
      st.failedAt = 0;
    } catch {
      st.error = true;
      st.failedAt = now();
    } finally {
      st.inFlight = false;
    }
    if (added) tell(deps.onProgress, id);
    tell(deps.onState, id);
    return added;
  };

  return {
    /** 開いたときの最初の 1 ページ(1 動画につき 1 回・失敗のあとは間をあけて 1 回) @param {string} id */
    ensure: async (id) => {
      const st = slotOf(String(id || ''));
      if (st.started && !st.error) return 0;
      return read(String(id || ''), 1);
    },
    /** 続きを読む。新しい行が足されたら true @param {string} id */
    more: async (id) => (await read(String(id || ''), perMore)) > 0,
    /** @param {string} id */
    rows: (id) => (byVideo.get(String(id || ''))?.rows || []).slice(),
    /** @param {string} id */
    feedState: (id) => {
      const st = byVideo.get(String(id || ''));
      if (!st) return { loaded: 0, loading: false, hasMore: false, done: false };
      return {
        loaded: st.rows.length,
        loading: st.inFlight,
        hasMore: !st.exhausted,
        done: st.exhausted,
        full: st.exhausted && st.rows.length >= maxRows,
        ...(st.error ? { error: 'read_failed' } : {}),
      };
    },
  };
}
