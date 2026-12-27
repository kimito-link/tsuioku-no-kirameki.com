// ytPageViewerReader.js — YouTube のページ自身の世界で、同時視聴者数を data 属性に置く。
// 画面に「N 人が視聴中」が描かれる前でも、ytInitialData と updated_metadata には数がある。
// 隔離された content script はその属性を読む。ここでは DOM の文字は変えない。

import {
  concurrentViewersFromUpdatedMetadata,
  concurrentViewersInInnertube,
  parseYtInitialDataAssignment,
  subscriberCountTextInInnertube,
  videoIdFromYtInitialData,
} from './ytConcurrentViewers.js';
import { parseYtVideoIdFromUrl, ytOwnerIconFromInitialData } from './ytPageMeta.js';
import {
  classifyYtWatchContentKind,
  viewCountFromPlayerResponse,
  ytCommentCountFromInitialData,
  viewCountInInnertube,
  ytLiveFlagsFromPlayerOrInitial,
} from './ytVideoWatchMeta.js';
import { readYouTubeHypePoints, readYouTubeHypeRank } from '../videoWatch/videoOfficialMetrics.js';
import { ytVideoIdFromCommentContinuation } from './ytChatContinuationVideoId.js';
import { createYtCommentFeedPage } from './ytCommentFeedPage.js';
import { isYtCommentResponseUrl } from './ytCommentNextPage.js';
import { YT_COMMENT_FEED_LOAD_EVENT } from './ytCommentFeedStore.js';
import { createYtVideoLiveRefresh, YT_LIVE_REFRESH_MIN_GAP_MS } from './ytVideoLiveRefresh.js';

const VID_RE = /^[A-Za-z0-9_-]{11}$/;

/** @param {unknown} v */
function isVid(v) {
  return typeof v === 'string' && VID_RE.test(v);
}

