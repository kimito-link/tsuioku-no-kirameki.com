// content-chat-entry.js — YouTube Live チャット欄 DOM の監視・コメント取得 Content Script
/* global chrome, window, document, setTimeout, clearTimeout, setInterval, NodeFilter, HTMLElement */

import {
  parseYtChatElement,
  extractYtWatchConcurrentViewersFromText,
} from '../../src/lib/youtube/ytChatParse.js';
import { openChatItemMenuForAuthor } from '../../src/extension/ytChatModerationMenu.js';
import { ytChatElementIsDeleted } from '../../src/lib/youtube/ytChatDeleted.js';
import { firstYtReplayContinuation, readYtReplayChat, saveYtReplayItems } from '../../src/lib/youtube/ytReplayAllChatContinuation.js';
import { classifyYtChatInputBlock } from '../../src/lib/youtube/ytChatInputBlock.js';
import { createYtEchoDedupe, createYtEchoAlias } from '../../src/lib/youtube/ytChatEchoDedupe.js';
import { YT_CHAT_REMOVED_EVENT, parseYtChatRemovedDetail } from '../../src/lib/youtube/ytChatRemoval.js';
import { installYtHiddenTimers, relayYtHiddenTicks } from '../../src/extension/ytHiddenTimers.js';
import { ytReplayRowTs } from '../../src/lib/youtube/ytPostedAt.js';
import {
  parseYtVideoIdFromUrl,
  isYtWatchLikeUrl,
  pickYtBroadcasterIconUrl,
  ytOwnerIconFromRoot,
  ytHandleLivePendingKey,
} from '../../src/lib/youtube/ytPageMeta.js';
import {
  classifyYtWatchContentKind,
  ytShouldCollectWatchPageComments,
  ytVideoCommentAuthorsFromDom,
  ytVideoCommentAuthorsFromInnertube,
  mergeYtVideoCommentAuthors,
  ytVideoCommentsFromDom,
  YT_DOM_SCAN_CHUNK,
  readYtWatchIndicators, ytWatchDomIsFor, ytWatchDomVideoIds, ytCommentCountFromDom,
  concurrentViewersIsViewCountLeak,
  ytPlaybackCountForKind,
} from '../../src/lib/youtube/ytVideoWatchMeta.js';
import { askPageToTagYtCommentPhotos, readYtCommentEntities } from '../../src/lib/youtube/ytCommentPhotoTag.js';
import { createYtCommentScanGate, ytCommentScanSignature } from '../../src/lib/youtube/ytCommentScanGate.js';
import { yieldToMainThread } from '../../src/lib/bigRecordYield.js';
import { ytRelatedVideosFromDom, ytWatchHeadFromDom, countYtRelatedLiveVideos } from '../../src/lib/youtube/ytRelatedVideos.js';
import { hypePointsFromDom, hypeRankFromRootAttr } from '../../src/lib/videoWatch/videoOfficialMetrics.js';
import { createYtCommentFeedStore, mergeYtFeedAndDomComments, ytAuthorsFromCommentRows, YT_COMMENT_FEED_MAX, YT_COMMENT_FEED_LOAD_EVENT, YT_COMMENT_FEED_TAB_MSG } from '../../src/lib/youtube/ytCommentFeedStore.js';
import { countYtCommentPageSignals } from '../../src/lib/pageCaptureGauge.js';
import { commentFeedSurfaceState } from '../../src/lib/videoWatch/videoSurfaceRoster.js';
import { ytVideoIdFromChatFrameUrl } from '../../src/lib/youtube/ytChatContinuationVideoId.js';
import { relativeStreamStartedAtMs, startMsFromTimestampBlob, ytTextSaysStreamEnded } from '../../src/lib/youtube/ytStreamStart.js';
import { followerSampleFromDom } from '../../src/lib/platform/followerCountSample.js';
import { ownChannelSubscriberCount, ytOwnChannelBrowseBody, ytOwnChannelResolveBody, resolveBrowseIdFromYtResolveUrl } from '../../src/lib/youtube/ytOwnChannelCount.js';
import { influenceCacheKey } from '../../src/lib/influentialViewer.js';
import { rememberInfluenceCounts, scheduleInfluenceRead } from '../../src/extension/influenceCacheClient.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
import { captureYtFrameInPage } from '../../src/lib/platform/ytFrameCapture.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { createMutationObserverHub } from '../../src/lib/mutationObserverHub.js';
import { createPageWatchScheduler } from '../../src/lib/pageWatchScheduler.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { isExtensionContextAlive } from '../../src/lib/reportSilentError.js';
import { findUsableChatInput, insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
import { createChatItemsSender } from './chatItemsSender.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch && isYtWatchLikeUrl(String(location.href || ''))) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'content-chat-entry.js',
      send: (summary) => {
        try { chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: stallRoot.__nlStallWatch.takeFresh() }); } catch { /* 計器 */ }
      },
    });
  }
} catch { /* 計器 */ }

/** チャットを自動で「すべて」に切り替えるか（サイドパネルの設定・既定オン） */
const AUTO_ALL_CHAT_KEY = 'yt_auto_all_chat_v1';

