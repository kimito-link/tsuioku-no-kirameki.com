/**
 * 【層】L1 小さな読み手(通信は差し替えられる fetchJson 1 本だけ・既定は fetch。DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】ニコニコ動画の通常動画で、ページが最初に読んだ分より古いコメント(過去ログ)を、時刻をさかのぼって 1 回ずつ読み足すこと
 * 【この箱に入らないもの】コメントの形をそろえること(nicoVideoComments.js)・カードを作ること(nicoVideoWatchCard.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】ニコ動の過去ログの読み方(どこまで読んだか・読めない理由)はこのファイル
 *
 * 2026-12-07(りんく「YouTube みたいに全部完了にできないの?」):
 *   ページが最初に受け取るコメントは各スレッドの新しい方から約 1,000 件だけ(11,774 件の動画で 2,002 件で止まっていた)。
 *   nvcomment は additionals.when(この時刻より前)を付けると、その前の 500〜1,000 件(easy は 125 件前後)を返す(プレミアム会員の Chrome で実測・sm9 で 4 回続けて重なりなし)。
 *   ログインしていないと when 付きは 400 INVALID_TOKEN(v0.1.2375 実測)。読み方の鍵(threadKey)はページと同じ視聴データ(api/watch/v3)から 1 回だけ取る。
 *   ログインしていないと api/watch/v3 そのものが 400 UNAUTHORIZED を返す(2026-12-22 実測)。視聴データは無いので、この番号でログインの壁と分ける。
 *   ・1 回の合図で 1 回だけ読む(横の欄・会場の見回り 3 秒に 1 回)。続けて回るタイマーは持たない。
 *   ・読んだ数が上限(VIDEO_COMMENT_FEED_MAX)に届いたら止める(数百万件の動画を全部は読まない)。
 */
import { safeSlice } from '../htmlText.js';

/** 動画 1 本で読み足す行の上限(YouTube の YT_COMMENT_FEED_MAX と同じ 20,000 件) */
export const NICO_VIDEO_WALK_MAX_ROWS = 20_000;
/** 1 回に頼む数(nvcomment は main で 500 件・easy で約 125 件を返す) */
export const NICO_VIDEO_WALK_RES_FROM = -1000;
/** 新しい行がなく、最古の時刻も進まなければ終わりとみなす回数 */
export const NICO_VIDEO_WALK_MAX_EMPTY = 2;

/** @typedef {'login' | 'premium' | 'failed'} NicoWalkErrorKind */

/**
 * 視聴データ(api/watch/v3 の data)から、コメントを読む口・対象・鍵とログインの状態。読めなければ null。
 * @param {any} data
 * @returns {{ server: string, params: any, threadKey: string, loggedIn: boolean, premium: boolean, total: number | null } | null}
 */
export function nicoNvCommentFromWatchData(data) {
  const nv = data?.comment?.nvComment;
  const server = String(nv?.server || '');
  if (!/^https:\/\/[a-z0-9.-]+\.nicovideo\.jp$/i.test(server)) return null;
  const targets = Array.isArray(nv?.params?.targets) ? nv.params.targets.filter((/** @type {any} */ t) => t && t.id && t.fork) : [];
  if (!targets.length || !nv.threadKey) return null;
  const total = Number(data?.video?.count?.comment);
  return {
    server,
    params: { ...nv.params, targets },
    threadKey: String(nv.threadKey),
    loggedIn: !!data?.viewer,
    premium: data?.viewer?.isPremium === true,
    total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : null,
  };
}

/**
 * @param {string} videoId
 * @param {number} nowMs
 */
export function nicoWatchApiUrl(videoId, nowMs) {
  const id = String(videoId || '');
  if (!/^(?:sm|so|nm)\d{1,12}$/.test(id)) return '';
  return `https://www.nicovideo.jp/api/watch/v3/${id}?actionTrackId=${'nlsWalk0000'}_${Math.floor(Number(nowMs) || 0)}`;
}

/**
 * nvcomment の 1 スレッドぶんの応答 → コメントの行(nicoVideoCommentRowsFromNvcommentJson と同じ形)。
 * @param {any} th
 * @param {string} fork
 */
function rowsOfThread(th, fork) {
  const comments = Array.isArray(th?.comments) ? th.comments : [];
  /** @type {{ no: number, userId: string, text: string, vposMs: number | null, nicoru: number, postedAtMs: number, fork: string }[]} */
  const out = [];
  for (const c of comments) {
    const userId = String(c?.userId || '').trim();
    const text = safeSlice(String(c?.body ?? '').replace(/\s+/g, ' ').trim(), 160);
    const no = Math.floor(Number(c?.no) || 0);
    if (!userId || !text || no <= 0) continue;
    const vpos = Number(c?.vposMs);
    out.push({
      no,
      userId,
      text,
      vposMs: Number.isFinite(vpos) && vpos >= 0 ? Math.floor(vpos) : null,
      nicoru: Math.max(0, Math.floor(Number(c?.nicoruCount) || 0)),
      postedAtMs: Date.parse(String(c?.postedAt || '')) || 0,
      fork,
    });
  }
  return out;
}

