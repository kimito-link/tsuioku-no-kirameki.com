/**
 * tcVodCommentWalk.js — ツイキャス録画ページで、ページ自身が出すコメント一覧を最後までたどる(v0.1.2331)。
 *
 *   録画ページ(/<user>/movie/<id>)は、開いた直後は公式のコメント欄(.tw-comment-item)に数件しか描かない
 *   (ページ自身が GET /<user>/userajax.php?c=list&m=<id>&n=10&f=0 を1回だけ読む・2026-12-02 実測)。
 *   そのため「記録」は 0 / — のままか、数件で止まっていた。公式のコメント欄を下へ送ると、ページは同じ口を f=(新しい方から飛ばす数)
 *   を増やして読み足す。ここでは、その同じ読み方を、ゆっくり(1回ごとに間をあけて)続けて、読めるところまでたどる。
 *   ・新しい通信の種類は無い(同じ origin・同じ口・ページが使うパラメータのまま)。サポーター・課金・決済のページは読まない。
 *   ・1回に返るのは最大24件。ツイキャスが見せるのは新しい方から約1,000件まで(それより先は空・2026-12-02 実測)。
 *     見せない分は、ページにも出ていないので、無理に取らない。
 *   ・ログインが要る録画は、ログインしていないと空(「視聴にはログインが必要です」)。空なら何もしない。
 *   ・新しい Observer は足さない。通信はこの1本の順番待ちだけで、ページを離れる・同じ録画を二度は読まない。
 *   DOM は触らない。fetch・待つ関数は差し替えられる(テスト用)。
 */
import { isTcUser, parseTcCommentList } from './tcParse.js';

export const TC_VOD_WALK_PAGE = 24;
/** 最大の回数(24件×45回=1,080件。ツイキャスが見せる約1,000件の上) */
export const TC_VOD_WALK_MAX_PAGES = 45;
/** 1回ごとにあける間(ミリ秒) */
export const TC_VOD_WALK_GAP_MS = 350;
/** 読み損ねたあと、次に試すまでの間(ミリ秒) */
export const TC_VOD_WALK_RETRY_MS = 60_000;

/**
 * ページ自身と同じコメント一覧の URL。
 * @param {string} user @param {string} movieId @param {number} from 新しい方から飛ばす数
 * @param {number} [nowMs]
 */
export function tcVodListUrl(user, movieId, from, nowMs) {
  const u = String(user || '').toLowerCase();
  const f = Math.floor(Number(from));
  if (!isTcUser(u) || !/^\d{1,20}$/.test(String(movieId || '')) || !(f >= 0)) return '';
  return `https://twitcasting.tv/${encodeURIComponent(u).replace(/%3A/gi, ':')}/userajax.php?c=list&m=${movieId}&n=${TC_VOD_WALK_PAGE}&f=${f}&k=0&format=json&__n=${Number(nowMs) || Date.now()}`;
}

/**
 * 一覧の応答 → 記録に使う行(コメントだけ)。公式が伏せた行(filtered_comment)・お知らせ・形が違う行は捨てる。
 * @param {unknown} json
 * @returns {{ raw: number, rows: Record<string, any>[] }} raw=返ってきた件数(次の f を進める数)
 */
export function readTcVodListPage(json) {
  const all = parseTcCommentList(json);
  const rows = all.filter((c) => {
    if (c.type !== 'comment') return false;
    if (!/^\d{1,20}$/.test(String(c.id ?? ''))) return false;
    const a = c.author && typeof c.author === 'object' ? c.author : null;
    const screen = String(a?.screenName ?? a?.id ?? '');
    return !!a && isTcUser(screen) && String(c.message ?? '').trim() !== '';
  });
  return { raw: all.length, rows };
}

/**
 * @typedef {{ fetchJson?: (url: string) => Promise<unknown>, sleep?: (ms: number) => Promise<void>, now?: () => number,
 *   gapMs?: number, maxPages?: number, onProgress?: () => void }} TcVodWalkDeps
 */