/** 今のページに書いてある innertube。コメント本文は送らない。 */
let ytInnertube = null;
function ytPageInnertube() {
  if (ytInnertube) return ytInnertube;
  const nodes = document.querySelectorAll('script:not([src])');
  let n = 0;
  for (const node of nodes) {
    if (++n > 80) break;
    const text = node.textContent || '';
    if (!text || !text.includes('INNERTUBE_API_KEY')) continue;
    const apiKey = (text.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1] || '';
    const clientVersion = (text.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '';
    if (apiKey && clientVersion) {
      ytInnertube = { apiKey, clientVersion };
      return ytInnertube;
    }
  }
  return null;
}

/**
 * @param {string} channelId
 * @param {string} [handle]
 */
function noteYtViewerCount(channelId, handle = '') {
  const cid = /^UC[A-Za-z0-9_-]{22}$/.test(String(channelId || '').trim()) ? String(channelId).trim() : '';
  const rawHandle = String(handle || '').trim();
  const normHandle = /^@[^\s/?#]{1,100}$/.test(rawHandle) ? rawHandle : '';
  const handleKey = normHandle ? influenceCacheKey('yt', normHandle) : '';
  const primaryKey = cid ? influenceCacheKey('yt', cid) : handleKey;
  if (!primaryKey) return;
  scheduleInfluenceRead(primaryKey, async () => {
    const page = ytPageInnertube();
    // ページの鍵がまだ無いのは「この人に人数が無い」ではない。24時間の控えには残さない。
    if (!page) return undefined;
    let resolvedId = cid;
    if (!resolvedId && normHandle) {
      const resolveBody = ytOwnChannelResolveBody(normHandle, page.clientVersion);
      if (!resolveBody) return null;
      const rRes = await fetch(`https://www.youtube.com/youtubei/v1/navigation/resolve_url?prettyPrint=false&key=${encodeURIComponent(page.apiKey)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resolveBody),
        signal: platformFetchTimeoutSignal(),
      });
      if (rRes.status === 404) return null;
      if (!rRes.ok) throw new Error('yt_resolve_url');
      resolvedId = resolveBrowseIdFromYtResolveUrl(await rRes.json());
      if (!resolvedId) return null;
    }
    const body = ytOwnChannelBrowseBody(resolvedId, page.clientVersion);
    if (!body) return undefined;
    const res = await fetch(`https://www.youtube.com/youtubei/v1/browse?prettyPrint=false&key=${encodeURIComponent(page.apiKey)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: platformFetchTimeoutSignal(),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('yt_browse');
    const count = ownChannelSubscriberCount(await res.json(), resolvedId);
    /** @type {{ key: string, count: number | null }[]} */
    const extra = [];
    const ucKey = influenceCacheKey('yt', resolvedId);
    if (ucKey && ucKey !== primaryKey) extra.push({ key: ucKey, count });
    if (handleKey && handleKey !== primaryKey) extra.push({ key: handleKey, count });
    if (extra.length) void rememberInfluenceCounts(extra);
    return count;
  });
}

const CHAT_ITEM_SELECTOR = [
  'yt-live-chat-text-message-renderer',
  'yt-live-chat-paid-message-renderer',
  'yt-live-chat-paid-sticker-renderer',
  'yt-live-chat-membership-item-renderer',
  'ytd-sponsorships-live-chat-gift-purchase-announcement-renderer',
  'yt-live-chat-sponsorships-gift-purchase-announcement-renderer',
  'yt-gift-message-view-model',
].join(', ');

const MAX_SEEN_IDS = 5000;

/**
 * 現在のページまたは親フレームから YouTube の videoId を特定する。
 * @returns {string}
 */
/**
 * ★0.1.1912(2026-11-06 りんく実機): チャット欄は、自分の URL の continuation から「どの配信のチャットか」を読む。
 *   親のページの動画IDは、チャット欄が前の配信のまま残っていると違う配信を指す(ABEMA のページの記録に石川典行さんの配信の人が
 *   全部入っていた)。チャット欄自身の印を親の URL より先に信じる。読めなければ今までどおり親の URL。
 * @returns {string}
 */
let frameVidHref = '';
let frameVidCached = '';
function chatFrameOwnVideoId() {
  const href = String(window.location.href || '');
  if (href === frameVidHref) return frameVidCached; // コメント1件ごとに呼ばれるので、URL が同じなら読み直さない
  frameVidHref = href;
  try {
    frameVidCached = ytVideoIdFromChatFrameUrl(href);
  } catch {
    frameVidCached = '';
  }
  return frameVidCached;
}

function publishedVideoId() {
  try {
    const id = String(document.documentElement?.getAttribute('data-nl-yt-video-id') || '');
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
  } catch {
    /* 属性が読めなければ URL に戻る */
  }
  return '';
}

function canonicalVideoId() {
  try {
    return parseYtVideoIdFromUrl(String(document.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''));
  } catch {
    return '';
  }
}

/**
 * /@名前/live のページは URL に動画の番号が無い。いま映している枠の番号、無ければページの正式な URL から読む。
 * @param {Document} doc
 * @param {string} href
 */
function handleLiveVideoId(doc, href) {
  if (!ytHandleLivePendingKey(href)) return '';
  const id = String(doc.querySelector('ytd-watch-flexy[video-id]')?.getAttribute('video-id') || '');
  if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
  return parseYtVideoIdFromUrl(String(doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''));
}

function resolveCurrentVideoId() {
  const frameVid = chatFrameOwnVideoId();
  if (frameVid) return frameVid;
  const own = parseYtVideoIdFromUrl(String(window.location.href || ''));
  if (own) return own;
  const canon = canonicalVideoId();
  if (canon) return canon;
  const published = publishedVideoId();
  if (published) return published;
  try {
    if (window.top && window.top !== window) {
      const href = String(window.top.location.href || '');
      const top = parseYtVideoIdFromUrl(href) || handleLiveVideoId(window.top.document, href);
      if (top) return top;
    }
  } catch {
    // cross-origin 時は参照不可
  }
  return parseYtVideoIdFromUrl(String(document.referrer || ''));
}

/**
 * チャットヘッダーの表示モード（「トップチャット」／「すべてのチャット」等）を取得する。
 * @returns {string}
 */
function readChatFilterLabel() {
  try {
    const labelEl = document.querySelector(
      'yt-sort-filter-sub-menu-renderer #label, yt-live-chat-header-renderer #trigger #label',
    );
    return String(labelEl?.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

/**
 * Service Worker へ安全にメッセージを送る（拡張リロード時の context invalidated を握りつぶす）。
 * @param {any} msg
 * @param {(res: any) => void} [onResponse]
 */
function safeSendMessage(msg, onResponse) {
  try {
    if (!chrome?.runtime?.id) {
      reloadOrphanedPageOnce();
      return;
    }
    chrome.runtime.sendMessage(msg, (/** @type {any} */ res) => {
      void chrome.runtime.lastError;
      if (typeof onResponse === 'function') {
        try {
          onResponse(res);
        } catch {
          /* 返事が読めなくても記録は続く */
        }
      }
    });
  } catch {
    // context invalidated
  }
}

/**
 * 拡張が更新・入れ直しされると、このページの中の古いプログラムは拡張と話せなくなり、記録が黙って止まる。
 * ニコ生版(PR #559)と同じく、そうなったらページを1回だけ読み込み直して新しいプログラムに入れ替える。
 * チャット欄(iframe)の中で気づいたときも、視聴ページごと読み込み直す。10分に1回まで。
 */
function reloadOrphanedPageOnce() {
  try {
    const KEY = 'nl_yt_orphan_reload_at';
    const last = Number(window.sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 10 * 60 * 1000) return;
    window.sessionStorage.setItem(KEY, String(Date.now()));
    const target = window.top && window.top !== window ? window.top : window;
    target.location.reload();
  } catch {
    // 読み込み直せないときは何もしない
  }
}

/**
 * 要素から画像 URL 候補を集める（遅延読み込みで src が空のときは srcset / data 属性も見る）。
 * @param {Element | null} img
 * @returns {string[]}
 */
function collectImgUrlCandidates(img) {
  if (!img) return [];
  const out = [];
  const anyImg = /** @type {any} */ (img);
  out.push(String(anyImg.currentSrc || ''));
  out.push(String(anyImg.src || ''));
  out.push(String(img.getAttribute('src') || ''));
  const srcset = String(img.getAttribute('srcset') || '');
  if (srcset) out.push(srcset.split(',').pop()?.trim().split(/\s+/)[0] || '');
  out.push(String(img.getAttribute('data-src') || ''));
  out.push(String(img.getAttribute('data-thumb') || ''));
  return out;
}

/** 配信者アイコン（チャンネル画像）を探す。YouTube は画面構成が何度も変わるので候補を広く見る。 */
function readBroadcasterIconUrl(videoId = '') {
  const selectors = [
    'ytd-watch-metadata ytd-video-owner-renderer #avatar img',
    'ytd-watch-metadata #owner yt-img-shadow img',
    'ytd-watch-metadata #owner img',
    '#owner #avatar img',
    'ytd-video-owner-renderer #avatar img',
    'ytd-video-owner-renderer img',
    '#upload-info #avatar img',
    'ytd-channel-name ~ * img',
  ];
  // 幅が狭いと YouTube は配信者の画像を読み込まない。ページの初期データにある住所を先に見る
  const candidates = [ytOwnerIconFromRoot(document.documentElement, videoId)];
  for (const sel of selectors) {
    try {
      document.querySelectorAll(sel).forEach((img) => {
        candidates.push(...collectImgUrlCandidates(img));
      });
    } catch {
      // ignore
    }
  }
  // 最後の手段: ページ内 JSON-LD / meta（チャンネル画像は含まれないことが多いが無害）
  try {
    const metaImg = document.querySelector('link[itemprop="thumbnailUrl"][href*="ggpht"], meta[itemprop="image"][content*="ggpht"]');
    if (metaImg) candidates.push(String(metaImg.getAttribute('href') || metaImg.getAttribute('content') || ''));
  } catch {
    // ignore
  }
  return pickYtBroadcasterIconUrl(candidates);
}

/** 同時視聴数（「◯人が視聴中」「◯ watching now」）を探す。 */
/**
 * 画面に【見えている】文字だけをつないで返す。
 * YouTube の同時視聴数は数字が回るアニメ(yt-animated-rolling-number)で、各桁に 0〜9 が縦に全部並び、
 * 1つだけが枠の中に見えている。textContent / innerText だと 0〜9 が全部つながってしまうので、
 * 文字ごとに位置を測り、はみ出しを隠している親の枠の中にある文字だけを残す。
 * @param {Element} root
 * @returns {string}
 */
function visibleTextOf(root) {
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let out = '';
    /** @type {Map<Element, DOMRect | null>} */
    const clipCache = new Map();
    const rootRect = root.getBoundingClientRect();
    /** @param {Element | null} start */
    const clipRectOf = (start) => {
      for (let e = start; e && e !== root.parentElement; e = e.parentElement) {
        if (clipCache.has(e)) return clipCache.get(e) || null;
        const st = window.getComputedStyle(e);
        if (st.overflow !== 'visible' || st.overflowY !== 'visible') {
          const r = e.getBoundingClientRect();
          clipCache.set(e, r);
          return r;
        }
      }
      return null;
    };
    let node;
    while ((node = walker.nextNode())) {
      const text = String(node.nodeValue || '');
      if (!text.trim()) {
        out += text;
        continue;
      }
      const parent = node.parentElement;
      if (parent && window.getComputedStyle(parent).visibility === 'hidden') continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // 切り取る親が見つからないときは読み取り元の箱そのもので切る(縦に並んだ 0〜9 のうち箱の中の1つだけ残す)
      const clip = clipRectOf(parent) || rootRect;
      if (clip && clip.height > 0) {
        const overlap = Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top);
        if (overlap < r.height / 2) continue;
      }
      out += text;
    }
    // 桁ごとに別の要素なので「1 9 , 3 4 9」のように空白が挟まる。数字どうしの間の空白は詰める。
    return out
      .replace(/\s+/g, ' ')
      .replace(/([0-9,.])\s+(?=[0-9,.])/g, '$1')
      .trim();
  } catch {
    return '';
  }
}

// 横の「関連動画」にも他の配信の「◯人が視聴中」が並ぶ。それを読まないよう、そこは見ない。
const OTHER_VIDEOS_SEL =
  '#secondary, #related, #playlist, ytd-playlist-panel-renderer, ytd-playlist-panel-video-renderer, ytd-watch-next-secondary-results-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-miniplayer';
/** @param {Node | null} n */
function isInOtherVideos(n) {
  const el = n && n.nodeType === 1 ? /** @type {Element} */ (n) : n?.parentElement || null;
  try {
    return Boolean(el && el.closest(OTHER_VIDEOS_SEL));
  } catch {
    return false;
  }
}

function isInSkippedText(n) {
  const el = n && n.nodeType === 1 ? /** @type {Element} */ (n) : n?.parentElement || null;
  try {
    return Boolean(el && el.closest('script, style, noscript'));
  } catch {
    return false;
  }
}

function readPublishedViewers() {
  try {
    const root = document.documentElement;
    if (root?.getAttribute('data-nl-yt-is-live') === '0') return null;
    const id = String(root?.getAttribute('data-nl-yt-video-id') || '');
    const pageId = resolveCurrentVideoId();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || (pageId && id !== pageId)) return null;
    const n = Number(root.getAttribute('data-nl-yt-viewers') || '');
    if (!Number.isFinite(n) || n < 0 || n > 50_000_000) return null;
    return Math.floor(n);
  } catch {
    return null;
  }
}

/**
 * 同時視聴者数。ページに描かれている「N 人が視聴中」を先に読む(利用者が見ている数そのもの)。
 * ページの世界が ytInitialData から読んだ数(readPublishedViewers)は、画面に数が描かれる前の最初の数にだけ使う:
 * ytInitialData は開いた時のままなので、こちらを先にすると画面の数が 37→27 と動いても 32 のまま止まっていた(2026-11-11 PC 計測)。
 */
function readConcurrentViewers() {
  try {
    if (document.documentElement?.getAttribute('data-nl-yt-is-live') === '0') return null;
  } catch {
    /* 属性が読めなくても、画面の「人が視聴中」は後で読む */
  }
  const onScreen = readOnScreenViewers();
  if (onScreen !== null) return onScreen;
  return readPublishedViewers();
}

function readOnScreenViewers() {
  const selectors = [
    'ytd-watch-metadata #description #info',
    'ytd-watch-metadata #info-container',
    'ytd-watch-info-text',
    'ytd-watch-metadata #view-count',
    '#view-count',
    'ytd-video-primary-info-renderer #count',
    'ytd-video-view-count-renderer',
    '#info',
  ];
  for (const sel of selectors) {
    /** @type {NodeListOf<Element>} */
    let nodes;
    try {
      nodes = document.querySelectorAll(sel);
    } catch {
      continue;
    }
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (isInOtherVideos(el)) continue;
      // 数字が回るアニメーション(yt-animated-rolling-number)は textContent に 0〜9 が全部並ぶので、
      // 読み上げ用の aria-label を先に見る。textContent は最後(桁の連なりは parser 側で捨てる)。
      const texts = [visibleTextOf(el), String(el.getAttribute('aria-label') || '')];
      el.querySelectorAll('[aria-label]').forEach((x) => texts.push(String(x.getAttribute('aria-label') || '')));
      texts.push(String(/** @type {HTMLElement} */ (el).innerText || ''));
      texts.push(String(el.textContent || ''));
      for (const t of texts) {
        const parsed = extractYtWatchConcurrentViewersFromText(t);
        if (parsed !== null) return parsed;
      }
    }
  }
  // 読み上げ用の名札(aria-label)に「◯人が視聴中」と書いてある要素を、ページ全体から探す
  try {
    const labeled = document.querySelectorAll('[aria-label*="視聴中"], [aria-label*="watching"]');
    for (let i = 0; i < labeled.length; i += 1) {
      if (isInOtherVideos(labeled[i])) continue;
      const parsed = extractYtWatchConcurrentViewersFromText(String(labeled[i].getAttribute('aria-label') || ''));
      if (parsed !== null) return parsed;
    }
  } catch {
    // ignore
  }
  return readViewersFromSameLine();
}

/**
 * 最後の手: 「視聴中 / watching」の文字そのものを探し、それと【同じ行の高さ】にある文字だけをつなげて読む。
 * 数字が回る表示は 0〜9 が縦に積まれていて、切り取りの親が分からなくても、
 * 見えている桁だけが「視聴中」と同じ高さに並ぶ(他の桁は上下にずれている)。
 * @returns {number | null}
 */
function readViewersFromSameLine() {
  try {
    // 見つからない場所に置かれていることがあるので、最後はページ全体を見る
    const roots = [
      ...Array.from(document.querySelectorAll('ytd-watch-metadata, #above-the-fold, ytd-watch-flexy #primary')),
      document.body,
    ].filter(Boolean);
    const range = document.createRange();
    /** @param {Node} n */
    const rectOf = (n) => {
      range.selectNodeContents(n);
      return range.getBoundingClientRect();
    };
    for (let ri = 0; ri < roots.length; ri += 1) {
      const walker = document.createTreeWalker(roots[ri], NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const v = String(node.nodeValue || '');
        if (!/視聴中|watching/i.test(v)) continue;
        if (isInOtherVideos(node) || isInSkippedText(node)) continue;
        const ref = rectOf(node);
        if (ref.height <= 0) continue;
        // 同じ行の文字を集める範囲: 4 つ上の親まで
        let box = node.parentElement;
        for (let k = 0; k < 4 && box && box.parentElement; k += 1) box = box.parentElement;
        if (!box) continue;
        const w2 = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        let t;
        let line = '';
        while ((t = w2.nextNode())) {
          const tv = String(t.nodeValue || '');
          if (isInSkippedText(t)) continue;
          if (!tv.trim()) {
            line += tv;
            continue;
          }
          const r = rectOf(t);
          const overlap = Math.min(r.bottom, ref.bottom) - Math.max(r.top, ref.top);
          if (r.height > 0 && overlap >= Math.min(r.height, ref.height) / 2) line += tv;
        }
        const text = line
          .replace(/\s+/g, ' ')
          .replace(/([0-9,.])\s+(?=[0-9,.])/g, '$1');
        const parsed = extractYtWatchConcurrentViewersFromText(text);
        if (parsed !== null) return parsed;
      }
    }
  } catch {
    // 読めなければ null(人数は「—」のまま)
  }
  return null;
}

/**
 * 配信が本当に始まった時刻(ms)。ページの埋め込み情報 <meta itemprop="startDate"> を読む。
 * YouTube は画面遷移してもページを読み直さないので、同じページの videoId と一致するときだけ使う。
 * @param {string} videoId
 * @returns {number | null}
 */
function readStreamStartedAt(videoId) {
  try {
    const metas = document.querySelectorAll('meta[itemprop="startDate"]');
    for (let i = 0; i < metas.length; i += 1) {
      const scope = metas[i].closest('[itemscope]') || document;
      const idMeta = scope.querySelector('meta[itemprop="identifier"], meta[itemprop="videoId"]');
      const id = String(idMeta?.getAttribute('content') || '');
      // ページ内で別の動画へ移ると、この欄が前の動画のまま残ることがある(2026-11-04 実機: 前のアーカイブの
      // 開始日が次の配信に移り「経過 376時間」)。どの動画の欄か確かめられないときは読まない。
      if (id) {
        if (id !== videoId) continue;
      } else {
        const urlEl = scope.querySelector('link[itemprop="url"], meta[itemprop="url"], link[itemprop="embedUrl"]');
        const url = String(urlEl?.getAttribute('href') || urlEl?.getAttribute('content') || '');
        if (!videoId || !url.includes(videoId)) continue;
      }
      const ms = Date.parse(String(metas[i].getAttribute('content') || ''));
      if (Number.isFinite(ms) && ms > 0 && ms <= Date.now()) return ms;
    }
  } catch {
    // ignore
  }
  return null;
}

// ページ内で別の配信へ移ったあとは、上の欄が新しい配信に変わらない。同じ YouTube の視聴ページを1回だけ
//   取り寄せて、中の "startTimestamp"(配信の開始時刻・秒まで)を読む(0.1.39・目安の「3 時間前」だと
//   見るたびに最大1時間ずれ、投げ一覧の時刻が16分動いた 2026-11-04 実機)。
/** @type {Map<string, number | null>} */
const fetchedStartedAt = new Map();
/** @param {string} videoId */
function fetchExactStartedAt(videoId) {
  if (!videoId || fetchedStartedAt.has(videoId)) return;
  fetchedStartedAt.set(videoId, null);
  void fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { credentials: 'include' })
    .then((r) => (r.ok ? r.text() : ''))
    .then((html) => {
      const m = String(html || '').match(/"startTimestamp":"([^"]+)"/);
      const ms = m ? Date.parse(m[1]) : NaN;
      if (Number.isFinite(ms) && ms > 0 && ms <= Date.now()) fetchedStartedAt.set(videoId, ms);
    })
    .catch(() => {});
}

/**
 * ページ内で別の配信へ移ったあとは上の欄が新しい配信に変わらないので、説明欄の
 * 「3 時間前にライブ配信開始」を目安に使う(分・時間・日の単位まで。無いと「経過 1分」と出ていた)。
 * @returns {number | null}
 */
function readRelativeStartedAt() {
  try {
    const box = document.querySelector('ytd-watch-metadata #info-container, ytd-watch-info-text, ytd-watch-metadata #description');
    return relativeStreamStartedAtMs(String(box?.textContent || ''), Date.now());
  } catch {
    return null;
  }
}

/** ページに埋まった、その動画の startTimestamp。見つかるまで毎回探す(動画ごと)。 @type {{ vid: string, ms: number } | null} */
let scriptStartedAt = null;
/** @param {string} videoId */
function readStartFromScripts(videoId) {
  if (scriptStartedAt?.vid === videoId) return scriptStartedAt.ms;
  try {
    const nodes = document.querySelectorAll('script');
    for (let i = 0; i < nodes.length; i += 1) {
      const text = String(nodes[i].textContent || '');
      if (!text.includes('startTimestamp')) continue;
      const ms = startMsFromTimestampBlob(text, Date.now(), videoId);
      if (ms) {
        scriptStartedAt = { vid: videoId, ms };
        return ms;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * 同時接続が読めなかったとき、「視聴中」の近くに何が書いてあったかを控える(次に直すための手がかり)。
 * chrome.storage.local の yt_viewer_probe に最後の1回分だけ置く。
 */
let lastProbeAt = 0;
function saveViewerProbe() {
  const now = Date.now();
  if (now - lastProbeAt < 30000) return;
  lastProbeAt = now;
  try {
    /** @type {string[]} */
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode()) && found.length < 8) {
      const v = String(node.nodeValue || '');
      if (!/視聴中|watching/i.test(v)) continue;
      if (isInOtherVideos(node) || isInSkippedText(node)) continue;
      let box = node.parentElement;
      const path = [];
      for (let k = 0; k < 5 && box; k += 1) {
        path.push(`${box.tagName.toLowerCase()}${box.id ? `#${box.id}` : ''}`);
        if (k < 4 && box.parentElement) box = box.parentElement;
      }
      found.push(
        JSON.stringify({
          text: v.slice(0, 80),
          path: path.join('<'),
          visible: box ? visibleTextOf(box).slice(0, 200) : '',
          inner: box ? String(/** @type {HTMLElement} */ (box).innerText || '').slice(0, 200) : '',
        }),
      );
    }
    const labels = Array.from(document.querySelectorAll('[aria-label*="視聴"], [aria-label*="watching"]'))
      .slice(0, 8)
      .map((x) => String(x.getAttribute('aria-label') || '').slice(0, 80));
    void chrome.storage.local.set({ yt_viewer_probe: { at: now, url: String(window.location.href), found, labels } });
  } catch {
    // ignore
  }
}

/**
 * 視聴ページ（/watch・/live/ID）で配信タイトル・配信者名・アイコン・同時視聴数を拾って SW へ通知する。
 * YouTube はページ遷移しない（SPA）ので、どのページで読み込まれても動き、URL が視聴ページの時だけ送る。
 */
// 配信が終わると、説明欄が「4 時間前にライブ配信開始」→「4 時間前にライブ配信」に変わる。
//   そのとき視聴ページを1回取り寄せて "endTimestamp"(終わった時刻)を読む(経過が終わったあとも増え続けていた)。
/** @type {Map<string, number | null>} */
const fetchedEndedAt = new Map();
function pageSaysEnded() {
  try {
    // 再生数と日付の行を先に読む。説明欄の全体には、配信者が書いた「2026/12/28 にライブ配信しました」のような文も入る
    const text = ['ytd-watch-info-text', 'ytd-watch-metadata #info-container', 'ytd-watch-metadata #description']
      .map((sel) => String(document.querySelector(sel)?.textContent || '').trim())
      .find(Boolean);
    return ytTextSaysStreamEnded(text);
  } catch {
    return false;
  }
}
/** @param {string} videoId */
function endedAtFields(videoId) {
  if (!videoId || !pageSaysEnded()) return {};
  const got = fetchedEndedAt.get(videoId);
  if (got) return { endedAt: got };
  if (fetchedEndedAt.has(videoId)) return {};
  fetchedEndedAt.set(videoId, null);
  void fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { credentials: 'include' })
    .then((r) => (r.ok ? r.text() : ''))
    .then((html) => {
      const m = String(html || '').match(/"endTimestamp":"([^"]+)"/);
      const ms = m ? Date.parse(m[1]) : NaN;
      if (Number.isFinite(ms) && ms > 0 && ms <= Date.now()) fetchedEndedAt.set(videoId, ms);
      else fetchedEndedAt.delete(videoId); // まだ終わり時刻が載っていない→あとでもう一度
    })
    .catch(() => fetchedEndedAt.delete(videoId));
  return {};
}

/**
 * 開始時刻: ページの欄(正確)→取り寄せた視聴ページ(正確)→「N 時間前にライブ配信開始」(目安・approx)。
 * @param {string} videoId
 */
function startedAtFields(videoId, isLive = false) {
  const exact = readStreamStartedAt(videoId) || readStartFromScripts(videoId);
  if (exact) return { startedAt: exact };
  const fetched = fetchedStartedAt.get(videoId);
  if (fetched) return { startedAt: fetched };
  const approx = readRelativeStartedAt();
  if (!approx) {
    // 長く続いている配信は「2026/11/10 にライブ配信開始」のように日付で書かれ、上の目安が取れない
    //   (開始時刻が無いまま「経過 0分」になっていた・2026-11-11 実機)。配信中と分かっていれば正確な時刻を取り寄せる。
    if (isLive) fetchExactStartedAt(videoId);
    return {};
  }
  fetchExactStartedAt(videoId);
  return { startedAt: approx, startedAtApprox: true };
}

function setupWatchPageMetaObserver() {
  /** @type {ReturnType<typeof createYtCommentScanGate<{ videoAuthors: any[], videoComments: any[], pageSignals?: any }>>} */
  const ytCommentScanGate = createYtCommentScanGate();
  // v0.1.2303: ページの世界(ytCommentFeedPage.js)が読んだコメントの続きをためる(council/yt-all-comments-PLAN.md)。
  //   いまの動画の知らせだけ受け取る。ためた分は既存の見回り(sendMeta)で DOM の読み取りと合わせて送る。
  const commentFeed = createYtCommentFeedStore();
  // v0.1.2308: コメントが増えたら 5 秒の見回りを待たずに 1 回だけ送る(気持ちの色・顔を早く出す)。
  //   同じ版では送らない(版ガード)。5 秒の見回りはそのまま。
  let feedVersionSent = 0;
  window.addEventListener('message', (ev) => {
    try {
      if (ev.source !== window) return;
      const d = /** @type {any} */ (ev.data);
      if (!d || typeof d !== 'object' || typeof d.videoId !== 'string') return;
      if (d.videoId !== resolveCurrentVideoId()) return;
      if (commentFeed.accept(d)) {
        const v = commentFeed.version();
        if (v > feedVersionSent) {
          feedVersionSent = v;
          sendMeta();
        }
      }
    } catch {
      /* 形の違う知らせは捨てる */
    }
  });
  // v0.1.2304: 別窓の会場(ytVenueStandaloneCommentFeed.js)からの合図を、ページの世界へ同じ形で渡す(いまの動画の分だけ)
  try {
    chrome.runtime?.onMessage?.addListener?.((/** @type {any} */ msg) => {
      if (!msg || msg.type !== YT_COMMENT_FEED_TAB_MSG) return;
      const m = String(msg.detail || '').match(/^(more|all|stop):([A-Za-z0-9_-]{11})$/);
      if (!m || m[2] !== resolveCurrentVideoId()) return;
      try {
        document.dispatchEvent(new CustomEvent(YT_COMMENT_FEED_LOAD_EVENT, { detail: `${m[1]}:${m[2]}` }));
      } catch {
        /* 合図が渡せなくてもページは止めない */
      }
    });
  } catch {
    /* 拡張の口が無いときは何もしない */
  }
  /** 前回まるごと送った読み取り(同じなら中身を省き、裏方の控えを使ってもらう・1万件を5秒ごとに送らない) */
  /** @type {any} */
  let lastSentScan = null;
  let lastSentFeedVersion = -1;
  let sameSends = 0;
  /** @type {any} */
  let activeHold = null;
  /**
   * 画面のコメントを 80 件ずつ読む。続きが残るときだけ既存の yieldToMainThread で手を返す。
   * 画面の並びが変わったら、この読みは捨てて次の sendMeta が最初から読む。
   * @param {any} hold
   * @param {string} videoId
   * @param {number} nowMs
   */
  const fillDomHold = async (hold, videoId, nowMs) => {
    try {
    while (hold === activeHold && !hold.cDone) {
      const progress = { next: hold.cNext, done: false };
      const room = YT_COMMENT_FEED_MAX - hold.comments.length;
      if (room <= 0) { hold.cDone = true; break; }
      const before = hold.cNext;
      const part = ytVideoCommentsFromDom(document, { videoId, nowMs, limit: room, start: hold.cNext, budget: YT_DOM_SCAN_CHUNK, progress });
      if (part.length) hold.comments.push(...part);
      hold.cNext = Number.isFinite(Number(progress.next)) ? Number(progress.next) : hold.cNext;
      hold.cDone = progress.done === true;
      if (hold.cDone) break;
      if (hold.cNext === before && part.length === 0) { hold.cDone = true; break; }
      await yieldToMainThread();
      if (hold !== activeHold || resolveCurrentVideoId() !== videoId) {
        hold.abandoned = true;
        return;
      }
    }
    while (hold === activeHold && !hold.aDone) {
      const progress = { next: hold.aNext, done: false };
      const before = hold.aNext;
      hold.authors = ytVideoCommentAuthorsFromDom(document, { videoId, nowMs, limit: YT_COMMENT_FEED_MAX, start: hold.aNext, budget: YT_DOM_SCAN_CHUNK, progress, into: hold.authorMap });
      hold.aNext = Number.isFinite(Number(progress.next)) ? Number(progress.next) : hold.aNext;
      hold.aDone = progress.done === true;
      if (hold.aDone) break;
      if (hold.aNext === before) { hold.aDone = true; break; }
      await yieldToMainThread();
      if (hold !== activeHold || resolveCurrentVideoId() !== videoId) {
        hold.abandoned = true;
        return;
      }
    }
    if (hold !== activeHold) { hold.abandoned = true; return; }
    hold.pageSignals = countYtCommentPageSignals(document);
    // 印が同じでも本文が空のときは、既存の見送り(ytCommentScanGate)が 5 秒後に読み直す
    hold.videoAuthors = hold.authors.length ? hold.authors : (hold.pageAuthors || []);
    hold.videoComments = hold.comments;
    hold.ready = true;
    } catch {
      hold.videoAuthors = hold.authors || [];
      hold.videoComments = hold.comments || [];
      hold.ready = true;
    }
  };
  let metaQueued = false;
  let metaRunning = false;
  const sendMeta = () => {
    metaQueued = true;
    if (metaRunning) return;
    metaRunning = true;
    void (async () => {
      try {
        while (metaQueued) {
          metaQueued = false;
          await sendMetaOnce();
        }
      } finally {
        metaRunning = false;
        if (metaQueued) sendMeta();
      }
    })();
  };
  const sendMetaOnce = async () => {
    if (!isYtWatchLikeUrl(String(window.location.href || ''))) return;
    const videoId = resolveCurrentVideoId();
    if (!videoId) return;

    const titleEl = document.querySelector(
      'ytd-watch-metadata h1 yt-formatted-string, h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string',
    );
    const rawTitle =
      String(titleEl?.textContent || '').replace(/\s+/g, ' ').trim() ||
      String(document.title || '').replace(/\s*-\s*YouTube$/i, '').replace(/^\(\d+\)\s*/, '').trim();

    const ownerNameEl = document.querySelector(
      'ytd-watch-metadata #owner #attributed-channel-name, #owner #attributed-channel-name, ytd-watch-metadata #owner #channel-name a, #owner #channel-name a, ytd-video-owner-renderer #channel-name a, #upload-info #channel-name a',
    );
    const broadcasterName = String(ownerNameEl?.textContent || '').replace(/\s+/g, ' ').trim();

    let broadcasterChannelId = '';
    let broadcasterHandle = '';
    try {
      const links = document.querySelectorAll(
        'ytd-watch-metadata #owner a[href], #owner a[href], ytd-video-owner-renderer a[href]',
      );
      for (let i = 0; i < links.length && !broadcasterChannelId; i += 1) {
        const m = String(links[i].getAttribute('href') || '').match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
        if (m) broadcasterChannelId = m[1];
        const h = String(links[i].getAttribute('href') || '').match(/^\/(@[^/?#]+)/);
        if (h && !broadcasterHandle) broadcasterHandle = decodeURIComponent(h[1]);
      }
      if (!broadcasterChannelId) {
        const metaCh = document.querySelector('meta[itemprop="channelId"], meta[itemprop="identifier"][content^="UC"]');
        const c = String(metaCh?.getAttribute('content') || '');
        if (/^UC[A-Za-z0-9_-]{22}$/.test(c)) broadcasterChannelId = c;
      }
    } catch {
      // ignore
    }

    const viewers = readConcurrentViewers();
    const ended = endedAtFields(videoId);
    const sub = followerSampleFromDom(document, 'youtube');
    const root = document.documentElement;
    // v0.1.2263: ページの世界が書いた「配信かどうか」の印は、いまの動画の印のときだけ使う(前の動画の印で取り違えない)
    const kindVid = String(root?.getAttribute('data-nl-yt-kind-video-id') || '');
    const kindIsStale = !!kindVid && kindVid !== videoId;
    const attrBool = (/** @type {string} */ name) => {
      if (kindIsStale && (name === 'data-nl-yt-is-live' || name === 'data-nl-yt-is-live-content')) return null;
      const v = root?.getAttribute(name);
      if (v === '1') return true;
      if (v === '0') return false;
      return null;
    };
    const { viewCount, hasLiveChat, hasLiveChatReplay } = readYtWatchIndicators(document, videoId);
    let viewersForKind = viewers;
    // v0.1.2329(りんく PC 実測・mix の曲送りの直後に別の窓/タブへ移って戻す): ページの世界の印か画面の枠がまだ前の曲のときは、
    //   画面に残った数(前の曲の「256,441,179 回視聴」)を同時視聴者数にしない。live と取り違えて動画のカードを消していた
    //   印も枠の id も無いときまで落とすと、画面に「人が視聴中」が無く ytInitialData にだけ数がある配信で、横の欄に数が出ない
    const viewTag = String(root?.getAttribute('data-nl-yt-view-count-video-id') || '');
    const domIds = ytWatchDomVideoIds(document);
    const domIsOther = (!!viewTag && viewTag !== videoId) || (domIds.length > 0 && !domIds.includes(videoId));
    if (kindIsStale || domIsOther) viewersForKind = null;
    // v0.1.2241: 丸めた再生回数(474万)と概要欄の再生回数(4,740,759)も同じ数とみなす(ytVideoWatchMeta.js)
    if (viewCount != null && concurrentViewersIsViewCountLeak(viewersForKind, viewCount)) viewersForKind = null;
    const contentKind = classifyYtWatchContentKind({
      url: String(location.href || ''),
      concurrentViewers: viewersForKind,
      viewCount,
      isLive: attrBool('data-nl-yt-is-live'),
      isLiveContent: attrBool('data-nl-yt-is-live-content'),
      hasLiveChat,
      hasLiveChatReplay,
    });
    const playbackCount = ytPlaybackCountForKind(contentKind, viewCount);
    // v0.1.2247: 画面に出ていない投稿者の顔は img が空。ページの世界に1回合図して、本物の URL を属性に写してから読む
    // v0.1.2249: 同じ動画で裏タブ、またはコメントの並びが前回と同じなら、前回の読み取りを使う(ytCommentScanGate.js)
    // v0.1.2265: 画面の枠がまだ前の動画なら、前の動画のコメント・人を新しい動画に付けない(次の読み取りで拾う)
    const domIsThisVideo = ytWatchDomIsFor(document, videoId);
    // いま配信中でなく、通常動画またはチャットリプレイ付きアーカイブなら、コメント欄をカードの正本にする(既存の sendMeta に相乗り)
    const collectVideoComments = ytShouldCollectWatchPageComments(contentKind, attrBool('data-nl-yt-is-live')) && domIsThisVideo;
    if (collectVideoComments) commentFeed.forVideo(videoId);
    // v0.1.2364: 画面の読みはコメント欄の印が同じなら使い回す。ためた続き(feed.version)だけでは読み直さない。
    //   画面に既にある分は 80 件ずつ読み、続きがあるときだけ手を返す(新しい見張りは足さない)。
    const scan = collectVideoComments
      ? ytCommentScanGate.read(document, videoId, () => {
        askPageToTagYtCommentPhotos(document);
        // v0.1.2269: 1回の読み取りの「いま」を1つにして、ページのデータ・画面の投稿者・画面のコメントで同じ「◯週間前」が同じ時刻になるようにする
        const nowMs = Date.now();
        // v0.1.2252: ページのデータ(UC… ID・顔)を正に、DOM で補う(ytCommentPhotoTag.js が同じ合図で写す)
        const hold = {
          sig: ytCommentScanSignature(document),
          comments: /** @type {any[]} */ ([]),
          authors: /** @type {any[]} */ ([]),
          authorMap: new Map(),
          cNext: 0,
          aNext: 0,
          cDone: false,
          aDone: false,
          pageAuthors: ytVideoCommentAuthorsFromInnertube(readYtCommentEntities(document, videoId) || [], { nowMs }),
          pageSignals: undefined,
          ready: false,
          abandoned: false,
          nowMs,
        };
        activeHold = hold;
        void fillDomHold(hold, videoId, nowMs);
        return hold;
      })
      : null;
    if (scan && !scan.ready && !scan.abandoned) {
      while (scan === activeHold && !scan.ready && !scan.abandoned) {
        await yieldToMainThread();
      }
    }
    if (scan?.abandoned) {
      metaQueued = true;
      return;
    }
    const feedRows = collectVideoComments && commentFeed.videoId() === videoId ? commentFeed.list() : [];
    const domComments = scan ? scan.comments : [];
    const videoComments = feedRows.length ? mergeYtFeedAndDomComments(feedRows, domComments) : domComments;
    const fromPage = scan ? scan.pageAuthors : [];
    const pageAuthors = feedRows.length ? [...ytAuthorsFromCommentRows(videoComments), ...fromPage] : fromPage;
    const videoAuthors = scan
      ? mergeYtVideoCommentAuthors(pageAuthors, scan.authors, YT_COMMENT_FEED_MAX)
      : [];
    // 2026-12-17: 動画ページのコメントした人のチャンネル登録者数も、ライブのチャットと同じ読み方で控える
    //   （POP・会場・レポートの「登録者数」と「影響力のある人」の正本 nls_influence_v1）。
    if (collectVideoComments) {
      for (const a of videoAuthors) {
        const rawId = String(a?.id || '').trim();
        const cid = String(a?.channelId || (rawId.startsWith('UC') ? rawId : '')).trim();
        const handle = String(a?.handle || (rawId.startsWith('@') ? rawId : '')).trim();
        noteYtViewerCount(cid, handle);
      }
    }
    const pageSignals = scan ? scan.pageSignals : undefined;
    // v0.1.2308: 画面の見出しがまだ無ければ、ページの初期データの件数(ページの世界が写した印・この動画のときだけ)
    const ccInit = root?.getAttribute('data-nl-yt-comment-count-init-video-id') === videoId ? Number(root?.getAttribute('data-nl-yt-comment-count-init')) : NaN;
    const commentCount = collectVideoComments ? ytCommentCountFromDom(document) ?? (Number.isFinite(ccInit) && ccInit >= 0 ? ccInit : null) : null;
    const isLiveFlag = attrBool('data-nl-yt-is-live');
    const isLiveContentFlag = attrBool('data-nl-yt-is-live-content');
    // v0.1.2303: 前回と同じ読み取りなら中身を省く(1 分に 1 回はまるごと送る・裏方が控えを失っていたら次で送り直す)
    const feedVersion = collectVideoComments ? commentFeed.version() : 0;
    // 画面の読みが同じでも、ためた続きが増えていればコメントの中身は送り直す
    const listsSame = !!scan && scan === lastSentScan && feedVersion === lastSentFeedVersion && sameSends < 12;
    if (scan) {
      if (listsSame) sameSends += 1;
      else {
        lastSentScan = scan;
        lastSentFeedVersion = feedVersion;
        sameSends = 0;
      }
    }
    const domBodies = Array.isArray(videoComments)
      ? videoComments.reduce((n, c) => n + (String(c?.text || '').trim() ? 1 : 0), 0)
      : 0;
    const rawFeed = collectVideoComments && commentFeed.videoId() === videoId
      ? {
        loaded: commentFeed.size(),
        total: commentFeed.total(),
        ...commentFeed.state(),
        full: commentFeed.full(),
      }
      : null;
    const feedState = commentFeedSurfaceState(rawFeed, domBodies);
    // v0.1.2367: 右の関連動画の「N人が視聴中」はライブ・動画の両方で数える(既存の送付周期のみ・新しいタイマーなし)
    const relatedVideos = ytRelatedVideosFromDom(document);
    const relatedLiveCount = relatedVideos.length ? countYtRelatedLiveVideos(relatedVideos) : null;
    const hypeAttrRaw = !kindIsStale ? String(root?.getAttribute('data-nl-yt-hype-points') || '') : '';
    const hypeCount = /^\d+$/.test(hypeAttrRaw) ? Number(hypeAttrRaw) : (collectVideoComments && !kindIsStale ? hypePointsFromDom(document) : null);
    const hypeRank = !kindIsStale ? hypeRankFromRootAttr(root, videoId) : null;
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId,
        title: rawTitle,
        broadcasterName,
        broadcasterChannelId,
        broadcasterHandle,
        broadcasterIconUrl: readBroadcasterIconUrl(videoId),
        concurrentViewers: contentKind === 'video' ? undefined : viewersForKind,
        ...(contentKind !== 'video' && viewers === null ? { viewersRead: false } : {}),
        sourceUrl: String(location.href || ''),
        ...startedAtFields(videoId, contentKind !== 'video' && viewers !== null),
        ...ended,
        ...(sub ? { followerSample: { ...sub, at: Date.now(), ...(ended.endedAt ? { force: true } : {}) } } : {}),
        contentKind,
        isLive: isLiveFlag,
        isLiveContent: isLiveContentFlag,
        // v0.1.2265: アーカイブ(live_replay)も再生数を渡す(会場の帯が「再生 読み込み中」のまま止まった)
        ...(playbackCount != null ? { slotViewCount: playbackCount } : {}),
        ...(collectVideoComments && commentCount != null ? { slotCommentCount: commentCount } : {}),
        ...(collectVideoComments
          ? (listsSame ? { videoListsSame: true, pageSignals } : { videoAuthors, videoComments, pageSignals })
          : {}),
        ...(feedState ? { videoCommentFeed: feedState } : {}),
        // v0.1.2308: 右の関連動画(ページに出ている分を読むだけ・通信なし)
        ...(collectVideoComments ? { related: relatedVideos, ...ytWatchHeadFromDom(document) } : {}),
        ...(relatedLiveCount != null ? { relatedLiveCount } : {}),
        // v0.1.2263: 動画の投稿日・長さ(ページの世界が player から写した値。いまの動画の印のときだけ)
        ...(collectVideoComments && !kindIsStale && root?.getAttribute('data-nl-yt-publish-date')
          ? { slotPublishDate: String(root.getAttribute('data-nl-yt-publish-date')) } : {}),
        ...(collectVideoComments && !kindIsStale && /^\d+$/.test(String(root?.getAttribute('data-nl-yt-length-sec') || ''))
          ? { slotLengthSec: Number(root?.getAttribute('data-nl-yt-length-sec')) } : {}),
        ...(!kindIsStale && /^\d+$/.test(String(root?.getAttribute('data-nl-yt-like-count') || ''))
          ? { slotLikeCount: Number(root?.getAttribute('data-nl-yt-like-count')) } : {}),
        // v0.1.2287 / v0.1.2367: payload の中に置く(data-nl-yt-hype-points または DOM の hypePointsFromDom)
        ...(hypeCount != null ? { slotHypeCount: hypeCount } : {}),
        // v0.1.2375: 公式のハイプ ランク(順位があるときだけ)
        ...(hypeRank != null ? { slotHypeRank: hypeRank } : {}),
      },
    }, (/** @type {any} */ res) => {
      // 裏方が控えを持っていなかった(入れ替わった直後など): 次の回にまるごと送る
      if (res && res.needLists === true) lastSentScan = null;
    });
    if (viewers === null) saveViewerProbe();
  };

  sendMeta();
  window.addEventListener('pagehide', () => {
    const videoId = resolveCurrentVideoId();
    const sub = followerSampleFromDom(document, 'youtube');
    if (!videoId || !sub) return;
    safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId, followerSample: { ...sub, at: Date.now(), force: true } } });
  });
  setTimeout(sendMeta, 1500);
  setTimeout(sendMeta, 4000);
  setInterval(sendMeta, 5000);
  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(sendMeta, 800);
    setTimeout(sendMeta, 2500);
  });
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage && !window.__NLS_SCROLL_TO_VIDEO_COMMENT__) {
      window.__NLS_SCROLL_TO_VIDEO_COMMENT__ = true;
      chrome.runtime.onMessage.addListener((msg) => {
        if (!msg || msg.type !== 'NLS_SCROLL_TO_VIDEO_COMMENT') return;
        const id = String(msg.commentId || msg.id || '').trim();
        if (!id) return;
        let el = null;
        try {
          const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
          el = document.querySelector(`[comment-id="${esc}"], [data-comment-id="${esc}"], a[href*="lc=${esc}"]`);
        } catch {
          el = document.querySelector(`[comment-id="${id}"], [data-comment-id="${id}"]`);
        }
        if (el && typeof el.scrollIntoView === 'function') {
          try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { el.scrollIntoView(true); }
        }
      });
    }
  } catch {
    /* ジャンプは取れなくても記録は止めない */
  }
}

