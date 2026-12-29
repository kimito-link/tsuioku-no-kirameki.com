// ytVideoLiveRefresh.js — YouTube 動画を開いたままのあいだ、高評価・再生数・登録者数と新しいコメントを読み直す(ページの世界)。
// りんく 12-06「優先順位つけてちゃんと動作するようにして」。実測: YouTube のページは開いたあと高評価や再生数を書き換えず、
//   4 分開いたままで高評価 23,126 のまま(新しいタブでは 23,147)だった。
// 【この箱に入るもの】合図('fresh:<videoId>')を受けたら、YouTube 自身の /youtubei/v1/next を 1 回(動画の情報)と、
//   コメントの「新しい順」の 1 ページ目を 1 回だけ送り、読めた値を渡すこと。
// 【この箱に入らないもの】いつ合図を出すか(動画のタブが見えているか・ライブでないかは ytPageViewerReader.js)・属性への書き込み
//   (ytPageViewerReader.js)・コメントの重複除け(ytCommentFeedPage.js)。
// 決まり: ログインなし扱い(credentials:'omit')/前の要求が終わるまで次を送らない/同じ動画で 150 秒より短い間隔では送らない(開いてすぐも 150 秒待つ)/
//   429 が来たら 15 分止める/2 つの要求のあいだは 2 秒あける/別の動画へ移ったら読みかけを捨てる。
import { subscriberCountTextInInnertube } from './ytConcurrentViewers.js';
import { viewCountInInnertube, ytCommentCountFromInitialData } from './ytVideoWatchMeta.js';
import { ytVideoIdFromCommentContinuation } from './ytChatContinuationVideoId.js';

export const YT_LIVE_REFRESH_MIN_GAP_MS = 150_000;
export const YT_LIVE_REFRESH_BUSY_MS = 15 * 60_000;
export const YT_LIVE_REFRESH_STEP_MS = 2000;

const FRESH_RE = /^fresh:([A-Za-z0-9_-]{11})$/;
const NEXT_URL = '/youtubei/v1/next?prettyPrint=false';

/**
 * 木を深さ優先でたどり、pick が値を返した最初の節の値を返す(深さ 30・節 20000 まで)。
 * @param {unknown} node
 * @param {(n: Record<string, any>) => unknown} pick
 * @param {number} depth
 * @param {{ n: number }} budget
 * @returns {unknown}
 */
function findDeep(node, pick, depth, budget) {
  if (!node || typeof node !== 'object' || depth > 30 || budget.n > 20000) return undefined;
  budget.n += 1;
  const hit = pick(/** @type {Record<string, any>} */ (node));
  if (hit !== undefined) return hit;
  for (const v of Array.isArray(node) ? node : Object.values(node)) {
    if (!v || typeof v !== 'object') continue;
    const r = findDeep(v, pick, depth + 1, budget);
    if (r !== undefined) return r;
  }
  return undefined;
}

/**
 * /next の応答から高評価の数(正確な整数)を読む。読めなければ null。
 * @param {unknown} data
 * @returns {number|null}
 */