/** @param {{ fork: string, no: number }} r */
export function nicoWalkRowKey(r) {
  return `${r.fork === 'easy' ? 'e' : 'm'}${r.no}`;
}

/**
 * ページと同じ origin からの読み取り(TikTok・Kick の読み手と同じく、差し替えられる既定の 1 本)。
 * @param {string} url
 * @param {RequestInit} [init]
 * @returns {Promise<{ status: number, json: any }>}
 */
async function defaultFetchJson(url, init) {
  const res = await fetch(url, init);
  /** @type {any} */
  let json = null;
  try { json = await res.json(); } catch { /* 形が違えば json は null */ }
  return { status: res.status, json };
}

/**
 * @param {{
 *   fetchJson?: (url: string, init?: RequestInit) => Promise<{ status: number, json: any }>,
 *   now?: () => number,
 *   maxRows?: number,
 * }} deps
 */
export function createNicoVideoCommentWalk(deps) {
  const fetchJson = typeof deps.fetchJson === 'function' ? deps.fetchJson : defaultFetchJson;
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const maxRows = Number(deps.maxRows) > 0 ? Math.floor(Number(deps.maxRows)) : NICO_VIDEO_WALK_MAX_ROWS;
  /**
   * @typedef {{
   *   nv: ReturnType<typeof nicoNvCommentFromWatchData>,
   *   rows: Map<string, any>,
   *   cursor: Record<string, number>,
   *   doneTargets: Set<string>,
   *   empties: Record<string, number>,
   *   inFlight: boolean,
   *   error: NicoWalkErrorKind | '',
   *   keyRetried: boolean,
   * }} WalkState
   */
  /** @type {Map<string, WalkState>} */
  const byVideo = new Map();

  /** @param {string} id */
  function stateOf(id) {
    let st = byVideo.get(id);
    if (!st) {
      st = { nv: null, rows: new Map(), cursor: {}, doneTargets: new Set(), empties: {}, inFlight: false, error: '', keyRetried: false };
      byVideo.clear(); // ページにいるのは動画 1 本だけ
      byVideo.set(id, st);
    }
    return st;
  }

  /**
   * まだ読み終えていないスレッド。チャンネルの動画は同じ main が 2 つある(default と community・so47062888 実測)ので、id と fork の組で数える。
   * @param {WalkState} st
   * @returns {{ id: string, fork: string, key: string }[]}
   */
  function targetsLeft(st) {
    return (st.nv?.params?.targets || [])
      .map((/** @type {any} */ t) => ({ id: String(t.id), fork: String(t.fork), key: `${t.id}:${t.fork}` }))
      .filter((/** @type {{ fork: string, key: string }} */ t) => (t.fork === 'main' || t.fork === 'easy') && !st.doneTargets.has(t.key));
  }

  /** @param {WalkState} st */
  function exhausted(st) {
    return !!st.nv && targetsLeft(st).length === 0;
  }

  /**
   * @param {string} id
   * @returns {Promise<NonNullable<ReturnType<typeof nicoNvCommentFromWatchData>> | NicoWalkErrorKind>} 読む鍵。読めなければ理由
   */
  async function loadKey(id) {
    const url = nicoWatchApiUrl(id, now());
    if (!url) return 'failed';
    const res = await fetchJson(url, { credentials: 'include', headers: { 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' } });
    if (String(res.json?.meta?.errorCode || '') === 'UNAUTHORIZED') return 'login';
    const nv = res.status === 200 ? nicoNvCommentFromWatchData(res.json?.data) : null;
    if (!nv) return 'failed';
    return nv.loggedIn ? nv : 'login';
  }

  return {
    /**
     * 1 回だけ読み足す。新しい行が足されたら true。
     * @param {string} videoId
     * @param {readonly { fork: string, no: number, postedAtMs: number }[]} pageRows ページが最初に読んだ行(ここより古い方から読む)
     */
    async more(videoId, pageRows) {
      const id = String(videoId || '');
      if (!id) return false;
      const st = stateOf(id);
      if (st.inFlight || st.error || exhausted(st) || st.rows.size >= maxRows) return false;
      st.inFlight = true;
      try {
        if (!st.nv) {
          const key = await loadKey(id);
          if (typeof key === 'string') { st.error = key; return false; }
          st.nv = key;
        }
        const target = targetsLeft(st)[0];
        if (!target) return false;
        const { fork, key } = target;
        if (!(key in st.cursor)) {
          // 今からさかのぼる。ページの最初の分は新しい側と古い側が飛び飛びなので、
          // その古い時刻から始めると間を読み飛ばす(so47062888 で約200件抜けた)。ページの行は印だけ付ける
          const own = (Array.isArray(pageRows) ? pageRows : []).filter((r) => r && r.fork === fork);
          st.cursor[key] = Math.floor(now() / 1000);
          for (const r of own) if (!st.rows.has(nicoWalkRowKey(r))) st.rows.set(nicoWalkRowKey(r), null);
        }
        const nv = st.nv;
        const body = {
          params: { ...nv.params, targets: [{ id: target.id, fork }] },
          threadKey: nv.threadKey,
          additionals: { when: st.cursor[key], res_from: NICO_VIDEO_WALK_RES_FROM },
        };
        const res = await fetchJson(`${nv.server}/v1/threads`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' },
          body: JSON.stringify(body),
        });
        const code = String(res.json?.meta?.errorCode || '');
        if (res.status !== 200) {
          if (code === 'EXPIRED_TOKEN' && !st.keyRetried) { st.keyRetried = true; st.nv = null; return false; }
          st.error = code === 'INVALID_TOKEN' ? (nv.premium ? 'failed' : 'premium') : 'failed';
          return false;
        }
        const th = (Array.isArray(res.json?.data?.threads) ? res.json.data.threads : []).find((/** @type {any} */ t) => String(t?.fork) === fork && String(t?.id) === target.id);
        const got = rowsOfThread(th, fork);
        // 指定したスレッドの空配列だけが終端。読めない応答では読み直す位置を動かさない。
        if (!Array.isArray(th?.comments) || (th.comments.length && !got.length)) {
          st.error = 'failed';
          return false;
        }
        let fresh = 0;
        for (const r of got) {
          const k = nicoWalkRowKey(r);
          if (st.rows.has(k)) continue;
          if (st.rows.size >= maxRows) break;
          st.rows.set(k, r);
          fresh += 1;
        }
        const oldestSec = got.length ? Math.floor(Math.min(...got.map((r) => r.postedAtMs || Infinity)) / 1000) : NaN;
        if (!got.length || got.some((r) => r.no <= 1)) {
          st.doneTargets.add(key);
        } else if (fresh === 0 && !(oldestSec + 1 < st.cursor[key])) {
          st.empties[key] = (st.empties[key] || 0) + 1;
          if (st.empties[key] >= NICO_VIDEO_WALK_MAX_EMPTY) st.doneTargets.add(key);
          // when は指定秒を含まない。直前の秒を飛ばさないよう 1 秒だけ進める。
          st.cursor[key] -= 1;
        } else {
          st.empties[key] = 0;
          // 同じ秒の残りを取りこぼさないよう、その秒の終わりから(重なった分は上で捨てる)
          st.cursor[key] = Number.isFinite(oldestSec) ? Math.min(st.cursor[key] - 1, oldestSec + 1) : st.cursor[key] - 1;
        }
        return fresh > 0;
      } catch {
        st.error = 'failed';
        return false;
      } finally {
        st.inFlight = false;
      }
    },
    /** 人が「もう一度読む」を押した: 失敗の印を消し、読む鍵から取り直す(ログイン・会員の壁は消さない) @param {string} videoId */
    clearFailure(videoId) {
      const st = byVideo.get(String(videoId || ''));
      if (!st || st.inFlight || st.error !== 'failed') return;
      st.error = '';
      st.nv = null;
      st.keyRetried = false;
    },
    /** 読み足した行(古い方へ読んだ順) @param {string} videoId */
    rows(videoId) {
      const st = byVideo.get(String(videoId || ''));
      if (!st) return [];
      return [...st.rows.values()].filter(Boolean);
    },
    /**
     * 会場・横の欄の「続きを読む」に渡す状態(YouTube の commentFeed と同じ形)。
     * @param {string} videoId
     * @param {number} pageCount ページが最初に読んだ行の数
     */
    feedState(videoId, pageCount) {
      const st = byVideo.get(String(videoId || ''));
      const base = Math.max(0, Math.floor(Number(pageCount) || 0));
      if (!st) return { loaded: base, loading: false, hasMore: true };
      const added = [...st.rows.values()].filter(Boolean).length;
      const full = st.rows.size >= maxRows;
      const done = exhausted(st);
      return {
        loaded: base + added,
        loading: st.inFlight,
        hasMore: !done && !full && (!st.error || st.error === 'failed'), // 失敗は続きが残っている。ログイン・会員の壁は先が無い
        done,
        full,
        ...(st.error ? { error: st.error } : {}),
        ...(st.nv?.total != null ? { total: st.nv.total } : {}),
      };
    },
  };
}