/**
 * チャット欄を「上位のチャット（トップチャット）」から「すべてのチャット」へ切り替える。
 * YouTube の上位チャットは一部のコメントを隠すので、記録・読み上げの取りこぼしになる。
 * メニューの並びは [上位, すべて] の順。2番目が選ばれていなければ押す。設定でオフにできる。
 */
function setupAutoAllChat() {
  let attempts = 0;
  let done = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const tryOnce = async () => {
    if (done || attempts >= 6) return;
    attempts += 1;
    let enabled = true;
    try {
      const got = await chrome.storage.local.get(AUTO_ALL_CHAT_KEY);
      enabled = got?.[AUTO_ALL_CHAT_KEY] !== false;
    } catch {
      // ignore
    }
    if (!enabled) {
      done = true;
      return;
    }
    const trigger = /** @type {HTMLElement | null} */ (
      document.querySelector(
        'yt-live-chat-header-renderer yt-sort-filter-sub-menu-renderer #trigger, yt-live-chat-header-renderer #trigger',
      )
    );
    if (!trigger) return;
    trigger.click();
    await sleep(350);
    const items = Array.from(
      document.querySelectorAll(
        'tp-yt-iron-dropdown tp-yt-paper-listbox a, tp-yt-iron-dropdown tp-yt-paper-listbox tp-yt-paper-item, yt-sort-filter-sub-menu-renderer tp-yt-paper-listbox a',
      ),
    ).filter((el) => /** @type {HTMLElement} */ (el).offsetParent !== null || el.closest('tp-yt-iron-dropdown'));
    // 同じ項目が a と paper-item の二重で拾われるのを除く
    const uniq = items.filter((el) => !items.some((o) => o !== el && o.contains(el)));
    if (uniq.length < 2) {
      trigger.click();
      return;
    }
    const allItem = /** @type {HTMLElement} */ (uniq[1]);
    const selected =
      allItem.classList.contains('iron-selected') ||
      allItem.getAttribute('aria-selected') === 'true' ||
      !!allItem.querySelector('.iron-selected, [aria-selected="true"]');
    if (selected) {
      trigger.click();
      done = true;
      return;
    }
    allItem.click();
    done = true;
  };

  setTimeout(tryOnce, 1500);
  setTimeout(tryOnce, 4000);
  setTimeout(tryOnce, 8000);
  setTimeout(tryOnce, 15000);
}

