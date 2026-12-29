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
 * v0.1.2375(りんく「スクロールするほど人数もコメント数も増え続けて」・Twitch 録画と同じ形に):
 *   開いたときに全部(最大45回)たどるのをやめ、最初の数ページ(initialPages・入口は 2)だけ読む。
 *   続きは会場・横の欄を下まで送ったときの more() で、覚えておいた位置(from)から 1 回分(TC_VOD_MORE_PAGES)ずつ足す。
 *   上限(45ページ・約1,000件)とログインが要る録画(空)の扱いは今までどおり。新しいタイマー・Observer は無い。
 */
import { isTcUser, parseTcCommentList } from './tcParse.js';

export const TC_VOD_WALK_PAGE = 24;
/** 最大の回数(24件×45回=1,080件。ツイキャスが見せる約1,000件の上) */
export const TC_VOD_WALK_MAX_PAGES = 45;
/** 1回ごとにあける間(ミリ秒) */
export const TC_VOD_WALK_GAP_MS = 350;
/** 読み損ねたあと、次に試すまでの間(ミリ秒) */
export const TC_VOD_WALK_RETRY_MS = 60_000;
/** v0.1.2375: 開いたときに読むページ数(入口の値。0 以下・未指定なら今までどおり上限まで) */
export const TC_VOD_INITIAL_PAGES = 2;
/** v0.1.2375: 下まで送ったとき 1 回に足すページ数(24件×2) */
export const TC_VOD_MORE_PAGES = 2;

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
 *   gapMs?: number, maxPages?: number, initialPages?: number, morePages?: number, onProgress?: () => void, onState?: () => void }} TcVodWalkDeps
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
  const initialPages = Number(deps.initialPages) > 0 ? Math.floor(Number(deps.initialPages)) : maxPages;
  const morePages = Number(deps.morePages) > 0 ? Math.floor(Number(deps.morePages)) : TC_VOD_MORE_PAGES;
  /** @type {Map<string, { rows: Map<string, Record<string, any>>, state: 'idle'|'running'|'done'|'failed', retryAt: number, pages: number, from: number, exhausted: boolean, moreError: boolean }>} */
  const byMovie = new Map();

  /** @param {string} key */
  const slot = (key) => {
    let s = byMovie.get(key);
    if (!s) {
      s = { rows: new Map(), state: 'idle', retryAt: 0, pages: 0, from: 0, exhausted: false, moreError: false };
      byMovie.set(key, s);
    }
    return s;
  };

  /** @param {() => void} [cb] */
  const notify = (cb) => { try { cb?.(); } catch { /* 知らせの失敗で読み取りは止めない */ } };

  /**
   * 覚えておいた位置(from)から、最大 budget ページ読む。v0.1.2375: 開いたとき・下まで送ったときの両方で使う。
   * @param {string} user @param {string} movieId @param {number} budget @param {boolean} isMore
   * @returns {Promise<number>} 新しく足せた件数
   */
  const run = async (user, movieId, budget, isMore) => {
    const s = slot(`${user}/${movieId}`);
    s.state = 'running';
    s.moreError = false;
    notify(deps.onState);
    let added = 0;
    try {
      for (let page = 0; page < budget; page += 1) {
        if (s.pages >= maxPages) { s.exhausted = true; break; }
        const url = tcVodListUrl(user, movieId, s.from, now());
        if (!url) { s.exhausted = true; break; }
        const json = await fetchJson(url);
        if (!Array.isArray(/** @type {any} */ (json)?.comments)) throw new Error('tc_vod_comments_shape');
        const { raw, rows } = readTcVodListPage(json);
        s.pages += 1;
        if (!raw) { s.exhausted = true; break; } // ここから先は空(ページにも出ていない)
        let fresh = 0;
        for (const r of rows) {
          const id = String(r.id);
          if (!s.rows.has(id)) {
            s.rows.set(id, r);
            fresh += 1;
          }
        }
        added += fresh;
        if (fresh && deps.onProgress) deps.onProgress();
        s.from += raw;
        if (raw < TC_VOD_WALK_PAGE) { s.exhausted = true; break; } // 最後のページ
        if (s.pages >= maxPages) { s.exhausted = true; break; }
        if (page + 1 < budget) await sleep(gapMs);
      }
      s.state = 'done';
    } catch {
      if (isMore) { s.state = 'done'; s.moreError = true; } // 続きの失敗は、次に下まで送ったとき同じ位置から読み直す
      else {
        s.state = 'failed';
        s.retryAt = now() + TC_VOD_WALK_RETRY_MS;
      }
    }
    notify(deps.onState);
    return added;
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
      return run(u, String(movieId), initialPages, false).then(() => {});
    },
    /**
     * v0.1.2375: 会場・横の欄を下まで送ったとき、覚えておいた位置から次の 1 回分(morePages)を足す。
     *   読んでいる最中・最初の読み取りがまだ・全部読んだ・上限のときは何もしない。
     * @param {string} user @param {string} movieId
     * @returns {Promise<boolean>} 新しい行が足されたか
     */
    async more(user, movieId) {
      const u = String(user || '').toLowerCase();
      if (!isTcUser(u) || !/^\d{1,20}$/.test(String(movieId || ''))) return false;
      const s = byMovie.get(`${u}/${movieId}`);
      if (!s || s.state !== 'done' || s.exhausted) return false;
      return (await run(u, String(movieId), morePages, true)) > 0;
    },
    /**
     * v0.1.2375: 会場・横の欄の「続きを読む」に渡す状態(Twitch 録画と同じ形)。
     * @param {string} user @param {string} movieId
     */
    feedState(user, movieId) {
      const s = byMovie.get(`${String(user || '').toLowerCase()}/${movieId}`);
      if (!s) return { loaded: 0, loading: false, hasMore: true };
      return {
        loaded: s.rows.size,
        loading: s.state === 'running',
        hasMore: !s.exhausted,
        done: s.exhausted,
        full: s.pages >= maxPages,
        ...(s.moreError || s.state === 'failed' ? { error: 'failed' } : {}),
      };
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