/** @param {string} url */
async function defaultFetchJson(url) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(10_000) : undefined;
  const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, ...(signal ? { signal } : {}) });
  if (!res.ok) throw new Error(`tc_vod_list_${res.status}`);
  return await res.json();
}

/**
 * 録画1本ぶんの読み取り。ensure() は何度呼んでもよい(同じ録画は1回だけたどる)。
 * @param {TcVodWalkDeps} [deps]
 */
export function createTcVodCommentWalk(deps = {}) {
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const sleep = deps.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const now = deps.now || (() => Date.now());
  const gapMs = deps.gapMs ?? TC_VOD_WALK_GAP_MS;
  const maxPages = deps.maxPages ?? TC_VOD_WALK_MAX_PAGES;
  /** @type {Map<string, { rows: Map<string, Record<string, any>>, state: 'idle'|'running'|'done'|'failed', retryAt: number, pages: number }>} */
  const byMovie = new Map();

  /** @param {string} key */
  const slot = (key) => {
    let s = byMovie.get(key);
    if (!s) {
      s = { rows: new Map(), state: 'idle', retryAt: 0, pages: 0 };
      byMovie.set(key, s);
    }
    return s;
  };

  /** @param {string} user @param {string} movieId */
  const run = async (user, movieId) => {
    const s = slot(`${user}/${movieId}`);
    s.state = 'running';
    let from = 0;
    try {
      for (let page = 0; page < maxPages; page += 1) {
        const url = tcVodListUrl(user, movieId, from, now());
        if (!url) break;
        const { raw, rows } = readTcVodListPage(await fetchJson(url));
        s.pages += 1;
        if (!raw) break; // ここから先は空(ページにも出ていない)
        let fresh = 0;
        for (const r of rows) {
          const id = String(r.id);
          if (!s.rows.has(id)) {
            s.rows.set(id, r);
            fresh += 1;
          }
        }
        if (fresh && deps.onProgress) deps.onProgress();
        from += raw;
        if (raw < TC_VOD_WALK_PAGE) break; // 最後のページ
        await sleep(gapMs);
      }
      s.state = 'done';
    } catch {
      s.state = 'failed';
      s.retryAt = now() + TC_VOD_WALK_RETRY_MS;
    }
  };

  return {
    /**
     * この録画のコメントを読み始める(読み終えた・読んでいる最中なら何もしない。失敗は1分あけてやり直す)。
     * @param {string} user @param {string} movieId
     * @returns {Promise<void> | null} 読み始めたらその Promise
     */
    ensure(user, movieId) {
      const u = String(user || '').toLowerCase();
      if (!isTcUser(u) || !/^\d{1,20}$/.test(String(movieId || ''))) return null;
      const s = slot(`${u}/${movieId}`);
      if (s.state === 'running' || s.state === 'done') return null;
      if (s.state === 'failed' && now() < s.retryAt) return null;
      return run(u, String(movieId));
    },
    /**
     * これまでに読めたコメント(新しいものが先頭)。
     * @param {string} user @param {string} movieId
     * @returns {Record<string, any>[]}
     */
    rows(user, movieId) {
      const s = byMovie.get(`${String(user || '').toLowerCase()}/${movieId}`);
      if (!s) return [];
      return [...s.rows.values()].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) || Number(b.id) - Number(a.id));
    },
    /** @param {string} user @param {string} movieId */
    state(user, movieId) {
      return byMovie.get(`${String(user || '').toLowerCase()}/${movieId}`)?.state || 'idle';
    },
  };
}

/**
 * 読めたコメントと、ページの公式のコメント欄に今出ている分を、重ねずに1つの一覧にする(新しいものが先頭)。
 * 読めた分が無ければ DOM の一覧をそのまま返す。
 * @param {Record<string, any>[]} walked @param {Record<string, any>[]} domRows
 */
export function mergeTcVodRows(walked, domRows) {
  if (!walked.length) return domRows;
  const seen = new Set(walked.map((r) => String(r.id)));
  const extra = domRows.filter((r) => r && r.id != null && String(r.id) !== '' && !seen.has(String(r.id)));
  if (!extra.length) return walked;
  return [...walked, ...extra].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) || Number(b.id) - Number(a.id));
}