/**
 * チャット iframe（/live_chat, /live_chat_replay）でコメント要素を監視・収集する。
 */
function setupLiveChatObserver() {
  /** @type {Set<string>} */
  const seenIds = new Set();
  /** @type {Set<string>} */
  const seenWithIconIds = new Set();
  /** @type {Set<string>} 消されたのを見て印の依頼を送った id(ytChatDeleted.js) */
  const deletedSentIds = new Set();
  /** @type {any[]} */
  let pendingBatch = [];
  /** 送った束は、裏方が書けたと返すまで持って送り直す(chatItemsResend.js) */
  const chatSender = createChatItemsSender({ onGone: reloadOrphanedPageOnce });
  /** @type {any} */
  let flushTimer = null;
  let lastFilterLabel = '';
  // ★チャット欄の URL(/live_chat?continuation=…)には動画IDが無く、親のページの URL から決めている。
  //   YouTube は別の配信へ移ってもページを読み直さず、チャット欄はしばらく前の配信の中身のまま残るので、
  //   そのまま送ると前の配信のコメント(スパチャ)が新しい配信の記録に混ざる(0.1.12 までの実際の事故)。
  //   → 動画IDが変わった瞬間に、それまでの送り待ちは前の動画IDで送り切り、その時点で画面にある要素は
  //     前の配信のものとして二度と送らない。切り替え直後に増えた要素は少し待って、まだ画面にあれば送る。
  let boundVideoId = resolveCurrentVideoId();
  /** @type {WeakSet<Element>} */
  const staleEls = new WeakSet();
  let switchGraceUntil = 0;
  const SWITCH_GRACE_MS = 4000;
  // 0.1.1905: 自分の送ったコメントは仮の行→本物の行に id が変わるので、同じコメントを2回記録・2回読み上げていた
  //   (2026-11-06 りんく実機「2回うったことになっている」)。差し替えは1件として扱う(ytChatEchoDedupe.js)。
  const echoDedupe = createYtEchoDedupe();
  let echoDropTotal = 0;
  /** @type {WeakSet<Element>} 一度「少し待って見直す」にした行 */
  const echoWaited = new WeakSet();
  /** @type {any[]} */
  let echoDropRecent = [];
  const echoAlias = createYtEchoAlias();

  const rememberId = (id) => {
    seenIds.add(id);
    if (seenIds.size > MAX_SEEN_IDS) {
      const first = seenIds.values().next().value;
      if (first) seenIds.delete(first);
    }
  };

  const rememberIconId = (id) => {
    seenWithIconIds.add(id);
    if (seenWithIconIds.size > MAX_SEEN_IDS) {
      const first = seenWithIconIds.values().next().value;
      if (first) seenWithIconIds.delete(first);
    }
  };

  const flushBatch = () => {
    flushTimer = null;
    if (!boundVideoId) { // /@名前/live では、どの配信か後から分かる。分かるまで持っておく
      pendingBatch = pendingBatch.slice(-MAX_SEEN_IDS);
      return;
    }
    const filterLabel = readChatFilterLabel();
    if (pendingBatch.length === 0 && filterLabel === lastFilterLabel) return;
    lastFilterLabel = filterLabel;

    const items = pendingBatch;
    pendingBatch = [];
    if (retired) return;
    chatSender.send({ videoId: boundVideoId, chatFilterLabel: filterLabel, items });
  };

  const queueFlush = () => {
    if (flushTimer !== null) return;
    flushTimer = setTimeout(flushBatch, 150);
  };

  // ★0.1.36: 4秒待つだけでは、前の配信のチャット欄(この文書)が4秒を過ぎても前の配信のコメントを流し続け、
  //   それが新しい配信の記録に入っていた(初音ミクの配信の人が DaiGo さんの配信の記録に二十数件)。
  //   → 親ページの動画IDが変わったら、このチャット欄の文書はもう送らない(引退)。新しい配信のチャットは
  //     YouTube が新しいチャット欄の文書として読み込み、そちらの記録係が最初から送る。
  //     例外: このチャット欄の文書自身の URL が変わった(同じ文書のまま新しい配信のチャットへ移った)ときだけ、
  //     その時点の要素を前の配信のものとして外し、少し待ってから新しい動画IDで送り直す。
  let retired = false;
  let retiredHref = '';

  // 計器: チャット欄の配信と親のページの配信が食い違った回数(yt_diag_chat_frame_vid)。見た目は変えない。
  let mismatchCount = 0;
  let lastMismatchKey = '';
  const noteFrameTopMismatch = () => {
    try {
      const frameVid = chatFrameOwnVideoId();
      let topVid = '';
      try {
        topVid = window.top && window.top !== window ? parseYtVideoIdFromUrl(String(window.top.location.href || '')) : '';
      } catch {
        topVid = '';
      }
      if (!frameVid || !topVid || frameVid === topVid) return;
      const key = `${frameVid}>${topVid}`;
      if (key === lastMismatchKey) return;
      lastMismatchKey = key;
      mismatchCount += 1;
      if (!chrome?.runtime?.id) return;
      void chrome.storage.local
        .set({ yt_diag_chat_frame_vid: { at: Date.now(), frameVid, topVid, count: mismatchCount } })
        .catch(() => {});
    } catch {
      /* 計器は本体を止めない */
    }
  };

  const markAllStale = () => {
    try {
      const nodes = document.querySelectorAll(CHAT_ITEM_SELECTOR);
      for (let i = 0; i < nodes.length; i += 1) staleEls.add(nodes[i]);
    } catch {
      // fail-soft
    }
  };

  /** 動画IDが変わったかを見て、変わっていたら区切る */
  const checkVideoSwitch = () => {
    const vid = resolveCurrentVideoId();
    noteFrameTopMismatch();
    if (!boundVideoId) { // 初めて分かっただけで、別の配信へ移ったのではない
      boundVideoId = vid;
      return;
    }
    // チャット欄自身の印で配信が分かるときは、その印が変わった(=このチャット欄が別の配信のチャットに移った)ときだけ区切る。
    //   親のページだけが別の配信へ移っても、このチャット欄の中身はこのチャット欄の配信のものとして記録し続ける。
    if (chatFrameOwnVideoId()) {
      if (vid && vid !== boundVideoId) {
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        if (pendingBatch.length) flushBatch(); // 前の動画IDで送り切る
        markAllStale();
        retired = false;
        boundVideoId = vid;
        switchGraceUntil = Date.now() + SWITCH_GRACE_MS;
      }
      return;
    }
    if (retired) {
      const href = String(window.location.href || '');
      if (vid && vid !== boundVideoId && href !== retiredHref) {
        markAllStale();
        retired = false;
        boundVideoId = vid;
        switchGraceUntil = Date.now() + SWITCH_GRACE_MS;
      }
      return;
    }
    if (!vid || vid === boundVideoId) return;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (pendingBatch.length) flushBatch(); // 前の動画IDで送り切る
    markAllStale();
    retired = true;
    retiredHref = String(window.location.href || '');
  };

  // アーカイブのチャットのリプレイでは、コメントの時刻表示は「動画の中の経過時間」(例 1:23:45)で時計ではない。
  //   記録に印を付け、入口(ytNicoShim)が時計として読まないようにする。
  const isReplay = String(window.location.pathname || '').startsWith('/live_chat_replay');

  /** @type {WeakSet<Element>} 番号が入らず、代わりの番号で記録したギフトの行 */
  const unnumberedGifts = new WeakSet();

  const inspectElement = (el, retryCount = 0) => {
    if (!el || typeof el.tagName !== 'string') return;
    checkVideoSwitch();
    if (retired) return;
    if (staleEls.has(el)) return;
    if (el.isConnected === false) return;
    // チャット欄の上の「固定されたメッセージ」(バナー)は、チャットに出た元のコメントの写し。
    //   開閉のたびに作り直されるので、記録すると同じコメントが何度も新しく入る(2026-11-04 りんく実機)。
    if (typeof el.closest === 'function' && el.closest('yt-live-chat-banner-renderer, yt-live-chat-banner-manager')) return;
    const waitMs = switchGraceUntil - Date.now();
    if (waitMs > 0) {
      setTimeout(() => inspectElement(el, retryCount), waitMs + 50);
      return;
    }
    const rawId = String(el.getAttribute?.('id') || '').trim();
    // 消されたコメント(is-deleted): 新しく記録しない。記録済みなら行は残して印を付けてもらう(1回だけ・ytChatDeleted.js)
    if (ytChatElementIsDeleted(el)) {
      const delId = rawId || parseYtChatElement(el)?.id || '';
      if (!delId || deletedSentIds.has(delId)) return;
      if (deletedSentIds.size > MAX_SEEN_IDS) deletedSentIds.clear();
      deletedSentIds.add(delId);
      rememberId(delId);
      rememberIconId(delId);
      pendingBatch = pendingBatch.filter((r) => r.id !== delId);
      chatSender.forget([delId]);
      if (boundVideoId) safeSendMessage({ type: 'YT_CHAT_DELETED', payload: { videoId: boundVideoId, ids: [delId] } });
      return;
    }
    if (rawId && seenWithIconIds.has(rawId)) return;

    if (!rawId && el.matches('yt-gift-message-view-model')) {
      // ギフトの番号は、行が出たあとに入ることがある。少し待ち、代わりの番号で記録した行は、あとから番号が入っても2件にしない
      const numbered = el.hasAttribute('data-nl-gift-id');
      if (numbered && unnumberedGifts.has(el)) return;
      if (!numbered && retryCount < 5) {
        setTimeout(() => inspectElement(el, retryCount + 1), 400);
        return;
      }
    }

    const parsed = parseYtChatElement(el);
    if (!parsed) {
      if (retryCount < 2) {
        setTimeout(() => inspectElement(el, retryCount + 1), 150);
      }
      return;
    }
    // 読めてから覚える。名前も番号も遅れて届いた行を先に覚えると、届いたあとも読まない
    if (!rawId && el.matches('yt-gift-message-view-model') && !el.hasAttribute('data-nl-gift-id')) unnumberedGifts.add(el);

    if (!seenIds.has(parsed.id)) {
      const echoPrevId = !isReplay && parsed.kind === 'text' ? echoDedupe.lastIdFor(parsed) : '';
      const echo = !isReplay && parsed.kind === 'text' ? echoDedupe.classify(parsed, el, { waited: echoWaited.has(el) }) : 'new';
      if (echo === 'wait') {
        echoWaited.add(el);
        setTimeout(() => inspectElement(el, retryCount), 1200);
        return;
      }
      rememberId(parsed.id);
      if (echo === 'echo') {
        rememberIconId(parsed.id); // 同じコメントの差し替え: 新しいコメントとしては送らない
        // 仮の行に顔がまだ無いまま差し替わったときは、記録に残した仮の行へ本物の行の顔を足す
        if (parsed.iconUrl && echoPrevId && !seenWithIconIds.has(echoPrevId)) {
          rememberIconId(echoPrevId);
          pendingBatch.push({ ...parsed, id: echoPrevId, seenAt: Date.now(), seenTz: new Date().getTimezoneOffset() });
          queueFlush();
        }
        echoAlias.note(parsed.id, echoPrevId);
        echoDropTotal += 1;
        echoDropRecent = [...echoDropRecent, { at: Date.now(), who: String(parsed.name || '').slice(0, 40), text: String(parsed.text || '').slice(0, 40), id: String(parsed.id).slice(0, 60) }].slice(-10);
        try {
          void chrome.storage.local.set({ yt_diag_echo_drop: { at: Date.now(), total: echoDropTotal, recent: echoDropRecent } }).catch(() => {});
        } catch {
          /* 計器は本体を止めない */
        }
        return;
      }
      if (parsed.iconUrl) {
        rememberIconId(parsed.id);
      } else if (retryCount < 3) {
        setTimeout(() => inspectElement(el, retryCount + 1), 200 * (retryCount + 1));
      }
      pendingBatch.push(isReplay ? { ...parsed, ts: ytReplayRowTs(el, parsed.ts), replay: true, seenAt: Date.now() } : { ...parsed, seenAt: Date.now(), seenTz: new Date().getTimezoneOffset() });
      noteYtViewerCount(parsed.channelId, String(parsed.name || '').startsWith('@') ? parsed.name : '');
      queueFlush();
      return;
    }

    // 初回取得時に遅延ロードで空だったアイコン URL が後から入った場合は補完送信する
    if (parsed.iconUrl && !seenWithIconIds.has(parsed.id)) {
      rememberIconId(parsed.id);
      pendingBatch.push(isReplay ? { ...parsed, ts: ytReplayRowTs(el, parsed.ts), replay: true, seenAt: Date.now() } : { ...parsed, seenAt: Date.now(), seenTz: new Date().getTimezoneOffset() });
      queueFlush();
    } else if (!parsed.iconUrl && retryCount < 3) {
      setTimeout(() => inspectElement(el, retryCount + 1), 250 * (retryCount + 1));
    } else if (!parsed.iconUrl) {
      watchLateIcon(el);
    }
  };

  // チャット欄の下の方(画面に出ていない行)は、顔の img に 1×1 の透明な絵が入っていて、
  //   画面に出たときに本物の顔(yt4.ggpht.com)に変わる。数回の読み直しでは間に合わない(ギフトの送り主で実例)。
  //   顔の src が変わったら読み直し、本物の顔が取れたら補完送信する(上の「後から入った場合」の枝)。
  /** @type {WeakSet<Element>} */
  const lateIconWatched = new WeakSet();
  /** @param {Element} el */
  const watchLateIcon = (el) => {
    if (lateIconWatched.has(el)) return;
    lateIconWatched.add(el);
    const iconHub = createMutationObserverHub({
      minIntervalMs: 100,
      maxBatchSize: 20,
      isAlive: () => isExtensionContextAlive(),
      onBatch: () => {
        const p = parseYtChatElement(el);
        if (p && p.iconUrl) {
          iconHub.dispose();
          inspectElement(el, 3);
        }
      },
    });
    if (iconHub.attach(el, { attributes: true, subtree: true, attributeFilter: ['src', 'data-nl-author-photo'] })) {
      setTimeout(() => iconHub.dispose(), 10 * 60 * 1000);
    }
  };

  const scanAllExisting = (root = document) => {
    try {
      const nodes = root.querySelectorAll(CHAT_ITEM_SELECTOR);
      for (let i = 0; i < nodes.length; i += 1) {
        inspectElement(nodes[i], 0);
      }
      queueFlush();
    } catch {
      // fail-soft
    }
  };

  scanAllExisting(document);

  // 行ごと取り除かれたコメント(モデレーターの削除・人ごとの削除)は is-deleted が付かないので、ページの世界が
  //   YouTube 自身の知らせから読んで渡す(ytChatRemoval.js)。自分のコメントの差し替えと見分けるため少し待ってから印を頼む。
  const markRemoved = (/** @type {string} */ vid, /** @type {{ ids: string[], channelIds: string[] }} */ r) => {
    const ids = echoAlias.resolve(r.ids).filter((id) => !deletedSentIds.has(id));
    if (deletedSentIds.size > MAX_SEEN_IDS) deletedSentIds.clear();
    for (const id of ids) {
      deletedSentIds.add(id);
      rememberId(id);
      rememberIconId(id);
    }
    if (ids.length) {
      const drop = new Set(ids);
      pendingBatch = pendingBatch.filter((row) => !drop.has(row.id));
      chatSender.forget(ids);
    }
    if (vid && (ids.length || r.channelIds.length)) safeSendMessage({ type: 'YT_CHAT_DELETED', payload: { videoId: vid, ids, channelIds: r.channelIds } });
  };
  document.addEventListener(YT_CHAT_REMOVED_EVENT, (/** @type {any} */ ev) => {
    const r = parseYtChatRemovedDetail(ev?.detail);
    if (!r.ids.length && !r.channelIds.length) return;
    const vid = boundVideoId;
    setTimeout(() => markRemoved(vid, r), 3000);
  });

  let lastChatScrollAt = 0;
  const noteChatScroll = () => {
    lastChatScrollAt = Date.now();
  };
  try {
    window.addEventListener('wheel', noteChatScroll, { passive: true, capture: true });
    document.addEventListener('scroll', noteChatScroll, { passive: true, capture: true });
  } catch { /* 古い環境でも継続 */ }

  const pickChatObserverRoot = () =>
    document.querySelector('yt-live-chat-item-list-renderer #items') ||
    document.querySelector('yt-live-chat-item-list-renderer') ||
    document.body;

  const chatHub = createMutationObserverHub({
    minIntervalMs: 50,
    maxBatchSize: 120,
    maxQueueSize: 1500,
    scrollDeferMs: 220,
    getLastScrollAt: () => lastChatScrollAt,
    isAlive: () => isExtensionContextAlive(),
    onBatch: (mutations, meta) => {
      for (let i = 0; i < mutations.length; i += 1) {
        const added = mutations[i].addedNodes;
        if (!added) continue;
        for (let j = 0; j < added.length; j += 1) {
          const node = /** @type {any} */ (added[j]);
          if (!node || node.nodeType !== 1) continue;
          if (typeof node.matches === 'function' && node.matches(CHAT_ITEM_SELECTOR)) {
            inspectElement(node, 0);
          }
          if (typeof node.querySelectorAll === 'function') {
            const children = node.querySelectorAll(CHAT_ITEM_SELECTOR);
            for (let k = 0; k < children.length; k += 1) {
              inspectElement(children[k], 0);
            }
          }
        }
      }
      // 混雑滝でキューが溢れた場合は定期スキャン相当の全体回収で取りこぼしを防ぐ
      if (meta.overflow) scanAllExisting(document);
    },
  });

  const ensureChatHubAttached = () => {
    const root = pickChatObserverRoot();
    if (root && chatHub.getRoot() !== root) {
      chatHub.attach(root, { childList: true, subtree: true });
    }
  };
  ensureChatHubAttached();

  // フィルタ切替（「トップチャット」⇄「すべてのチャット」）および取りこぼし回収・ルート付け替え
  const chatScanSched = createPageWatchScheduler({
    baseTickMs: 2000,
    getUrl: () => String(location.href || ''),
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => isExtensionContextAlive(),
  });
  chatScanSched.register({
    id: 'yt-chat-scan',
    intervalMs: 2000,
    hiddenMode: 'throttle',
    hiddenIntervalMs: 10_000,
    runOnUrlChange: true,
    run: () => {
      ensureChatHubAttached();
      scanAllExisting(document);
    },
  });
  chatScanSched.start();
  document.addEventListener('visibilitychange', () => {
    if (!isVenuePageHidden(document)) {
      ensureChatHubAttached();
      chatHub.kick();
      chatScanSched.kick();
    }
  });
  window.addEventListener('pagehide', () => {
    // 閉じる直前に出た行も、まとめて送るのを待たずに渡す
    scanAllExisting(document);
    if (pendingBatch.length) flushBatch();
    chatHub.detach();
    chatScanSched.stop();
  });
  window.addEventListener('pageshow', (ev) => {
    if (ev?.persisted || !chatHub.isAttached()) {
      ensureChatHubAttached();
      chatHub.kick();
      chatScanSched.start();
      chatScanSched.kick();
    }
  });
}