/** @param {unknown} body */
function videoIdFromRequestBody(body) {
  if (body && typeof body === 'object' && isVid(/** @type {any} */ (body).videoId)) {
    return /** @type {any} */ (body).videoId;
  }
  if (typeof body !== 'string') return '';
  const m = body.match(/"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/);
  return m ? m[1] : '';
}

/** YouTube は本文を gzip で縮めて送る。 @param {Request} req */
async function requestText(req) {
  if (req.headers.get('content-encoding') !== 'gzip' || !req.body) return req.text();
  return new Response(req.body.pipeThrough(new DecompressionStream('gzip'))).text();
}

/** 自動再生で URL が変わった直後にも前の動画のコメントが要求される。
 * @param {unknown} body
 */
function commentVideoId(body) {
  if (typeof body !== 'string') return '';
  try {
    return ytVideoIdFromCommentContinuation(JSON.parse(body)?.continuation);
  } catch {
    return '';
  }
}

/**
 * 視聴ページのデータに、配信者の欄(登録者数が載る所)があるか。ショートには無い。
 * @param {any} data
 */
function hasYtOwnerRow(data) {
  const rows = data?.contents?.twoColumnWatchNextResults?.results?.results?.contents;
  return Array.isArray(rows) && rows.some((r) => r?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer);
}

/**
 * ページの世界で fetch / XHR と ytInitialData を見て、documentElement に数を書く。
 * チャット欄 iframe と、ページの中の別フレームでは動かない。
 */
export function startYtPageViewerReader() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.top !== window) return;
  if (/\/live_chat/.test(String(location.pathname || ''))) return;
  const root0 = document.documentElement;
  if (!root0 || root0.getAttribute('data-nl-yt-viewers-hook') === '1') return;
  root0.setAttribute('data-nl-yt-viewers-hook', '1');

  /** @type {{ videoId: string, count: number } | null} */
  let pending = null;
  /**
   * v0.1.2263: ページを読み直さずに動画を移ったとき(関連動画・ミックス・検索結果から開く)、window.ytInitialData と
   *   window.ytInitialPlayerResponse は最初に開いたページのまま。YouTube が移り終わりの知らせ(yt-navigate-finish)に付けて渡す
   *   新しい動画の中身(detail.response.response / playerResponse)を控えて読む。新しい通信・Observer・タイマーは足さない。
   *   これが無いと、移った先の動画で「配信かどうか」「再生数」が書かれず、横の欄がライブの形(同時視聴者数・応援 0)になり、
   *   会場モードのボタンも動画用に切り替わらなかった。
   * @type {{ data: any, player: any } | null}
   */
  let navResponse = null;
  let hasNavigated = false;

  const pageVideoId = () => {
    const fromUrl = parseYtVideoIdFromUrl(String(location.href || ''));
    if (fromUrl) return fromUrl;
    const attr = String(document.documentElement?.getAttribute('data-nl-yt-video-id') || '');
    if (isVid(attr)) return attr;
    try {
      const canon = parseYtVideoIdFromUrl(
        String(document.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''),
      );
      if (canon) return canon;
    } catch {
      /* まだ head が無い */
    }
    const fromData = videoIdFromYtInitialData(/** @type {any} */ (window).ytInitialData);
    return isVid(fromData) ? fromData : '';
  };

  /** @param {string} videoId @param {number} count */
  const publish = (videoId, count) => {
    if (!isVid(videoId) || !Number.isFinite(count)) return;
    const root = document.documentElement;
    if (!root) return;
    const pageId = pageVideoId();
    if (pageId && pageId !== videoId) return;
    root.setAttribute('data-nl-yt-video-id', videoId);
    if (root.getAttribute('data-nl-yt-is-live') === '0') {
      root.removeAttribute('data-nl-yt-viewers');
      return;
    }
    root.setAttribute('data-nl-yt-viewers', String(Math.floor(count)));
  };

  const flushPending = () => {
    const pageId = pageVideoId();
    if (!pending || !pageId || pending.videoId !== pageId) return;
    publish(pageId, pending.count);
    pending = null;
  };

  /** @param {any} data @param {unknown} body */
  const noteMetadata = (data, body) => {
    const reqId = videoIdFromRequestBody(body);
    const pageId = pageVideoId();
    if (reqId && pageId && reqId !== pageId) return;
    const id = pageId || reqId;
    if (!id) return;
    const count = concurrentViewersFromUpdatedMetadata(data, id);
    if (count == null) return;
    if (!pageId) {
      pending = { videoId: id, count };
      return;
    }
    publish(pageId, count);
  };

  const readInitial = () => {
    const pageId = pageVideoId();
    const w = /** @type {any} */ (window);
    const matches = (/** @type {string} */ candidateId) =>
      candidateId === pageId || (!candidateId && !hasNavigated);
    let data = [navResponse?.data, w.ytInitialData].find((candidate) =>
      candidate && matches(videoIdFromYtInitialData(candidate)));
    const player = [navResponse?.player, w.ytInitialPlayerResponse].find((candidate) =>
      candidate && matches(String(candidate.videoDetails?.videoId || '')));
    if (!data) {
      for (const script of document.querySelectorAll('script')) {
        const source = String(script.textContent || '');
        if (!source.includes('ytInitialData')) continue;
        const candidate = parseYtInitialDataAssignment(source);
        if (!candidate || !matches(videoIdFromYtInitialData(candidate))) continue;
        data = candidate;
        break;
      }
    }
    const id = pageId || videoIdFromYtInitialData(data);
    if (!id || (!data && !player)) {
      flushPending();
      return;
    }
    const count = concurrentViewersInInnertube(data, id);
    const subText = subscriberCountTextInInnertube(data);
    if (subText) document.documentElement?.setAttribute('data-nl-yt-subscribers', subText);
    // 配信者の欄はあるのに人数が無い=隠している。印だけ書き、画面に残った前のチャンネルの人数を使わせない
    if (subText || hasYtOwnerRow(data)) document.documentElement?.setAttribute('data-nl-yt-subscribers-video-id', id);
    if (count != null) publish(id, count);
    else flushPending();
    const ownerIcon = ytOwnerIconFromInitialData(data);
    if (ownerIcon) {
      document.documentElement?.setAttribute('data-nl-yt-owner-icon', ownerIcon);
      document.documentElement?.setAttribute('data-nl-yt-owner-icon-video-id', id);
    }
    publishVodSignals(data, player, id);
  };

  /**
   * 通常動画の再生数と、配信かどうかの印を data 属性に書く。同時視聴の属性は変えない。
   * @param {any} data
   * @param {any} player
   * @param {string} id
   */
  const publishVodSignals = (data, player, id) => {
    const root = document.documentElement;
    if (!root || !id) return;
    const views = viewCountInInnertube(data, id) ?? viewCountInInnertube(player, id) ?? viewCountFromPlayerResponse(player, id);
    if (views != null) {
      root.setAttribute('data-nl-yt-view-count', String(views));
      root.setAttribute('data-nl-yt-view-count-video-id', id);
    }
    // v0.1.2263: 動画の投稿日と長さ(プレーヤーの応答に既にある値だけ)。この動画の player のときだけ(playerFor)
    const micro = player?.microformat?.playerMicroformatRenderer;
    const pub = String(micro?.publishDate || micro?.uploadDate || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(pub)) root.setAttribute('data-nl-yt-publish-date', pub.slice(0, 25));
    // v0.1.2263: 動画そのもののいいね(player の microformat.likeCount・正確な整数の文字列)。ytInitialData は探さない
    const likes = String(micro?.likeCount ?? '');
    if (/^\d+$/.test(likes)) root.setAttribute('data-nl-yt-like-count', likes);
    const hype = readYouTubeHypePoints(document, data, player);
    if (hype != null) root.setAttribute('data-nl-yt-hype-points', String(hype));
    else root.removeAttribute('data-nl-yt-hype-points');
    // v0.1.2375: 公式のハイプ ランク(タイトル上の帯)。この動画の id を一緒に書き、別の動画の値を使わせない
    const hypeRank = readYouTubeHypeRank(document, data);
    if (hypeRank != null) {
      root.setAttribute('data-nl-yt-hype-rank', String(hypeRank));
      root.setAttribute('data-nl-yt-hype-rank-video-id', id);
    } else {
      root.removeAttribute('data-nl-yt-hype-rank');
      root.removeAttribute('data-nl-yt-hype-rank-video-id');
    }
    // v0.1.2308: コメント件数をページの初期データ(コメント欄の見出し)から先に取る。コメント欄までスクロールしなくても出す
    const cc = ytCommentCountFromInitialData(data);
    if (cc != null) {
      root.setAttribute('data-nl-yt-comment-count-init', String(cc));
      root.setAttribute('data-nl-yt-comment-count-init-video-id', id);
    }
    const len = String(player?.videoDetails?.lengthSeconds || '');
    if (/^\d+$/.test(len) && len !== '0') root.setAttribute('data-nl-yt-length-sec', len);
    const fromPlayer = ytLiveFlagsFromPlayerOrInitial(player);
    const fromData = ytLiveFlagsFromPlayerOrInitial(data);
    const isLive = fromPlayer.isLive ?? fromData.isLive;
    const isLiveContent = fromPlayer.isLiveContent ?? fromData.isLiveContent;
    if (isLive === true) root.setAttribute('data-nl-yt-is-live', '1');
    else if (isLive === false) root.setAttribute('data-nl-yt-is-live', '0');
    if (isLiveContent === true) root.setAttribute('data-nl-yt-is-live-content', '1');
    else if (isLiveContent === false) root.setAttribute('data-nl-yt-is-live-content', '0');
    if (isLive === false) root.removeAttribute('data-nl-yt-viewers');
    const viewersAttr = root.getAttribute('data-nl-yt-viewers');
    const viewersN = viewersAttr && /^\d+$/.test(viewersAttr) ? Number(viewersAttr) : null;
    const kind = classifyYtWatchContentKind({
      url: String(location.href || ''),
      isLive,
      isLiveContent,
      concurrentViewers: viewersN,
    });
    if (kind !== 'unknown') root.setAttribute('data-nl-yt-content-kind', kind);
    // v0.1.2263: 印をどの動画のものかと一緒に書く。読む側(content-chat-entry.js)は、いまの動画と違う印を使わない
    //   (移り終わりの知らせより先に 5 秒ごとの送信が走ると、前の動画の「ライブ」の印が新しい動画に付いていた)
    if (isLive != null || isLiveContent != null) root.setAttribute('data-nl-yt-kind-video-id', id);
  };

  /** @type {MutationObserver | null} */
  let obs = null;
  const arm = () => {
    const run = () => {
      try {
        readInitial();
      } catch {
        /* 1回失敗しても次の更新で読む */
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
    else run();
    if (obs) obs.disconnect();
    obs = new MutationObserver(() => {
      if (document.documentElement?.getAttribute('data-nl-yt-viewers')) {
        obs?.disconnect();
        obs = null;
        return;
      }
      run();
    });
    const root = document.documentElement;
    if (root) obs.observe(root, { childList: true, subtree: true });
    setTimeout(() => {
      obs?.disconnect();
      obs = null;
    }, 15000);
  };

  /**
   * v0.1.2354: コメントの最初の続きを探す元。いまの動画のものだけ使う(ショートは縦に送ると URL が先に変わり、
   *   前のショートの応答が残っていると、別のショートのコメントを読んでしまうため)。動画の番号が書かれていない応答は今までどおり使う。
   * @param {string} vid
   */
  const commentInitialDataFor = (vid) => {
    const reelId = (/** @type {any} */ d) => String(d?.replacementEndpoint?.reelWatchEndpoint?.videoId || '');
    if (navResponse && navResponse.data) {
      const id = String(navResponse.player?.videoDetails?.videoId || '') || videoIdFromYtInitialData(navResponse.data) || reelId(navResponse.data);
      return !id || !vid || id === vid ? navResponse.data : null;
    }
    const d = /** @type {any} */ (window).ytInitialData || null;
    if (!d) return null;
    const id = videoIdFromYtInitialData(d) || reelId(d);
    return !id || !vid || id === vid ? d : null;
  };

  const origFetch = window.fetch;
  // v0.1.2303: 動画のコメントを全部読む(council/yt-all-comments-PLAN.md)。YouTube 自身の /next の応答を横から読み、
  //   人が会場を下まで送った・「全部読む」を押したときだけ続きを 1 ページずつ取りに行く(ytCommentFeedPage.js)。
  const commentFeed = typeof origFetch === 'function'
    ? createYtCommentFeedPage({
      fetchFn: (url, init) => origFetch.call(window, url, init),
      getVideoId: () => pageVideoId(),
      getInitialData: () => commentInitialDataFor(pageVideoId()),
      getContext: () => {
        try {
          const cfg = /** @type {any} */ (window).ytcfg;
          return cfg && typeof cfg.get === 'function' ? cfg.get('INNERTUBE_CONTEXT') : null;
        } catch {
          return null;
        }
      },
      post: (msg) => window.postMessage(msg, String(location.origin || '*')),
    })
    : null;
  if (commentFeed) {
    document.addEventListener(YT_COMMENT_FEED_LOAD_EVENT, (/** @type {any} */ ev) => {
      try {
        commentFeed.onSignal(typeof ev?.detail === 'string' ? ev.detail : '');
      } catch {
        /* 合図が読めなくてもページは止めない */
      }
    });
  }
  // 2026-12-06(りんく「優先順位つけてちゃんと動作するようにして」): YouTube のページは開いたあと高評価・再生数を書き換えない。
  //   動画のタブが見えているあいだ、150 秒ごとに YouTube 自身の /next を読み直し、属性と新しいコメントを更新する(ytVideoLiveRefresh.js)。
  //   ライブ配信は自分で数が動くので読み直さない。
  if (typeof origFetch === 'function') {
    const liveRefresh = createYtVideoLiveRefresh({
      fetchFn: (url, init) => origFetch.call(window, url, init),
      getVideoId: () => pageVideoId(),
      getContext: () => {
        try {
          const cfg = /** @type {any} */ (window).ytcfg;
          return cfg && typeof cfg.get === 'function' ? cfg.get('INNERTUBE_CONTEXT') : null;
        } catch {
          return null;
        }
      },
      onFacts: (vid, facts) => {
        const root = document.documentElement;
        if (!root || pageVideoId() !== vid) return;
        if (facts.likes != null) root.setAttribute('data-nl-yt-like-count', String(facts.likes));
        if (facts.views != null) {
          root.setAttribute('data-nl-yt-view-count', String(facts.views));
          root.setAttribute('data-nl-yt-view-count-video-id', vid);
        }
        if (facts.subscribersText) {
          root.setAttribute('data-nl-yt-subscribers', facts.subscribersText);
          root.setAttribute('data-nl-yt-subscribers-video-id', vid);
        }
        if (facts.commentTotal != null) {
          root.setAttribute('data-nl-yt-comment-count-init', String(facts.commentTotal));
          root.setAttribute('data-nl-yt-comment-count-init-video-id', vid);
        }
      },
      onComments: (vid, data) => {
        if (commentFeed && pageVideoId() === vid) commentFeed.onFreshResponse(data);
      },
    });
    let refreshVid = '';
    let refreshSeenAt = 0;
    setInterval(() => {
      try {
        const vid = pageVideoId();
        if (!vid) return;
        if (vid !== refreshVid) {
          refreshVid = vid;
          refreshSeenAt = Date.now();
          return;
        }
        if (document.visibilityState !== 'visible') return;
        if (document.documentElement?.getAttribute('data-nl-yt-is-live') === '1') return;
        if (Date.now() - refreshSeenAt < YT_LIVE_REFRESH_MIN_GAP_MS) return;
        liveRefresh.onSignal(`fresh:${vid}`);
      } catch {
        /* 読み直せなくてもページは止めない */
      }
    }, 30_000);
  }
  /** @param {string} url */
  // v0.1.2359(レビュー⑤): ショートはコメントの続きが /youtubei/v1/browse で届くので、ショートのページでは browse も横読みする
  const isNextUrl = (url) => isYtCommentResponseUrl(url, location.pathname);
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      // 送信すると Request の本文は読めなくなる。送信前は複製だけにする。
      let copy;
      try {
        if (input instanceof Request && isNextUrl(input.url) && init?.body == null) copy = input.clone();
      } catch {
        /* 複製できなくてもそのまま送る */
      }
      const ret = origFetch.apply(this, /** @type {any} */ (arguments));
      try {
        const url = typeof input === 'string' ? input : String(/** @type {any} */ (input)?.url || '');
        if (commentFeed && isNextUrl(url)) {
          const atSend = pageVideoId();
          const body = copy ? requestText(copy).catch(() => '') : init?.body;
          Promise.resolve(ret)
            .then(async (res) => {
              if (!res || typeof res.clone !== 'function' || !res.ok) return;
              const [data, text] = await Promise.all([res.clone().json(), body]);
              const askedVid = commentVideoId(text) || atSend;
              commentFeed.onNextResponse(data, url.includes('/youtubei/v1/browse') ? 'browse' : 'next', askedVid);
            })
            .catch(() => {});
        }
        if (url.includes('youtubei/v1/updated_metadata')) {
          const body = init && init.body;
          Promise.resolve(ret)
            .then((res) => {
              if (!res || typeof res.clone !== 'function') return;
              res.clone().json().then((/** @type {any} */ data) => noteMetadata(data, body)).catch(() => {});
            })
            .catch(() => {});
        }
      } catch {
        /* ページの fetch は止めない */
      }
      return ret;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (/** @type {string} */ _method, /** @type {string} */ url) {
    try {
      /** @type {any} */ (this).__nlUrl = String(url || '');
    } catch {
      /* no-op */
    }
    return origOpen.apply(this, /** @type {any} */ (arguments));
  };
  XMLHttpRequest.prototype.send = function (/** @type {any} */ body) {
    try {
      if (commentFeed && isNextUrl(String(/** @type {any} */ (this).__nlUrl || ''))) {
        const atSend = pageVideoId();
        this.addEventListener('load', () => {
          try {
            if (this.status === 200) {
              const askedVid = commentVideoId(body) || atSend;
              const reqUrl = String(/** @type {any} */ (this).__nlUrl || '');
              commentFeed.onNextResponse(JSON.parse(String(this.responseText || '')), reqUrl.includes('/youtubei/v1/browse') ? 'browse' : 'next', askedVid);
            }
          } catch {
            /* 応答が JSON でなければ捨てる */
          }
        });
      }
      if (String(/** @type {any} */ (this).__nlUrl || '').includes('youtubei/v1/updated_metadata')) {
        this.addEventListener('load', () => {
          try {
            noteMetadata(JSON.parse(String(this.responseText || '')), body);
          } catch {
            /* 応答が JSON でなければ捨てる */
          }
        });
      }
    } catch {
      /* ページの XHR は止めない */
    }
    return origSend.apply(this, /** @type {any} */ (arguments));
  };

  arm();
  window.addEventListener('yt-navigate-finish', (/** @type {any} */ ev) => {
    pending = null;
    commentFeed?.onNavigate();
    hasNavigated = true;
    try {
      const r = ev && ev.detail && ev.detail.response;
      navResponse = r && typeof r === 'object' && (r.response || r.playerResponse)
        ? { data: r.response || null, player: r.playerResponse || null }
        : null;
    } catch {
      navResponse = null;
    }
    const root = document.documentElement;
    root?.removeAttribute('data-nl-yt-viewers');
    root?.removeAttribute('data-nl-yt-video-id');
    root?.removeAttribute('data-nl-yt-view-count');
    root?.removeAttribute('data-nl-yt-owner-icon');
    root?.removeAttribute('data-nl-yt-owner-icon-video-id');
    root?.removeAttribute('data-nl-yt-view-count-video-id');
    // 登録者数を隠しているチャンネルの動画へ移ると新しい数が来ないので、消さないと前のチャンネルの人数が残る
    root?.removeAttribute('data-nl-yt-subscribers');
    root?.removeAttribute('data-nl-yt-subscribers-video-id');
    root?.removeAttribute('data-nl-yt-is-live');
    root?.removeAttribute('data-nl-yt-is-live-content');
    root?.removeAttribute('data-nl-yt-content-kind');
    root?.removeAttribute('data-nl-yt-kind-video-id');
    root?.removeAttribute('data-nl-yt-publish-date');
    root?.removeAttribute('data-nl-yt-length-sec');
    root?.removeAttribute('data-nl-yt-like-count');
    root?.removeAttribute('data-nl-yt-hype-points');
    root?.removeAttribute('data-nl-yt-hype-rank');
    root?.removeAttribute('data-nl-yt-hype-rank-video-id');
    setTimeout(arm, 0);
  });
}
