/**
 * 【層】L1 小さな状態(fetch は渡された関数だけ・DOM / storage / Observer は持たない)
 * 【この箱に入るもの】動画のコメントを、サービスの一覧の口から 1 ページずつ読んでためる(TikTok・ミクチャ共通)
 * 【この箱に入らないもの】サービスごとの住所と返事の形(ttVodCommentFeed.js・mxMovieCommentFeed.js)
 * 【書けるstorageキー】なし(行はメモリだけ。呼び出し側がカードの行に入れる)
 */

/** 続きを読む 1 回で読むページ数 */
const PAGES_PER_MORE = 3;
/** ページの間 */
const GAP_MS = 250;
/** 1 本の動画で持つ行の上限(YouTube・Kick と同じ) */
const MAX_ROWS = 20_000;
/** 失敗したあと、次に読み直してよいまでの間 */
const RETRY_GAP_MS = 10_000;

/**
 * @template {{ commentId: string }} T
 * @typedef {{ rows: T[], hasMore: boolean, cursor: number, total: number | null }} CommentPage
 */
/**
 * @typedef {{ sleep?: (ms: number) => Promise<void>, now?: () => number, onProgress?: (id: string) => void, onState?: (id: string) => void,
 *   pagesPerMore?: number, maxRows?: number, gapMs?: number }} PagedFeedOptions
 */
/**
 * @template {{ commentId: string }} T
 * @param {PagedFeedOptions & { fetchJson: (url: string) => Promise<any>, pageUrl: (id: string, cursor: number) => string, parsePage: (json: any, id: string) => CommentPage<T> }} deps
 *   pageUrl=1ページ分の住所(読めない番号なら '') / parsePage=返事から行を作る
 */
export function createPagedCommentFeed(deps) {
  const { fetchJson, pageUrl, parsePage } = deps;
  const sleep = deps.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perMore = Number(deps.pagesPerMore) > 0 ? Math.floor(Number(deps.pagesPerMore)) : PAGES_PER_MORE;
  const maxRows = Number(deps.maxRows) > 0 ? Math.floor(Number(deps.maxRows)) : MAX_ROWS;
  const gapMs = Math.max(0, Number.isFinite(Number(deps.gapMs)) ? Number(deps.gapMs) : GAP_MS);
  /** @typedef {{ cursor: number, rows: T[], ids: Set<string>, cursors: Set<number>, inFlight: boolean, exhausted: boolean, error: boolean, failedAt: number, fails: number, started: boolean, total: number | null }} Slot */
  /** @type {Map<string, Slot>} */
  const byVideo = new Map();
  /** @param {string} id */
  const slotOf = (id) => {
    let st = byVideo.get(id);
    if (!st) {
      byVideo.clear(); // 別の動画へ移ったら前の動画の行は捨てる
      st = { cursor: 0, rows: [], ids: new Set(), cursors: new Set([0]), inFlight: false, exhausted: false, error: false, failedAt: 0, fails: 0, started: false, total: null };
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
    if (st.failedAt && now() - st.failedAt < RETRY_GAP_MS) return 0;
    st.inFlight = true;
    st.started = true;
    st.error = false;
    tell(deps.onState, id);
    let added = 0;
    try {
      for (let p = 0; p < pages; p += 1) {
        if (byVideo.get(id) !== st) return added;
        if (st.rows.length >= maxRows) { st.exhausted = true; break; }
        const url = pageUrl(id, st.cursor);
        if (!url) { st.exhausted = true; break; }
        if (p > 0 && gapMs) await sleep(gapMs);
        const json = await fetchJson(url);
        if (byVideo.get(id) !== st) return added;
        const page = parsePage(json, id);
        if (page.total != null) st.total = page.total;
        for (const r of page.rows) {
          if (st.ids.has(r.commentId)) continue;
          if (st.rows.length >= maxRows) break;
          st.ids.add(r.commentId);
          st.rows.push(r);
          added += 1;
        }
        if (!page.hasMore) { st.exhausted = true; break; }
        // 続きがあるのに次の場所が無い・進まない: 読み終わりではなく失敗(読めた行は残し、押せば読み直せる)
        if (!page.cursor || st.cursors.has(page.cursor)) throw new Error('cursor_stuck');
        st.cursor = page.cursor;
        st.cursors.add(page.cursor);
      }
      st.failedAt = 0;
      st.fails = 0;
    } catch {
      st.error = true;
      st.failedAt = now();
      st.fails += 1;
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
      if (st.started && (!st.error || st.fails > 1)) return 0;
      return read(String(id || ''), 1);
    },
    /** 続きを読む。新しい行が足されたら true @param {string} id */
    more: async (id) => (await read(String(id || ''), perMore)) > 0,
    /** @param {string} id */
    rows: (id) => (byVideo.get(String(id || ''))?.rows || []).slice(),
    /** サービスが出している総数(分からなければ null) @param {string} id */
    total: (id) => byVideo.get(String(id || ''))?.total ?? null,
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