/**
 * サイドパネルからのコメント送信を受けて、YouTube 本体のチャット入力欄に書いて送信ボタンを押す。
 * ログイン・送信の可否は YouTube 本体の判断に任せる（拡張は代わりに打つだけ）。
 */
function setupCommentSendBridge() {
  if (String(window.location.pathname || '').startsWith('/live_chat_replay')) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sendOnce = createSendOnce();
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      // 2026-12-08: 横の欄の「BAN・タイムアウト」= その人の最新のコメントの公式メニューを開く(選ぶのは利用者)
      if (msg && msg.type === 'YT_MODERATE_MENU_TO_FRAME') {
        const wantVid = String(msg.videoId || '');
        const mineVid = resolveCurrentVideoId();
        if (wantVid && mineVid && wantVid !== mineVid) return undefined;
        openChatItemMenuForAuthor(document, String(msg.name || ''), sleep)
          .then((r) => sendResponse(r))
          .catch((e) => sendResponse({ ok: false, reason: String(e) }));
        return true;
      }
      if (!msg || msg.type !== 'YT_SEND_COMMENT_TO_FRAME') return undefined;
      const want = String(msg.videoId || '');
      const mine = resolveCurrentVideoId();
      if (want && mine && want !== mine) return undefined;
      sendOnce(String(msg.text || ''), async () => {
        const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!text) return { ok: false, reason: 'empty' };
        const INPUT_SEL =
          'yt-live-chat-text-input-field-renderer #input[contenteditable], #input.yt-live-chat-text-input-field-renderer, yt-live-chat-message-input-renderer #input[contenteditable]';
      return await withRevealedVenueOfficialComposer(document, async () => {
        // 0.1.1912: チャット欄を読み込み直した直後は入力欄がまだ無いことがある。少しだけ待ってから理由を判定する。
        const input = (await waitForUsableChatInput(() => findUsableChatInput(document, INPUT_SEL), { sleep })).input;
        if (!input) {
          // 0.1.109: ログインしていないチャットは入力欄の部品ごと無く、下の帯(#input-panel)に「ログインしてチャットを始める」の
          //   リンクだけがある(PC の別ブラウザで確認 2026-11-05)。
          // 0.1.1912: メンバー限定・登録者限定の帯(ログインしていても出る)を「ログインしていない」と言っていたのを分ける。
          const block = classifyYtChatInputBlock(document);
          try {
            chrome.storage.local.set({
              yt_diag_comment_send_fail: {
                at: Date.now(),
                videoId: mine,
                reason: block.reason,
                note: block.note,
                tags: [...new Set([...document.querySelectorAll('#input-panel *, yt-live-chat-restricted-participation-renderer')].map((el) => el.localName))]
                  .filter((t) => t.includes('-'))
                  .slice(0, 30),
              },
            });
          } catch {
            // 記録できなくても続ける
          }
          return { ok: false, reason: block.reason, note: block.note };
        }
        // 入ったのを確かめてから押す(共通の口)。入らなければ送らずに理由を返す
        const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
        if (!inserted.ok) return { ok: false, reason: inserted.reason };
        await sleep(120);
        const btn = /** @type {HTMLButtonElement | null} */ (
          document.querySelector(
            'yt-live-chat-message-input-renderer #send-button button, #send-button yt-button-renderer button, #send-button button',
          )
        );
        if (!btn) return { ok: false, reason: 'no-send-button' };
        if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
          return { ok: false, reason: 'send-disabled' };
        }
        btn.click();
        return await confirmChatSent({ text, written: input, findBox: () => findUsableChatInput(document, INPUT_SEL), sleep });
      });
      })
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ ok: false, reason: String(e) }));
      return true;
    });
  } catch {
    // context invalidated
  }
}

