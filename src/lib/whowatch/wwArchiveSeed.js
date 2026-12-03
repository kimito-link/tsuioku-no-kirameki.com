/**
 * 【層】L1 小さな状態(fetch は渡された関数だけ・DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】ふわっちの配信履歴(/archives/<番号>)を開いたとき、コメントを 1 回だけ読んで記録の形にそろえる
 * 【この箱に入らないもの】DOM の読み取り(vodCommentsFromDom.js)・保存(入口の refresh)・外部 AI
 * 【書けるstorageキー】なし
 *
 * v0.1.2366(りんく「ふわっちの配信履歴で会場が 0 人・この動画のコメントは、まだ読めません」): 配信履歴のページには
 *   コメントを読む口が入口に無く(authors が常に空)、会場も横の欄も 0 人のままだった。
 *   ライブで使っている公開の `GET api.whowatch.tv/lives/<番号>?last_updated_at=0&limit=500`(wwParse.js の wwLiveApiUrl)は、
 *   終わった配信でも新しい順に最大 500 件を返す(実測 2026-12-04・ログイン不要)。録画 1 本につき 1 回だけ読み、
 *   ライブと同じ parseWwComment で記録の形にする。失敗したら次の refresh で 1 回だけ読み直す(新しいタイマーは使わない)。
 */
import { isWwLiveId, wwLiveApiUrl, parseWwComment } from './wwParse.js';

/** 失敗のあと、次に読み直してよいまでの間(タイマーではなく、次の refresh の時刻で見る) */
export const WW_ARCHIVE_SEED_RETRY_GAP_MS = 10_000;
/** 1 本で送るのは成功 1 回 + 失敗のあとの読み直し 1 回まで */
export const WW_ARCHIVE_SEED_MAX_ATTEMPTS = 2;
/** 1 回に読む件数(ライブの初回と同じ上限) */
export const WW_ARCHIVE_SEED_LIMIT = 500;

/**
 * ページから直接読む(ライブの入口 ww-content-entry.js と同じ・資格情報なし)。入口に通信を書かないため、ここに置く。
 * @param {string} url
 */
export async function fetchWwJson(url) {
  const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ww_${res.status}`);
  return res.json();
}

/**
 * 応答 → 記録の行(新しい順・運営のお知らせは除く)。形が違えば []。
 * @param {unknown} json
 * @param {string} liveId
 */
export function parseWwArchiveComments(json, liveId) {
  const root = json && typeof json === 'object' ? /** @type {Record<string, any>} */ (json) : null;
  const list = root && Array.isArray(root.comments) ? root.comments : [];
  /** @type {NonNullable<ReturnType<typeof parseWwComment>>[]} */
  const out = [];
  const seen = new Set();
  for (const c of list.slice(0, WW_ARCHIVE_SEED_LIMIT)) {
    const r = parseWwComment(c, { liveId, nowMs: 0 });
    if (!r || seen.has(r.id)) continue;
    // 時刻が読めなかった行(nowMs 0 → 現在時刻)は、並びが狂うので入れない
    if (!(r.postedAtMs > 0)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/**
 * @param {{
 *   getJson?: (url: string) => Promise<any>,
 *   onLoaded?: (liveId: string) => void,
 *   now?: () => number,
 * }} deps
 */
export function createWwArchiveCommentSeed(deps) {
  /** @type {Map<string, { rows: ReturnType<typeof parseWwArchiveComments>, attempts: number, inFlight: boolean, failedAt: number, done: boolean }>} */
  const byLive = new Map();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  return {
    /** @param {string} liveId */
    async ensure(liveId) {
      const id = String(liveId || '').trim();
      if (!isWwLiveId(id)) return;
      let st = byLive.get(id);
      if (!st) {
        byLive.clear(); // 別の配信履歴へ移ったら前のものは捨てる
        st = { rows: [], attempts: 0, inFlight: false, failedAt: 0, done: false };
        byLive.set(id, st);
      }
      if (st.done || st.inFlight || st.attempts >= WW_ARCHIVE_SEED_MAX_ATTEMPTS) return;
      if (st.failedAt && now() - st.failedAt < WW_ARCHIVE_SEED_RETRY_GAP_MS) return;
      st.inFlight = true;
      st.attempts += 1;
      try {
        const json = await (deps.getJson || fetchWwJson)(wwLiveApiUrl(id, 0, WW_ARCHIVE_SEED_LIMIT));
        if (!json || typeof json !== 'object' || !Array.isArray(json.comments)) throw new Error('ww_shape');
        st.rows = parseWwArchiveComments(json, id);
        st.done = true;
        st.failedAt = 0;
      } catch {
        st.failedAt = now();
      } finally {
        st.inFlight = false;
      }
      if (st.done && st.rows.length && byLive.get(id) === st) {
        try { deps.onLoaded?.(id); } catch { /* 描き直しの失敗で捨てない */ }
      }
    },
    /** @param {string} liveId */
    rows(liveId) {
      return byLive.get(String(liveId || '').trim())?.rows || [];
    },
  };
}
