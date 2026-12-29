/**
 * 【層】L1 小さな状態(fetch は渡された関数だけ・DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】Twitch 録画を開いた直後に、コメントの最初の 1 ページを 1 回だけ読む(冷開きの種)
 * 【この箱に入らないもの】DOM の読み取り(vodCommentsFromDom.js)・保存(入口の refresh)・外部 AI
 * 【書けるstorageキー】なし
 *
 * v0.1.2365(りんく「Twitch の録画で会場に人が出るまで 7〜12 秒」): 原因は、Twitch の再生チャットが
 *   「再生位置に届いたコメント」しか描かないこと。ページ自身は開いて 1 秒ほどで最初の 1 ページ(約 50 件)を読み終えているのに、
 *   拡張は描かれた DOM だけを読んでいたので、再生が始まって最初のコメントの位置へ届くまで会場が 0 人だった。
 *   ここでは同じ公開の問い合わせを録画 1 本につき 1 回だけ送り、読めた行を入口の次の refresh で DOM の行と合わせる。
 *   失敗したら、次の refresh(合図・クリック・可視復帰)で 1 回だけ読み直す(新しいタイマーは使わない)。
 */
import { buildTwVideoCommentsQuery, parseTwVideoComments, parseTwVideoCounts, parseTwVideoCommentsHasNext } from './twGql.js';

/** 失敗のあと、次に読み直してよいまでの間(タイマーではなく、次の refresh の時刻で見る) */
export const TW_VOD_SEED_RETRY_GAP_MS = 10_000;
/** 録画 1 本で送るのはここまで(成功 1 回 + 失敗のあとの読み直し) */
export const TW_VOD_SEED_MAX_ATTEMPTS = 2;
/** v0.1.2369: 続きを読み足すのは 1 本の録画でここまで。2026-12-07: YouTube・Kick と同じ 20,000 件に(4,000 件で「上限」と出ていた) */
export const TW_VOD_SEED_MAX_ROWS = 20_000;
/** v0.1.2369: 新しい行が 0 件のまま続けて頼むのはここまで(同じ秒に集まったコメントで止まらないよう 1 秒ずつ進める) */
export const TW_VOD_SEED_MAX_STALLS = 3;

/**
 * @param {{
 *   gql: (body: any) => Promise<any>,
 *   onLoaded?: (videoId: string) => void,
 *   onState?: (videoId: string) => void,
 *   now?: () => number,
 * }} deps
 */