/**
 * 0.1.113: 会場の「💲 スーパーチャット」ボタンから、YouTube 本体のスーパーチャットの窓を開く(ニコ生版 v0.1.1870 のギフトと同じ)。
 *   拡張はボタンを押すだけで、金額の選択・支払いは YouTube 本体の画面で利用者がする。
 *   ボタンはログインしていて、その配信でスーパーチャットが使えるときだけある。無ければ理由を返す(会場が「見つかりません」と出す)。
 */
/**
 * 0.1.120: スーパーチャットの画面を開いたあと3分間、チャットに流れた有料メッセージ(送り主・金額)を記録する。
 *   拡張は画面を開くだけなので、本当に送れたかは「チャットに有料メッセージが出たか」でしか分からない
 *   (りんく 2026-11-05「送れたはず」を記録で確かめられなかった)。記録先は yt_diag_superchat_paid。
 * @param {string} videoId
 */
function watchPaidAfterSuperChatOpen(videoId) {
  const list = document.querySelector('yt-live-chat-item-list-renderer #items') || document.querySelector('yt-live-chat-item-list-renderer');
  if (!list) return;
  const rec = { openAt: Date.now(), videoId, paid: /** @type {{ at: number, author: string, amount: string, text: string }[]} */ ([]) };
  const text = (/** @type {Element} */ el, /** @type {string} */ sel) => String(el.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const save = () => {
    try { chrome.storage.local.set({ yt_diag_superchat_paid: rec }); } catch { /* 記録できなくても続ける */ }
  };
  save();
  const paidHub = createMutationObserverHub({
    minIntervalMs: 100,
    maxBatchSize: 50,
    isAlive: () => isExtensionContextAlive(),
    onBatch: (recs) => {
      for (const r of recs) {
        for (const n of r.addedNodes) {
          if (!(n instanceof Element) || !/^yt-live-chat-paid-(message|sticker)-renderer$/.test(n.localName) || rec.paid.length >= 10) continue;
          rec.paid.push({ at: Date.now(), author: text(n, '#author-name'), amount: text(n, '#purchase-amount, #purchase-amount-chip'), text: text(n, '#message') });
          save();
        }
      }
    },
  });
  if (paidHub.attach(list, { childList: true, subtree: true })) {
    setTimeout(() => paidHub.dispose(), 180000);
  }
}

function setupSuperChatOpenBridge() {
  if (String(window.location.pathname || '').startsWith('/live_chat_replay')) return;
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== 'YT_OPEN_SUPERCHAT_IN_FRAME') return undefined;
      const want = String(msg.videoId || '');
      const mine = resolveCurrentVideoId();
      if (want && mine && want !== mine) return undefined;
      try {
        // 先に未ログインを見る(ログインしていないとスーパーチャットのボタン自体が無い)。
        const panel = document.querySelector('#input-panel');
        const signedOut =
          !!panel?.querySelector('a[href*="ServiceLogin"], a[href*="accounts.google.com"]') ||
          /ログインしてチャット|Sign in to chat/i.test(String(panel?.textContent || ''));
        if (signedOut) {
          sendResponse({ ok: false, reason: 'not-signed-in' });
          return undefined;
        }
        // 0.1.114: 探すのは入力欄の帯(#input-panel・入力欄の部品)の中だけ。チャット全体を探すと、
        //   他の人のスーパーチャットに付く「この Super Chat に返信します」(#reply-button)を押してしまう(PC 実測 2026-11-05)。
        const scopes = [
          ...document.querySelectorAll('yt-live-chat-message-input-renderer'),
          ...(panel ? [panel] : []),
        ];
        const labelOf = (/** @type {Element} */ el) =>
          String(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        /** @type {HTMLElement[]} */
        const all = [];
        for (const scope of scopes) {
          for (const el of scope.querySelectorAll('button, [role="button"]')) {
            if (el.closest('#reply-button, yt-live-chat-reply-button-view-model, yt-live-chat-item-list-renderer')) continue;
            if (!all.includes(/** @type {HTMLElement} */ (el))) all.push(/** @type {HTMLElement} */ (el));
          }
        }
        // 0.1.115: りんく実機(ログイン中)で「押すと会場がしまうだけ」=何かのボタンは押せたが画面が開かなかった。
        //   名前(aria-label)でスーパーチャット/購入のボタンを優先し、無ければ #product-picker の中。押したら開いたかを見る。
        // 0.1.116: りんく実機(ログイン中)の記録=日本語のボタン名は「@<チャンネル> をサポート」(英語は Support)。
        const SC_RE = /をサポート|^Support|Super ?Chat|スーパーチャット|Super ?Sticker|スーパーステッカー|購入|Buy|\$|￥|¥/i;
        const btn =
          all.find((el) => SC_RE.test(labelOf(el))) ||
          all.find((el) => !!el.closest('#product-picker')) ||
          null;
        const diag = {
          at: Date.now(),
          videoId: mine,
          buttons: all.slice(0, 20).map((el) => ({
            label: labelOf(el),
            id: el.id || '',
            parent: el.parentElement?.closest('[id]')?.id || '',
            tag: el.parentElement?.localName || '',
            w: Math.round(el.getBoundingClientRect().width),
          })),
          picked: btn ? labelOf(btn) || btn.closest('[id]')?.id || '?' : '',
          opened: /** @type {string[]} */ ([]),
          changed: /** @type {string[]} */ ([]),
          tag: '',
          rect: /** @type {number[]} */ ([]),
        };
        try { watchPaidAfterSuperChatOpen(mine); } catch { /* 計器が動かなくても開く */ }
        const saveDiag = () => {
          try {
            chrome.storage.local.set({ yt_diag_superchat: diag });
          } catch {
            // 記録できなくても続ける
          }
        };
        // 0.1.117: すでにサポートの画面が開いている(入力欄の帯に「閉じる」が見えている)なら押さずに開いた扱い。
        //   押すと見えていないボタン(幅0)を押してしまう(りんく実機の2回目の記録)。
        const closeBtn = scopes
          .map((sc) => sc.querySelector('#close-button button, #close-button'))
          .find((el) => el && el.getBoundingClientRect().width > 0);
        if (closeBtn) {
          diag.picked = '(already-open)';
          saveDiag();
          sendResponse({ ok: true });
          return undefined;
        }
        if (btn && !(btn.getBoundingClientRect().width > 0)) diag.picked += '(width0)';
        if (!btn) {
          saveDiag();
          sendResponse({ ok: false, reason: 'no-superchat-button' });
          return undefined;
        }
        // 0.1.116: 押したあとに増えた「見える大きめの部品」を全部拾う(購入画面の部品名を決め打ちしない)。
        //   りんく実機で opened=[] だった=決め打ちの名前に当たらなかったか、押せていなかった。
        /** @type {Set<Element>} */
        const added = new Set();
        const scOpenHub = createMutationObserverHub({
          minIntervalMs: 50,
          maxBatchSize: 100,
          allowDocumentElement: true,
          isAlive: () => isExtensionContextAlive(),
          onBatch: (recs) => {
            for (const rec of recs) {
              if (rec.type === 'childList') rec.addedNodes.forEach((n) => n instanceof Element && added.add(n));
              else if (rec.target instanceof Element) added.add(rec.target);
            }
          },
        });
        scOpenHub.attach(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden', 'opened', 'aria-hidden', 'style', 'aria-expanded'],
        });
        const shown = (/** @type {Element} */ el) => {
          if (el.closest('yt-live-chat-item-list-renderer')) return false;
          const r = el.getBoundingClientRect();
          if (!(r.width >= 120 && r.height >= 60)) return false;
          const cs = getComputedStyle(el);
          return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity || 1) > 0.05;
        };
        // 0.1.117: 0.1.116 の down/up+click は開いて閉じる(2回押し)おそれがあるので click() 1回に戻す
        //   (0.1.115 の記録で、1回目の click で入力欄の帯が「閉じる」ボタンつきの画面に替わっていた)。
        const tgt = /** @type {HTMLElement} */ (btn.matches('button') ? btn : btn.querySelector('button') || btn);
        const r0 = tgt.getBoundingClientRect();
        diag.tag = tgt.localName;
        diag.rect = [Math.round(r0.left), Math.round(r0.top), Math.round(r0.width), Math.round(r0.height)];
        tgt.click();
        (async () => {
          for (let i = 0; i < 12; i += 1) {
            await new Promise((r) => setTimeout(r, 150));
            const fresh = [...added].filter((el) => el.isConnected && shown(el) && !el.contains(btn));
            // 入力欄の帯が「閉じる」つきのサポート画面に替わったのも開いた扱い(0.1.115 の記録)。
            const closeNow = scopes
              .map((sc) => sc.querySelector('#close-button button, #close-button'))
              .find((el) => el && el.getBoundingClientRect().width > 0);
            if (closeNow) fresh.push(closeNow);
            if (fresh.length) {
              scOpenHub.dispose();
              diag.opened = fresh.slice(0, 6).map((el) => el.localName + (el.id ? '#' + el.id : ''));
              saveDiag();
              return { ok: true };
            }
          }
          scOpenHub.dispose();
          diag.changed = [...added].slice(0, 12).map((el) => el.localName + (el.id ? '#' + el.id : ''));
          diag.unconfirmed = true;
          saveDiag();
          // 0.1.118: 正しいボタンを押せたなら、開いたのを見つけられなくても成功扱い(会場を戻すと開いた画面を隠してしまう・りんく 11-05)。
          //   会場へは「▲ 会場に戻る」で戻れる。見つけられなかった記録は yt_diag_superchat.unconfirmed に残す。
          return { ok: true, unconfirmed: true };
        })()
          .then((r) => sendResponse(r))
          .catch((e) => sendResponse({ ok: false, reason: String(e) }));
        return true;
      } catch (e) {
        sendResponse({ ok: false, reason: String(e) });
      }
      return undefined;
    });
  } catch {
    // context invalidated
  }
}

