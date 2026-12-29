// ytCommentFeedPage.js — YouTube のページの世界で、動画のコメントを全部読むための部品(v0.1.2303)。
// りんく 11-30「ユーザーはすべてのこめんとがみたいはず」・選択「横読み+全部読むボタン」・「遅滞ロードは？」。
// 計画: council/yt-all-comments-PLAN.md。
//
// 2 つの仕事だけ:
//  1. 横読み: YouTube 自身がコメントの続きを取りに行った応答(/youtubei/v1/next)を読み、隔離された世界へ渡す。
//     通信は増えない(ytPageViewerReader.js の既存の fetch/XHR フックから呼ばれる)。
//  2. 続きを読む: 隔離された世界から合図(人が会場を下まで送った=more・「全部読む」ボタン=all・止める=stop)が来たときだけ、
//     YouTube と同じ続きの要求を 1 ページ(20 件)ずつ送る。
//     決まり: 同じサイトの cookie を付ける(credentials:'same-origin'。cookie を外すと YouTube が 403 の Sorry を返す・2026-12-26 実測)/前の要求が終わるまで次を送らない/
//     all は 2 秒あける/429 か 2 回続けて失敗で止める/別の動画へ移ったら止める/続きが無くなれば終わり/1 動画 20,000 件まで。
//     ★開いただけでは何も送らない(合図が来たときだけ)。
import { parseYtCommentNextPage, ytFirstCommentContinuationFromInitialData } from './ytCommentNextPage.js';
import { VIDEO_FEED_COMMENTS_OFF } from '../videoWatch/videoCommentFeedBar.js';
import { ytVideoIdFromCommentContinuation } from './ytChatContinuationVideoId.js';
import { YT_COMMENT_FEED_MAX, YT_COMMENT_FEED_MSG } from './ytCommentFeedStore.js';

/** all のときの間隔(人が下へ送る速さより遅い) */
export const YT_COMMENT_FEED_GAP_MS = 2000;
/** 失敗のあと 1 回だけやり直すまでの間隔 */
export const YT_COMMENT_FEED_RETRY_MS = 5000;

/** @param {ReturnType<typeof parseYtCommentNextPage>} page @param {string} videoId */
function belongsToVideo(page, videoId) {
  const id = [page.nextToken, ...page.replyTokens].map(ytVideoIdFromCommentContinuation).find(Boolean);
  return !id || id === videoId;
}

/**
 * @param {{
 *   fetchFn: (url: string, init: any) => Promise<any>,
 *   getVideoId: () => string,
 *   getInitialData: () => any,
 *   getContext: () => any,
 *   post: (msg: any) => void,
 *   setTimeoutFn?: (fn: () => void, ms: number) => any,
 *   clearTimeoutFn?: (id: any) => void,
 *   now?: () => number,
 *   max?: number,
 * }} deps
 */