export function ytLikeCountFromNext(data) {
  const raw = findDeep(
    data,
    (n) => {
      const e = n.likeCountEntity;
      if (!e || typeof e !== 'object') return undefined;
      const s = String(e.likeCountIfIndifferentNumber ?? '');
      return /^\d+$/.test(s) ? s : undefined;
    },
    0,
    { n: 0 }
  );
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * /next の応答から、コメント欄の「新しい順」に切り替える続きの合言葉を読む。無ければ ''。
 * @param {unknown} data
 * @returns {string}
 */
export function ytNewestCommentTokenFromNext(data) {
  const d = /** @type {any} */ (data);
  const panels = Array.isArray(d?.engagementPanels) ? d.engagementPanels : [];
  for (const p of panels) {
    const r = p?.engagementPanelSectionListRenderer;
    if (!r || typeof r !== 'object') continue;
    const id = String(r.panelIdentifier || r.targetId || '');
    if (id && !/comment/i.test(id)) continue;
    const items = r.header?.engagementPanelTitleHeaderRenderer?.menu?.sortFilterSubMenuRenderer?.subMenuItems;
    if (!Array.isArray(items) || items.length < 2) continue;
    const token = items[1]?.serviceEndpoint?.continuationCommand?.token;
    if (typeof token === 'string' && token) return token;
  }
  return '';
}

/**
 * @typedef {{ likes: number|null, views: number|null, subscribersText: string, commentTotal: number|null, newestToken: string }} YtLiveFacts
 */

/**
 * /next の応答から開いたままの欄で使う値をまとめて読む。
 * @param {unknown} data
 * @param {string} videoId
 * @returns {YtLiveFacts}
 */
export function ytLiveFactsFromNext(data, videoId) {
  const views = viewCountInInnertube(data, videoId);
  const total = ytCommentCountFromInitialData(data);
  return {
    likes: ytLikeCountFromNext(data),
    views: typeof views === 'number' && Number.isFinite(views) ? views : null,
    subscribersText: String(subscriberCountTextInInnertube(data) || ''),
    commentTotal: typeof total === 'number' && Number.isFinite(total) ? total : null,
    newestToken: ytNewestCommentTokenFromNext(data)
  };
}

/**
 * @typedef {{
 *   fetchFn: (url: string, init: RequestInit) => Promise<Response>,
 *   getVideoId: () => string,
 *   getContext: () => any,
 *   onFacts: (videoId: string, facts: YtLiveFacts) => void,
 *   onComments: (videoId: string, data: unknown) => void,
 *   setTimeoutFn?: (fn: () => void, ms: number) => unknown,
 *   now?: () => number
 * }} YtVideoLiveRefreshDeps
 */

/**
 * 開いたままの動画で、合図ごとに 1 回だけ読み直す仕組みを作る。
 * @param {YtVideoLiveRefreshDeps} deps
 */
export function createYtVideoLiveRefresh(deps) {
  const now = deps.now || (() => Date.now());
  const setTimeoutFn = deps.setTimeoutFn || ((fn, ms) => setTimeout(fn, ms));
  let inFlight = false;
  let lastVid = '';
  let lastAt = 0;
  let busyUntil = 0;
  let runs = 0;

  /** @param {object} body */
  const post = (body) =>
    deps.fetchFn(NEXT_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });

  /** @param {Promise<Response>} p */
  async function readJson(p) {
    const res = await p;
    if (!res || res.status === 429) {
      busyUntil = now() + YT_LIVE_REFRESH_BUSY_MS;
      return null;
    }
    if (!res.ok) return null;
    return res.json();
  }

  /** @param {number} ms */
  const wait = (ms) => new Promise((resolve) => setTimeoutFn(() => resolve(undefined), ms));

  /** @param {string} vid */
  async function run(vid) {
    const client = deps.getContext()?.client;
    if (!client) return;
    const data = await readJson(post({ context: { client }, videoId: vid }));
    if (!data || deps.getVideoId() !== vid) return;
    const facts = ytLiveFactsFromNext(data, vid);
    deps.onFacts(vid, facts);
    if (!facts.newestToken) return;
    const tokenVid = ytVideoIdFromCommentContinuation(facts.newestToken);
    if (tokenVid && tokenVid !== vid) return;
    await wait(YT_LIVE_REFRESH_STEP_MS);
    if (deps.getVideoId() !== vid || now() < busyUntil) return;
    const page = await readJson(post({ context: { client }, continuation: facts.newestToken }));
    if (!page || deps.getVideoId() !== vid) return;
    deps.onComments(vid, page);
  }

  /**
   * 合図を受ける。読み直しを始めたら true。
   * @param {unknown} detail
   * @returns {boolean}
   */
  function onSignal(detail) {
    const m = FRESH_RE.exec(String(detail ?? ''));
    if (!m) return false;
    const vid = m[1];
    if (deps.getVideoId() !== vid) return false;
    const t = now();
    if (inFlight || t < busyUntil) return false;
    if (vid === lastVid && t - lastAt < YT_LIVE_REFRESH_MIN_GAP_MS) return false;
    inFlight = true;
    lastVid = vid;
    lastAt = t;
    runs += 1;
    run(vid)
      .catch(() => {})
      .finally(() => {
        inFlight = false;
      });
    return true;
  }

  return {
    onSignal,
    snapshot: () => ({ inFlight, lastVid, lastAt, busyUntil, runs })
  };
}