/**
 * 視聴ページの動画を1枚の PNG にする（📷 スクショ）。広告中や DRM 動画では失敗することがある。
 * v0.1.2331: 映像がまだ 0×0 のとき(開いた直後・広告の切り替わり・配信の開始待ち)はすぐ失敗にせず、短く待つ。
 *   それでも取れないときは理由コード(not_ready など)を返す(日本語の理由は captureErrors.js)。
 *   動画の選び方・待ち方は src/lib/platform/ytFrameCapture.js(ショートの空の video を避ける v0.1.2317 の決まりもそこ)。
 */
function setupVideoFrameCapture() {
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== 'YT_CAPTURE_FRAME_IN_PAGE') return undefined;
      captureYtFrameInPage({ doc: document }).then(
        (res) => sendResponse(res),
        (e) => sendResponse({ ok: false, reason: 'capture_failed', errorCode: 'capture_failed', detail: String(e) }),
      );
      return true;
    });
  } catch {
    // context invalidated
  }
}

/**
 * YouTube の「トップファン」(チャット上の XP 順位)を読む。順位表はチャット欄でトップファンの画面を
 * 一度開くまで中身が無い(開いたあとは閉じても残る)。拡張からは押さず、中身があるときだけ読む。
 * 行: ytvl-live-leaderboard-item-view-model。文字は順位「1」・名前「@handle」・「84,480 XP」(2026-11-03 実ページで確認)。
 */