export function createYtCommentFeedPage(deps) {
  const setT = deps.setTimeoutFn || ((fn, ms) => setTimeout(fn, ms));
  const clearT = deps.clearTimeoutFn || ((id) => clearTimeout(id));
  const now = deps.now || (() => Date.now());
  const max = Number.isFinite(Number(deps.max)) ? Number(deps.max) : YT_COMMENT_FEED_MAX;

  let vid = '';
  let token = '';
  /** v0.1.2354: 続きを取りに行く先。ショートは /browse(通常の動画は /next) */
  let api = /** @type {'next' | 'browse'} */ ('next');
  let ownStarted = false;
  let inFlight = false;
  let mode = '';
  let errors = 0;
  let loaded = 0;
  /** @type {number | null} */
  let total = null;
  let done = false;
  let error = '';
  // v0.1.2308: たたまれた返信の続き。上の階のコメントを読み終えたら、ここから順に読む(全部読むのとき)
  let mainDone = false;
  /** @type {string[]} */
  let replyQueue = [];
  /** @type {Set<string>} */
  let replySeen = new Set();
  // v0.1.2329: 読んだコメントの番号。ページのスクロールで YouTube 自身が同じページを読み直しても、読んだ数を二重に数えない
  /** @type {Set<string>} */
  let seenIds = new Set();
  let lastPageAllKnown = false;
  let autoAt = 0;
  // 2026-12-06(りんく「記録のうち、コメントいくつ・返信いくつ」): 全部読むのとき、上の階と返信の列を交互に読む番
  let replyTurn = false;
  const queueReply = (/** @type {string} */ tok) => {
    if (!tok || replySeen.has(tok) || replySeen.size >= 5000) return;
    replySeen.add(tok);
    replyQueue.push(tok);
  };
  /** @type {any} */
  let timer = null;
  let gen = 0;

  const resetFor = (/** @type {string} */ v) => {
    if (timer != null) clearT(timer);
    timer = null;
    vid = v;
    token = '';
    api = 'next';
    ownStarted = false;
    inFlight = false;
    mode = '';
    errors = 0;
    loaded = 0;
    total = null;
    done = false;
    error = '';
    mainDone = false;
    replyQueue = [];
    replySeen = new Set();
    seenIds = new Set();
    lastPageAllKnown = false;
    autoAt = 0;
    replyTurn = false;
    gen += 1;
  };
  const sync = () => {
    const v = String(deps.getVideoId() || '');
    if (v !== vid) resetFor(v);
    return v;
  };
  // v0.1.2375: hasMore は上の階の続きか、まだ読んでいない返信の列があるあいだ true(done は両方尽きたときだけ)
  const stateOf = () => ({ loading: inFlight || (mode === 'all' && !done && !error), mode, done, error, hasMore: (!!token || replyQueue.length > 0) && !done });
  const post = (/** @type {any[]} */ comments) => {
    if (!vid) return;
    try {
      deps.post({ source: YT_COMMENT_FEED_MSG, videoId: vid, comments, total, state: stateOf() });
    } catch {
      /* 渡せなくてもページは止めない */
    }
  };

  /**
   * @param {{ isComments: boolean, comments: any[], nextToken: string, nextApi?: '' | 'next' | 'browse', total: number | null, isReplies: boolean, replyTokens?: string[] }} page
   * @param {boolean} own
   * @param {'' | 'next' | 'browse'} [sourceApi] 横読みした応答の送り先。トークン自身に apiUrl が無いとき使う
   */
  const takePage = (page, own, sourceApi = '', asReply = false) => {
    if (page.total != null) total = page.total;
    const room = Math.max(0, max - loaded);
    const fresh = page.comments.filter((c) => !(c && typeof c.commentId === 'string' && c.commentId && seenIds.has(c.commentId)));
    lastPageAllKnown = page.comments.length > 0 && fresh.length === 0;
    const comments = fresh.slice(0, room);
    for (const c of comments) if (c && typeof c.commentId === 'string' && c.commentId) seenIds.add(c.commentId);
    loaded += comments.length;
    for (const rt of page.replyTokens || []) queueReply(rt);
    const adopt = (/** @type {string} */ tok) => {
      token = tok;
      // トークンの apiUrl を先にし、無ければ横読みした応答の送り先。browse の印を next の既定で送らない
      const kind = page.nextApi === 'browse' || page.nextApi === 'next' ? page.nextApi : (sourceApi === 'browse' || sourceApi === 'next' ? sourceApi : '');
      if (kind) api = kind;
    };
    if (page.isReplies || asReply) {
      if (page.nextToken) queueReply(page.nextToken); // 「返信をさらに表示」の続き
    } else if (own) {
      adopt(page.nextToken || '');
      if (!page.nextToken) mainDone = true;
    } else if (!ownStarted && page.nextToken) {
      // 横読みに続きの印が無いときは、既に持っているトークンを消さない(最初の20件で止まらない)
      adopt(page.nextToken);
    }
    if (own && mainDone && !token && replyQueue.length === 0) {
      done = true;
      mode = '';
    }
    if (loaded >= max) {
      done = true;
      mode = '';
    }
    return comments;
  };

  const step = () => {
    timer = null;
    const v = sync();
    if (!v || !mode || inFlight || done) return;
    // 横読みで件数が付いていても、続きのトークンを取りこぼしていたら最初の続きから読む(20件で止まらない)
    if (!token && !ownStarted) {
      const first = ytFirstCommentContinuationFromInitialData(deps.getInitialData());
      const firstVid = ytVideoIdFromCommentContinuation(first.token);
      if (firstVid && firstVid !== v) {
        // 移動直後は前の動画の続きだけ残ることがある。今の動画を読み終えたことにしない。
        mode = '';
        error = 'failed';
        post([]);
        return;
      }
      if (first.off) {
        mode = '';
        error = VIDEO_FEED_COMMENTS_OFF;
        post([]);
        return;
      }
      if (first.token) {
        token = first.token;
        api = first.api;
      }
    }
    let useTok = token;
    let fromReply = false;
    // v0.1.2375(りんく 12-04): 上の階の続きを読み終えたら、続きを読むでも返信の列を 1 ページずつ読む(全部読むと同じ道)。
    //   以前は全部読むのときだけで、続きを読むは上の階が尽きると止まり「返信 N 件はまだ」のままだった。
    //   失敗したら同じトークンを残す(成功するまで列から外さない)
    if (!useTok && replyQueue.length) {
      useTok = replyQueue[0];
      fromReply = true;
    } else if (useTok && replyQueue.length && mode === 'all') {
      // 2026-12-06: 上の階を読み終えるまで返信を読まないと、コメントの多い動画では何十分も「返信 0 件」のままだった。
      //   全部読むのときは、上の階 1 ページ・返信 1 ページを交互に読む。間隔(2 秒)と失敗で止まる決まりは同じなので、
      //   YouTube へ送る回数の速さは増えない(読む順番だけ変える)
      if (replyTurn) {
        useTok = replyQueue[0];
        fromReply = true;
      }
      replyTurn = !replyTurn;
    }
    if (!useTok) {
      // 続きが無い(コメントが無い・閉じている・形が変わって探せない)。正直に「これ以上ありません」
      done = true;
      mode = '';
      post([]);
      return;
    }
    const myGen = gen;
    inFlight = true;
    post([]);
    const ctx = deps.getContext();
    const client = ctx && typeof ctx === 'object' && ctx.client && typeof ctx.client === 'object' ? ctx.client : null;
    if (!client) {
      inFlight = false;
      error = 'no-context';
      mode = '';
      post([]);
      return;
    }
    const body = JSON.stringify({ context: { client }, continuation: useTok });
    const fail = (/** @type {string} */ why) => {
      if (myGen !== gen || String(deps.getVideoId() || '') !== vid) return;
      inFlight = false;
      errors += 1;
      if (why === 'busy' || errors >= 2) {
        error = why === 'busy' ? 'busy' : 'failed';
        mode = '';
        post([]);
        return;
      }
      post([]);
      if (mode) timer = setT(step, YT_COMMENT_FEED_RETRY_MS);
    };
    let p;
    try {
      p = Promise.resolve(deps.fetchFn(api === 'browse' ? '/youtubei/v1/browse?prettyPrint=false' : '/youtubei/v1/next?prettyPrint=false', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body,
      }));
    } catch {
      fail('failed');
      return;
    }
    const stale = () => {
      if (myGen !== gen) return true;
      if (String(deps.getVideoId() || '') !== vid) {
        sync(); // 別の動画へ移った: 読みかけを捨てる
        return true;
      }
      return false;
    };
    p.then((res) => {
      if (stale()) return null;
      if (!res || res.status === 429) {
        fail('busy');
        return null;
      }
      if (!res.ok) {
        fail('failed');
        return null;
      }
      return res.json().then((/** @type {any} */ data) => {
        if (stale()) return;
        const page = parseYtCommentNextPage(data, { nowMs: now() });
        if (!page.isComments || !belongsToVideo(page, v)) {
          fail('failed');
          return;
        }
        inFlight = false;
        errors = 0;
        error = '';
        ownStarted = true;
        if (fromReply && replyQueue[0] === useTok) replyQueue.shift();
        const comments = takePage(page, true, '', fromReply);
        if (mode === 'more') mode = '';
        post(comments);
        if (mode === 'all' && (token || replyQueue.length) && !done) timer = setT(step, YT_COMMENT_FEED_GAP_MS);
      });
    }).catch(() => fail('failed'));
  };

  return {
    /**
     * YouTube 自身の続きの応答(横読み)。コメントでなければ何もしない。
     * @param {any} data
     * @param {'' | 'next' | 'browse'} sourceApi この応答が来た送り先。トークンに apiUrl が無い browse 応答を next へ送らない
     * @param {string} askedVid 頼んだときに見ていた動画。返事を待つ間に次の動画へ移ったら、前の動画のコメントなので捨てる
     */
    onNextResponse(data, sourceApi, askedVid) {
      try {
        const v = sync();
        if (!v || v !== askedVid) return;
        const page = parseYtCommentNextPage(data, { nowMs: now() });
        if (!page.isComments) return;
        // 送った本文から動画を読めず URL の動画とみなしたときも、返事の中の続きの印が別の動画なら使わない
        if (!belongsToVideo(page, v)) return;
        const kind = sourceApi === 'browse' || sourceApi === 'next' ? sourceApi : '';
        const comments = takePage(page, false, kind);
        post(comments);
        // v0.1.2329(りんく「会場で読んだあと、ページをスクロールしても記録が増えない」): 会場が先に読んだ分を、
        //   ページが読み直しただけ(全部読んだことのあるコメント)なら、ページの1回のスクロールにつき続きを1ページだけ読む
        const t = now();
        if (!page.isReplies && lastPageAllKnown && ownStarted && token && !done && !inFlight && !mode && timer == null && t - autoAt >= YT_COMMENT_FEED_GAP_MS) {
          autoAt = t;
          mode = 'more';
          timer = setT(step, 0);
        }
      } catch {
        /* 読めない応答は捨てる(ページは止めない) */
      }
    },
    /**
     * 2026-12-06(りんく「優先順位つけてちゃんと動作するようにして」): 開いたままのあいだに読み直した「新しい順」の 1 ページ目。
     * まだ読んでいないコメントだけ足す。続きのトークン・返信の列・読み終わりの印は変えない(全部読むの途中を壊さない)。
     * @param {any} data
     * @returns {number} 足した件数
     */
    onFreshResponse(data) {
      try {
        if (!sync()) return 0;
        const page = parseYtCommentNextPage(data, { nowMs: now() });
        if (!page.isComments || page.isReplies || !belongsToVideo(page, vid)) return 0;
        const room = Math.max(0, max - loaded);
        const comments = page.comments
          .filter((c) => c && typeof c.commentId === 'string' && c.commentId && !seenIds.has(c.commentId))
          .slice(0, room);
        for (const c of comments) seenIds.add(c.commentId);
        loaded += comments.length;
        if (comments.length) post(comments);
        return comments.length;
      } catch {
        return 0;
      }
    },
    /** 隔離された世界からの合図 '<more|all|stop>:<videoId>' @param {unknown} detail */
    onSignal(detail) {
      const m = String(detail || '').match(/^(more|all|stop):([A-Za-z0-9_-]{11})$/);
      if (!m) return;
      const v = sync();
      if (!v || m[2] !== v) return;
      if (m[1] === 'stop') {
        mode = '';
        if (timer != null) clearT(timer);
        timer = null;
        post([]);
        return;
      }
      if (done) {
        post([]);
        return;
      }
      if (m[1] === 'all') mode = 'all';
      else if (mode !== 'all') mode = 'more';
      error = '';
      errors = 0;
      if (!inFlight && timer == null) step();
    },
    /** ページを移った。別の動画なら読みかけを捨てる。YouTube は最初の表示でも移動の知らせを出すので、同じ動画なら読み続ける */
    onNavigate() {
      sync();
    },
    /** 計器・テスト用 */
    snapshot: () => ({ vid, token, api, ownStarted, inFlight, mode, errors, loaded, total, done, error, replyQueued: replyQueue.length }),
  };
}
