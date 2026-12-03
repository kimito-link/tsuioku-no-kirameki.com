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
import { buildTwVideoCommentsQuery, parseTwVideoComments } from './twGql.js';

/** 失敗のあと、次に読み直してよいまでの間(タイマーではなく、次の refresh の時刻で見る) */
export const TW_VOD_SEED_RETRY_GAP_MS = 10_000;
/** 録画 1 本で送るのはここまで(成功 1 回 + 失敗のあとの読み直し) */
export const TW_VOD_SEED_MAX_ATTEMPTS = 2;

/**
 * @param {{
 *   gql: (body: any) => Promise<any>,
 *   onLoaded?: (videoId: string) => void,
 *   now?: () => number,
 * }} deps
 */
export function createTwVodCommentSeed(deps) {
  /** @type {Map<string, { rows: ReturnType<typeof parseTwVideoComments>, attempts: number, inFlight: boolean, failedAt: number, done: boolean }>} */
  const byVideo = new Map();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  return {
    /**
     * まだ読んでいなければ 1 回だけ読む。読み込み中・読み終わり・失敗の直後は何もしない。
     * @param {string} videoId
     * @param {number} [offsetSec]
     * @returns {Promise<void>}
     */
    async ensure(videoId, offsetSec = 0) {
      const id = String(videoId || '').trim();
      const q = buildTwVideoCommentsQuery(id, offsetSec);
      if (!q) return;
      let st = byVideo.get(id);
      if (!st) {
        // 別の録画へ移ったら前の録画の種は捨てる(メモリを増やし続けない)
        byVideo.clear();
        st = { rows: [], attempts: 0, inFlight: false, failedAt: 0, done: false };
        byVideo.set(id, st);
      }
      if (st.done || st.inFlight || st.attempts >= TW_VOD_SEED_MAX_ATTEMPTS) return;
      if (st.failedAt && now() - st.failedAt < TW_VOD_SEED_RETRY_GAP_MS) return;
      st.inFlight = true;
      st.attempts += 1;
      try {
        const json = await deps.gql(q);
        st.rows = parseTwVideoComments(json);
        st.done = true;
        st.failedAt = 0;
      } catch {
        st.failedAt = now();
      } finally {
        st.inFlight = false;
      }
      if (st.done && st.rows.length && byVideo.get(id) === st) {
        try { deps.onLoaded?.(id); } catch { /* 描き直しの失敗で種を捨てない */ }
      }
    },
    /** @param {string} videoId */
    rows(videoId) {
      return byVideo.get(String(videoId || '').trim())?.rows || [];
    },
  };
}