export function createTwVodCommentSeed(deps) {
  /** @type {Map<string, { rows: ReturnType<typeof parseTwVideoComments>, attempts: number, inFlight: boolean, failedAt: number, done: boolean, ids: Set<string>, exhausted: boolean, stalls: number, skipSec: number, moreError: boolean, counts: ReturnType<typeof parseTwVideoCounts> }>} */
  const byVideo = new Map();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  // 通信が成功しても GraphQL のエラーだけなら、空の最終ページと区別して再試行する。
  const readPage = async (/** @type {any} */ q) => {
    const json = await deps.gql(q);
    const one = Array.isArray(json) ? json[0] : json;
    if (!Array.isArray(one?.data?.video?.comments?.edges)) throw new Error('tw_vod_comments_shape');
    return json;
  };
  return {
    /**
     * まだ読んでいなければ 1 回だけ読む。読み込み中・読み終わり・失敗の直後は何もしない。
     * @param {string} videoId
     * @param {number} [offsetSec]
     * @returns {Promise<void>}
     */
    async ensure(videoId, offsetSec = 0) {
      const id = String(videoId || '').trim();
      // 再生数とフォロワー数は、最初の 1 回に一緒に頼む(通信は増やさない)
      const q = buildTwVideoCommentsQuery(id, offsetSec, { counts: true });
      if (!q) return;
      let st = byVideo.get(id);
      if (!st) {
        // 別の録画へ移ったら前の録画の種は捨てる(メモリを増やし続けない)
        byVideo.clear();
        st = { rows: [], attempts: 0, inFlight: false, failedAt: 0, done: false, ids: new Set(), exhausted: false, stalls: 0, skipSec: 0, moreError: false, counts: null };
        byVideo.set(id, st);
      }
      if (st.done || st.inFlight || st.attempts >= TW_VOD_SEED_MAX_ATTEMPTS) return;
      if (st.failedAt && now() - st.failedAt < TW_VOD_SEED_RETRY_GAP_MS) return;
      st.inFlight = true;
      st.attempts += 1;
      try {
        const json = await readPage(q);
        st.rows = parseTwVideoComments(json);
        st.counts = parseTwVideoCounts(json);
        st.ids = new Set(st.rows.map((r) => r.commentId).filter(Boolean));
        st.exhausted = !parseTwVideoCommentsHasNext(json);
        st.done = true;
        st.failedAt = 0;
      } catch {
        st.failedAt = now();
      } finally {
        st.inFlight = false;
      }
      if (st.done && (st.rows.length || st.counts) && byVideo.get(id) === st) {
        try { deps.onLoaded?.(id); } catch { /* 描き直しの失敗で種を捨てない */ }
      }
    },
    /**
     * v0.1.2369: 会場・横の欄を下まで送ったとき、いま読んだ最後の位置から次の 1 ページを足す(同じコメントは足さない)。
     *   読み込み中・全部読んだ・上限・最初の 1 ページがまだのときは何もしない。通信は渡された gql だけ・タイマーなし。
     * @param {string} videoId
     * @returns {Promise<boolean>} 新しい行が足されたか
     */
    async more(videoId) {
      const id = String(videoId || '').trim();
      const st = byVideo.get(id);
      if (!st || !st.done || st.inFlight || st.exhausted) return false;
      if (st.rows.length >= TW_VOD_SEED_MAX_ROWS) { st.exhausted = true; return false; }
      let last = st.skipSec;
      for (const r of st.rows) if (r.offsetSec > last) last = r.offsetSec;
      const q = buildTwVideoCommentsQuery(id, last);
      if (!q) return false;
      st.inFlight = true;
      st.moreError = false;
      try { deps.onState?.(id); } catch { /* 読み込み中の知らせが出せなくても読む */ }
      let added = 0;
      try {
        const json = await readPage(q);
        const page = parseTwVideoComments(json);
        const hasNext = parseTwVideoCommentsHasNext(json);
        for (const r of page) {
          if (!r.commentId || st.ids.has(r.commentId)) continue;
          st.ids.add(r.commentId);
          st.rows.push(r);
          added += 1;
        }
        if (added > 0) { st.stalls = 0; st.skipSec = 0; }
        else if (hasNext && st.stalls + 1 < TW_VOD_SEED_MAX_STALLS) { st.stalls += 1; st.skipSec = last + 1; }
        else st.exhausted = true;
        if (!hasNext && added === 0) st.exhausted = true;
        if (page.length > 0 && !hasNext && added > 0) st.exhausted = true;
      } catch {
        st.moreError = true;
      } finally {
        st.inFlight = false;
      }
      if (byVideo.get(id) === st) {
        try { deps.onLoaded?.(id); } catch { /* 描き直しの失敗で行を捨てない */ }
      }
      return added > 0;
    },
    /**
     * 会場・横の欄の「続きを読む」に渡す状態(YouTube の commentFeed と同じ形の一部)。
     * @param {string} videoId
     */
    feedState(videoId) {
      const st = byVideo.get(String(videoId || '').trim());
      if (!st) return { loaded: 0, loading: false, hasMore: true };
      return {
        loaded: st.rows.length,
        loading: st.inFlight,
        hasMore: !st.exhausted,
        done: st.exhausted,
        full: st.rows.length >= TW_VOD_SEED_MAX_ROWS,
        ...(st.moreError ? { error: 'failed' } : {}),
      };
    },
    /** 再生数とフォロワー数(読めるまでは null) @param {string} videoId */
    counts(videoId) {
      return byVideo.get(String(videoId || '').trim())?.counts || null;
    },
    /** @param {string} videoId */
    rows(videoId) {
      return byVideo.get(String(videoId || '').trim())?.rows || [];
    },
  };
}