function setupLeaderboardReader() {
  let lastSig = '';
  const read = () => {
    const videoId = resolveCurrentVideoId();
    if (!videoId) return;
    /** @type {{ rank: number, name: string, xp: number, iconUrl: string }[]} */
    const rows = [];
    try {
      const items = document.querySelectorAll('ytvl-live-leaderboard-item-view-model');
      for (let i = 0; i < items.length; i += 1) {
        const el = items[i];
        const texts = Array.from(el.querySelectorAll('span.ytAttributedStringHost, span'))
          .map((x) => String(x.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        const rankText = texts.find((t) => /^\d{1,3}$/.test(t));
        const name = texts.find((t) => /^@\S+$/.test(t)) || '';
        const xpText = texts.find((t) => /^[0-9,]+\s*XP$/i.test(t));
        if (!rankText || !name || !xpText) continue; // 自分の「50+」の行などは飛ばす
        const img = el.querySelector('img');
        const iconUrl = String(img?.getAttribute('src') || '');
        rows.push({
          rank: Number(rankText),
          name,
          xp: Number(xpText.replace(/[^0-9]/g, '')) || 0,
          iconUrl: /^https:\/\//.test(iconUrl) ? iconUrl : '',
        });
      }
    } catch {
      return;
    }
    if (!rows.length) return;
    const sig = rows.map((r) => `${r.rank}:${r.name}:${r.xp}`).join('|');
    if (sig === lastSig) return;
    lastSig = sig;
    safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId, rows } });
  };
  setInterval(read, 5000);
  setTimeout(read, 1500);
  // 一度だけ、拡張がトップファンを開いて50位まで読み込ませ、すぐ閉じる(毎回手で開かなくて済むように)
  setTimeout(() => void openLeaderboardOnce(read), 6000);
}

/**
 * トップファンの入口(チャット上の「◯XP」ボタン)を押して順位表を読み込ませ、下まで送ってから「戻る」で閉じる。
 * 順位表は閉じても中身が残るので、ページを開いて1回だけでよい。行が既にあるときは何もしない。
 * @param {() => void} read
 */
async function openLeaderboardOnce(read) {
  const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('ytvl-live-leaderboard-item-view-model')) return;
    const btn = document.querySelector('ytvl-live-viewer-leaderboard-chat-entry-point-view-model button');
    if (!(btn instanceof HTMLElement)) return;
    btn.click();
    await sleep(1500);
    const panel = document.querySelector('ytd-engagement-panel-section-list-renderer[target-id="PAlive_viewer_leaderboard"]');
    const box = panel?.querySelector('#content');
    for (let i = 0; i < 6 && box instanceof HTMLElement; i += 1) {
      box.scrollTop = box.scrollHeight;
      await sleep(400);
    }
    read();
    const back = panel?.querySelector('button[aria-label="戻る"], button[aria-label="Back"]');
    if (back instanceof HTMLElement) back.click();
  } catch {
    // 開けなくても記録には関係ない
  }
}

/**
 * 拡張が新しい版に入れ替わると、視聴タブは読み込み直される(古いプログラムが切れて記録が止まるのを防ぐため)。
 * アーカイブは読み込み直すと URL の &t= の位置(または最初)に戻ってしまい、同じ所のチャットを流し直すので
 * 記録が増えなくなる(2026-11-04 実機: 4,391 件のまま止まった)。読み込み直す前に見ていた位置へ戻す。
 * 生配信(長さが決まっていない動画)は触らない。
 */
function setupResumeAfterReload() {
  const KEY = 'nl_yt_resume_v1';
  const MAX_AGE_MS = 3 * 60 * 1000;
  const videoEl = () => {
    const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
    return v instanceof HTMLVideoElement ? v : null;
  };
  const isArchive = (/** @type {HTMLVideoElement} */ v) => Number.isFinite(v.duration) && v.duration > 0;
  let resumed = false;
  /** @type {{ vid?: string, t?: number, at?: number } | null} */
  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  } catch {
    saved = null;
  }
  const tick = () => {
    const vid = parseYtVideoIdFromUrl(String(location.href || ''));
    const v = videoEl();
    if (!vid || !v) return;
    if (!resumed) {
      resumed = true;
      const t = Number(saved?.t || 0);
      const fresh = saved && saved.vid === vid && Date.now() - Number(saved.at || 0) < MAX_AGE_MS;
      if (fresh && t > 5 && isArchive(v) && t < v.duration - 5 && Math.abs(v.currentTime - t) > 5) {
        try {
          v.currentTime = t;
        } catch {
          // 戻せなくても再生は続く
        }
        return;
      }
    }
    if (!isArchive(v) || v.currentTime < 1) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ vid, t: Math.floor(v.currentTime), at: Date.now() }));
    } catch {
      // 保存できなくても記録には関係ない
    }
  };
  setInterval(tick, 3000);
}

/**
 * 配信が終わったあと、アーカイブのチャット(リプレイ)を裏で読んで記録の抜けを埋める(0.1.41)。
 * 動画は再生しない。background に「次に埋める配信」を聞き、あればこのタブが YouTube に直接問い合わせる
 * (同じ youtube.com なのでログインのまま読める)。チャットのコメントの id は画面から記録したものと同じなので、
 * 同じものは background が飛ばし、無いものだけ足す。読み上げはしない。
 */
function setupArchiveBackfillRunner() {
  let running = false;
  /** @param {any} msg @returns {Promise<any>} */
  const ask = (msg) =>
    new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.id) return resolve(null);
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;
          resolve(res || null);
        });
      } catch {
        resolve(null);
      }
    });
  const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

  /** @param {string} videoId @param {any} resume 前に途中まで読んだ所の控え */
  const runOne = async (videoId, resume) => {
    let calls = 0;
    let added = 0;
    try {
      const html = await (await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { credentials: 'include' })).text();
      const clientVersion = (html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '';
      const apiKey = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1] || '';
      // ★ページの初めの方に部品の名前だけが並ぶ一覧("liveChatRenderer","…")があるので、中身の付いた所を探す(0.1.43)
      const at = html.indexOf('"liveChatRenderer":{');
      const tail = at >= 0 ? html.slice(at, at + 20000) : '';
      const cont = firstYtReplayContinuation(html);
      if (!cont || !/"isReplay":true/.test(tail) || !clientVersion) {
        // 終わった直後はアーカイブの処理中でチャットがまだ無い→あとで試し直す
        await ask({ type: 'YT_BACKFILL_DONE', payload: { videoId, status: 'not_ready', calls, added, reason: cont ? 'no_replay' : 'no_continuation' } });
        return;
      }
      const context = { client: { clientName: 'WEB', clientVersion, hl: 'ja', gl: 'JP' } };
      const url = `https://www.youtube.com/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ''}`;
      await readYtReplayChat(cont, {
        onCall: () => { calls += 1; },
        resume,
        onProgress: (at) => ask({ type: 'YT_BACKFILL_PROGRESS', payload: { videoId, resume: at } }),
        pageStartMs: startMsFromTimestampBlob(html, Date.now(), videoId) || 0,
        send: async (continuation) => {
          if (calls > 1) await sleep(700); // YouTube に負担をかけないよう間をあける
          const res = await fetch(url, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ context, continuation }),
          });
          if (!res.ok) throw new Error(`http_${res.status}`);
          return res.json();
        },
        onItems: async (items) => {
          const size = items[0].kind === 'yt_gift' ? items.length : 200; // ギフトは照らし合わせるので分けない(ytJewelGift.js)
          for (let i = 0; i < items.length; i += size) {
            added += await saveYtReplayItems(() => ask({ type: 'YT_BACKFILL_ITEMS', payload: { videoId, items: items.slice(i, i + size) } }), sleep);
          }
        },
      });
      await ask({ type: 'YT_BACKFILL_DONE', payload: { videoId, status: 'done', calls, added } });
    } catch (err) {
      await ask({ type: 'YT_BACKFILL_DONE', payload: { videoId, status: 'error', calls, added, reason: String(err) } });
    }
  };

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const job = await ask({ type: 'YT_BACKFILL_NEXT' });
      if (job && job.videoId) await runOne(String(job.videoId), job.resume || null);
    } finally {
      running = false;
    }
  };
  setTimeout(() => void tick(), 30_000);
  setInterval(() => void tick(), 120_000);
}

function init() {
  const path = String(window.location.pathname || '');
  if (path.startsWith('/live_chat')) {
    installYtHiddenTimers(window);
    relayYtHiddenTicks(window, chrome);
    setupLiveChatObserver();
    // アーカイブのリプレイも「上位のチャットのリプレイ」⇄「チャットのリプレイ」の2択で、2つ目が全部(生配信と同じ並び)
    setupAutoAllChat();
    setupCommentSendBridge();
    setupSuperChatOpenBridge();
    setupLeaderboardReader();
  } else if (window.top === window) {
    // 最上位の YouTube ページ（トップから視聴ページへ遷移しても動くよう、どのページでも待機）
    setupWatchPageMetaObserver();
    setupVideoFrameCapture();
    setupResumeAfterReload();
    setupArchiveBackfillRunner();
    // 縦長の配信(ショートのライブ)などでは、トップファンの画面がチャット欄の中ではなく最上位のページに出る
    //   (2026-11-04 実機 JaZeZj3hZhE: トップファンが出ているのに「スパチャの合計順」になっていた)。こちらでも読む。
    setupLeaderboardReader();
    startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
  }
}

init();
