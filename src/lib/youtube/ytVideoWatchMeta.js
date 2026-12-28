/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube の通常動画・Shorts の種別判定、再生数、画面に出ているコメント投稿者、配信記録との交差
 * 【この箱に入らないもの】fetch / storage / DOM 書き換え / chrome.* / 新しい Observer
 * 【書けるstorageキー】なし
 * 【正本宣言】動画ページで出す再生数・交差・スーパーサンクスの材料の読み方はこのファイル
 *
 * ライブの同時視聴者数は ytConcurrentViewers.js の正本のまま。こちらは総再生回数だけを扱う。
 */

import { countUnreadReplies, parseYtReplyCountLabel } from './ytReplyCount.js';
import { parseCompactMetricCount } from '../videoWatch/videoOfficialMetricsExtras.js';
import { localeAmountNumber, parsePurchaseAmount } from './ytChatParse.js';
import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from '../jaCompoundCount.js';
import { safeSlice } from '../htmlText.js';
import { joinYtMessage, ytPartFromCommentImg } from './ytChatEmote.js';
import { ytCommentRowVideoId } from './ytCommentRowVideo.js';
import { videoPersonName } from '../videoWatch/videoPersonName.js';

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
// 「1万2345 回視聴」「1億2000万回視聴」。頭の「1万」や下の「2345」だけで読まない。
const JA_COMPOUND_VIEWS_RE = new RegExp(`(${JA_COMPOUND_COUNT_SOURCE})\\s*回`);
// コメント件数の数の部分。「1万2345」を先に丸ごと合わせ、無ければ今までの数(と後ろの単位)。
const COMMENT_NUM = `(${JA_COMPOUND_COUNT_SOURCE}|[0-9][0-9,]*(?:\\.[0-9]+)?)`;
const COMMENT_HEADER_JA_RE = new RegExp(`(${JA_COMPOUND_COUNT_SOURCE}|[0-9][0-9,]*)\\s*件のコメント`);
const SHORTS_COMMENT_LABEL_RES = [
  new RegExp(`${COMMENT_NUM}\\s*(万|億|[kmb])?\\s*件のコメント`, 'i'),
  new RegExp(`コメント\\s*${COMMENT_NUM}\\s*(万|億|[kmb])?\\s*件?`, 'i'),
  new RegExp(`${COMMENT_NUM}\\s*(万|億|[kmb])?\\s*comments?`, 'i'),
  new RegExp(`comments?\\s*${COMMENT_NUM}\\s*(万|億|[kmb])?`, 'i'),
];

/** 画面のコメントを一度に読む件数。これを超える分は呼び出し側が手を返してから続きを読む。 */
export const YT_DOM_SCAN_CHUNK = 80;

/**
 * @param {any} opts
 * @param {number} next
 * @param {boolean} done
 */
export function noteYtDomScanProgress(opts, next, done) {
  const p = opts && opts.progress;
  if (p && typeof p === 'object') {
    p.next = next;
    p.done = done;
  }
}

/** @param {any} opts */
export function ytDomScanWindow(opts) {
  const start = Math.max(0, Math.floor(Number(opts?.start) || 0));
  const raw = Number(opts?.budget);
  const budget = Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : Infinity;
  return { start, budget };
}
const UC_RE = /^UC[A-Za-z0-9_-]{22}$/;
const MAX_NODES = 80_000;

/** @param {unknown} v */
function isVideoId(v) {
  return typeof v === 'string' && VIDEO_ID_RE.test(v);
}

/** @param {unknown} v */
export function isYtChannelId(v) {
  return typeof v === 'string' && UC_RE.test(v);
}

/**
 * 表示文（simpleText / runs / 文字列）を1本にする。
 * @param {any} node
 */
export function ytTextFromRunsOrSimple(node) {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (typeof node.content === 'string') return node.content;
  if (Array.isArray(node.runs)) {
    return node.runs.map((/** @type {any} */ r) => String(r?.text || r?.content || '')).join('');
  }
  return '';
}

/**
 * /shorts/<動画ID> の視聴 URL か。
 * @param {string} rawUrl
 */
export function isYtShortsUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''), 'https://www.youtube.com');
    const host = u.hostname.toLowerCase();
    if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) return false;
    const m = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})(?:\/|$)/);
    return Boolean(m);
  } catch {
    return false;
  }
}

/**
 * 1本の動画（通常の視聴・Shorts）の URL か。ライブチャット欄は偽。
 * 配信中かどうかはこの関数では決めない（同じ /watch?v= が配信にもなる）。
 * @param {string} rawUrl
 */
export function isYtWatchOrShortsUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''), 'https://www.youtube.com');
    const host = u.hostname.toLowerCase();
    if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) return false;
    if (u.pathname.startsWith('/live_chat')) return false;
    if (u.pathname === '/watch') return true;
    if (u.pathname.startsWith('/live/')) return true;
    return isYtShortsUrl(rawUrl);
  } catch {
    return false;
  }
}

/**
 * 「N 回視聴」「1.2万回視聴」「1.5M views」など、総再生の表示文から数を取る。
 * 「N 人が視聴中」「N watching」は同時視聴なので捨てる。
 * 小数に単位を掛けた数は四捨五入する(切り捨てると「2.3億」が 229,999,999、「1.13万」が 11,299 になる。
 * parseCompactMetricCount と同じ読み方)。
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseYtViewCountFromText(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (/視聴中|watching now|watching$/i.test(text) && !/回視聴|views/i.test(text)) return null;
  if (/人が視聴|watching/i.test(text) && !/回視聴|views/i.test(text)) return null;

  const jaCompound = text.match(JA_COMPOUND_VIEWS_RE);
  const compoundViews = jaCompound ? parseJaCompoundCount(jaCompound[1]) : null;
  if (compoundViews) return compoundViews.value;
  const jaMan = text.match(/([\d.,]+)\s*万\s*回/);
  if (jaMan) {
    const n = Number(String(jaMan[1]).replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0) return Math.round(n * 10000);
  }
  const jaOku = text.match(/([\d.,]+)\s*億\s*回/);
  if (jaOku) {
    const n = Number(String(jaOku[1]).replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0) return Math.round(n * 100000000);
  }
  const jaPlain = text.match(/([\d,]+)\s*回視聴/);
  if (jaPlain) {
    const n = Number(String(jaPlain[1]).replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0 && n <= 50_000_000_000) return Math.floor(n);
  }
  const enMul = text.match(/([\d.,]+)\s*([KMB])\s*views/i);
  if (enMul) {
    const n = Number(String(enMul[1]).replace(/,/g, ''));
    const mul = { K: 1e3, M: 1e6, B: 1e9 }[String(enMul[2]).toUpperCase()] || 1;
    if (Number.isFinite(n) && n >= 0) return Math.round(n * mul);
  }
  const enPlain = text.match(/([\d,]+)\s*views/i);
  if (enPlain) {
    const n = Number(String(enPlain[1]).replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0 && n <= 50_000_000_000) return Math.floor(n);
  }
  return null;
}

/**
 * videoViewCountRenderer から総再生回数を取る。ライブ配信の同時視聴文は使わない。
 * @param {any} renderer
 * @returns {number | null}
 */
export function viewCountFromVideoViewCountRenderer(renderer) {
  if (!renderer || typeof renderer !== 'object') return null;
  const text = ytTextFromRunsOrSimple(renderer.viewCount) || ytTextFromRunsOrSimple(renderer.extraShortViewCount);
  const live = renderer.isLive === true || /視聴中|watching/i.test(text);
  if (live) return null;
  const fromText = parseYtViewCountFromText(text);
  if (fromText != null) return fromText;
  const raw = renderer.originalViewCount ?? renderer.viewCount;
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw)
        ? Number(raw)
        : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 50_000_000_000) return null;
  return Math.floor(n);
}

/**
 * @param {any} data
 * @param {string} wantId
 * @returns {number | null}
 */
export function viewCountInInnertube(data, wantId) {
  const want = isVideoId(wantId) ? wantId : '';
  /** @type {{ n: number }} */
  const budget = { n: 0 };
  return walkViewCount(data, '', want, budget, 0);
}

/**
 * プレーヤー応答の videoDetails.viewCount（すでに videoId が照合済みのとき）。
 * videoViewCountRenderer が無い Shorts など向け。総再生の整数だけを返す。
 * @param {any} player
 * @param {string} wantId
 * @returns {number | null}
 */
export function viewCountFromPlayerVideoDetails(player, wantId) {
  const vd = player && typeof player === 'object' ? player.videoDetails : null;
  if (!vd || typeof vd !== 'object') return null;
  const vid = String(vd.videoId || '');
  const want = isVideoId(wantId) ? wantId : '';
  if (want && vid && vid !== want) return null;
  return parsePlayerViewCountNumber(vd.viewCount);
}

/**
 * 画面に出してよい再生回数。通常の動画と録画だけ。
 * 終わったばかりの配信には、集計が済むまで仮の 0 が入る。見ている人がいるので「再生 0 回」とは出さない。
 * @param {unknown} contentKind
 * @param {unknown} viewCount
 * @returns {number | null}
 */
export function ytPlaybackCountForKind(contentKind, viewCount) {
  if (contentKind !== 'video' && contentKind !== 'live_replay') return null;
  if (typeof viewCount !== 'number' || !Number.isFinite(viewCount) || viewCount < 0) return null;
  return contentKind === 'live_replay' && viewCount === 0 ? null : viewCount;
}

/**
 * プレーヤー応答の整数の再生回数。空や別の動画なら null（0 を作らない）。
 * @param {unknown} raw
 * @returns {number | null}
 */
function parsePlayerViewCountNumber(raw) {
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 50_000_000_000) return null;
  return Math.floor(n);
}

/**
 * プレーヤー応答から総再生数を読む。
 * videoDetails.viewCount が無い Shorts では、同じ応答の
 * microformat.playerMicroformatRenderer.viewCount を使う。
 * すでに videoId が照合済みの player だけを見る。
 * @param {any} player
 * @param {string} wantId
 * @returns {number | null}
 */
export function viewCountFromPlayerResponse(player, wantId) {
  const fromDetails = viewCountFromPlayerVideoDetails(player, wantId);
  if (fromDetails != null) return fromDetails;
  if (!player || typeof player !== 'object') return null;
  const vd = player.videoDetails;
  const want = isVideoId(wantId) ? wantId : '';
  const vid = vd && typeof vd === 'object' ? String(vd.videoId || '') : '';
  if (want && vid && vid !== want) return null;
  const micro = player.microformat && typeof player.microformat === 'object'
    ? player.microformat.playerMicroformatRenderer
    : null;
  return parsePlayerViewCountNumber(micro && typeof micro === 'object' ? micro.viewCount : null);
}

/**
 * @param {any} node
 * @param {string} videoId
 * @param {string} want
 * @param {{ n: number }} budget
 * @param {number} depth
 * @returns {number | null}
 */
function walkViewCount(node, videoId, want, budget, depth) {
  if (!node || typeof node !== 'object' || depth > 40 || budget.n > MAX_NODES) return null;
  budget.n += 1;
  if (Array.isArray(node)) {
    for (const item of node) {
      const n = walkViewCount(item, videoId, want, budget, depth + 1);
      if (n !== null) return n;
    }
    return null;
  }
  const vid = isVideoId(node.videoId) ? node.videoId : videoId;
  const renderer = node.videoViewCountRenderer;
  if (renderer && typeof renderer === 'object') {
    const count = viewCountFromVideoViewCountRenderer(renderer);
    if (count !== null && (!want || vid === want || !vid)) return count;
  }
  for (const key of Object.keys(node)) {
    if (key === 'videoViewCountRenderer') continue;
    const n = walkViewCount(node[key], vid, want, budget, depth + 1);
    if (n !== null) return n;
  }
  return null;
}

/**
 * ytInitialPlayerResponse / ytInitialData から、配信かどうかの印を読む。
 * @param {any} data
 * @returns {{ isLive: boolean | null, isLiveContent: boolean | null, isOwnerViewing: boolean | null }}
 */
export function ytLiveFlagsFromPlayerOrInitial(data) {
  const vd = data && typeof data === 'object' ? data.videoDetails || data : null;
  const micro = data && typeof data === 'object' ? data.microformat?.playerMicroformatRenderer : null;
  const isLive =
    vd && typeof vd.isLive === 'boolean'
      ? vd.isLive
      : micro && typeof micro.liveBroadcastDetails?.isLiveNow === 'boolean'
        ? micro.liveBroadcastDetails.isLiveNow
        : null;
  const isLiveContent =
    vd && typeof vd.isLiveContent === 'boolean'
      ? vd.isLiveContent
      : null;
  return { isLive, isLiveContent, isOwnerViewing: null };
}

/**
 * 視聴ページの中身の種別。不明のときは video にしない（配信開始直後の取り違えを防ぐ）。
 *
 * @param {{
 *   url?: string,
 *   concurrentViewers?: number | null,
 *   viewCount?: number | null,
 *   isLive?: boolean | null,
 *   isLiveContent?: boolean | null,
 *   hasLiveChat?: boolean,
 *   hasLiveChatReplay?: boolean,
 *   existingItemCount?: number | null,
 * }} signals
 * @returns {'live' | 'live_replay' | 'video' | 'unknown'}
 */
/**
 * 通常動画・アーカイブでは、どの経路の数でも同時視聴者数を出さない。
 * @param {{ isLive?: boolean | null, isLiveContent?: boolean | null, contentKind?: string | null, hasLiveChat?: boolean }} [signals]
 * @returns {boolean}
 */
/**
 * 通常の動画ページでは会場モードのボタンを出さない。
 * @param {{ contentKind?: string|null, isLive?: boolean|null, isLiveContent?: boolean|null }} [meta]
 */
export function ytPageShouldHideVenueMode(meta) {
  const kind = String(meta?.contentKind || '').trim();
  if (kind === 'video') return true;
  if (meta?.isLive === false && kind !== 'live' && kind !== 'live_replay') {
    return meta?.isLiveContent !== true;
  }
  return false;
}

/** @param {any} signals */
export function ytWatchMayShowConcurrentViewers(signals) {
  const s = signals && typeof signals === 'object' ? signals : {};
  if (s.isLive === false) return false;
  if (s.contentKind === 'video' || s.contentKind === 'live_replay') return false;
  if (s.isLive === true || s.contentKind === 'live' || s.hasLiveChat === true) return true;
  return false;
}

/**
 * 同時視聴の欄に入っている数が、再生回数と同じなら取り違え。
 * v0.1.2241: 再生回数が丸めた表示(「474万回視聴」= 4,740,000)から読めたときは、その桁の中の数(4,740,759)も同じ数とみなす。
 *   0.1.2239 実機(kKl0E22tU78): 概要欄の「4,740,759 回視聴」が同時視聴に入り、丸めた再生回数と完全一致しないので
 *   ライブ扱いになり、横の欄に「同時視聴者数 4,740,759 人」と出て、動画のカードが作られなかった。
 *   YouTube の丸め(万・K・M)は切り捨てなので、a は b 以上・b + 桁 未満。丸めでない数(末尾の 0 が 3 個未満)は完全一致だけ。
 * @param {unknown} concurrent
 * @param {unknown} viewCount
 * @returns {boolean}
 */
export function concurrentViewersIsViewCountLeak(concurrent, viewCount) {
  const a = Number(concurrent);
  const b = Number(viewCount);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return false;
  const fa = Math.floor(a);
  const fb = Math.floor(b);
  if (fa === fb) return true;
  if (fb <= 0) return false;
  let unit = 1;
  let rest = fb;
  while (rest % 10 === 0 && unit < 100_000_000) {
    rest /= 10;
    unit *= 10;
  }
  if (unit >= 1000 && fa > fb && fa - fb < unit) return true;
  // v0.1.2263: 逆向き。同時視聴の欄に丸めた再生数(「678万 回視聴」→ 6,780,000)が入り、再生数は正確な値(6,781,234)のとき。
  //   丸めは切り捨てなので、正確な値は丸めた値以上・次の桁未満。ライブの同時視聴者数がこの形で重なることは実際には無い。
  let unitA = 1;
  let restA = fa;
  while (restA > 0 && restA % 10 === 0 && unitA < 100_000_000) {
    restA /= 10;
    unitA *= 10;
  }
  return unitA >= 1000 && fb > fa && fb - fa < unitA;
}

/** @param {any} signals */
export function classifyYtWatchContentKind(signals) {
  const s = signals && typeof signals === 'object' ? signals : {};
  if (s.isLive === false && s.isLiveContent === false) return 'video';
  if (s.isLive === true) return 'live';
  if (s.hasLiveChatReplay === true) return 'live_replay';
  // 公式が「いまは配信ではない」と出しているときは、取り違えた同時視聴の数や残ったチャット枠で live にしない
  if (s.hasLiveChat === true && s.isLive !== false) return 'live';
  // v0.1.2241: 公式が「この動画はライブ配信ではない」(isLiveContent=false)と出していれば、同時視聴の欄に数が入っていても通常動画。
  //   ライブ・ライブのアーカイブは isLiveContent=true なので、この行はライブの判定を変えない。
  if (s.isLiveContent === false && s.isLive !== true && s.hasLiveChat !== true) return 'video';
  const viewCount = typeof s.viewCount === 'number' && Number.isFinite(s.viewCount) ? s.viewCount : null;
  const concurrentIsViewCount = viewCount != null && concurrentViewersIsViewCountLeak(s.concurrentViewers, viewCount);
  if (s.isLive !== true && viewCount != null && (s.concurrentViewers == null || concurrentIsViewCount) && s.hasLiveChatReplay !== true) {
    if (s.isLiveContent === true) return 'live_replay';
    return 'video';
  }
  if (
    s.isLive !== false &&
    !concurrentIsViewCount &&
    typeof s.concurrentViewers === 'number' &&
    Number.isFinite(s.concurrentViewers) &&
    s.concurrentViewers >= 0
  ) {
    return 'live';
  }
  const items = Number(s.existingItemCount);
  if (Number.isFinite(items) && items > 0) {
    return s.isLive === false && s.isLiveContent === false ? 'video' : 'live_replay';
  }
  if (s.isLiveContent === true && s.isLive === false) return 'live_replay';
  if (s.isLive === false && s.isLiveContent === false) return 'video';
  if (s.isLiveContent === false && s.isLive !== true) return 'video';
  try {
    const path = new URL(String(s.url || ''), 'https://www.youtube.com').pathname;
    if (/^\/shorts\//.test(path) && s.isLive !== true && s.hasLiveChat !== true) {
      if (s.isLiveContent === true) return 'unknown';
      return 'video';
    }
  } catch {
    /* URL が取れなくても他の印で決める */
  }
  return 'unknown';
}

/**
 * 視聴ページの通常コメント欄(ytd-comments)を動画カードの材料として読むか。
 *   いま配信中(isLive === true)は読まない(ライブ会場を変えない)。
 *   通常動画と、チャットリプレイ付きのアーカイブ(live_replay)は読む。
 * @param {unknown} contentKind
 * @param {unknown} isLive
 * @returns {boolean}
 */
export function ytShouldCollectWatchPageComments(contentKind, isLive) {
  if (isLive === true) return false;
  const kind = String(contentKind || '').trim();
  return kind === 'video' || kind === 'live_replay';
}

/**
 * @typedef {{ channelId: string, handle: string, name: string, amount: number | null, currency: string, avatarUrl?: string, commentId?: string, commentCount?: number, creatorHeart?: boolean, creatorReply?: boolean, pending?: boolean, postedAtMs?: number | null, pageAgeMs?: number | null, verified?: boolean }} YtVideoCommentAuthor
 */

/**
 * @param {any} node
 * @returns {string}
 */
function channelIdFromEndpoint(node) {
  const browse =
    node?.authorEndpoint?.browseEndpoint?.browseId ||
    node?.authorExternalChannelId ||
    node?.channelId ||
    node?.authorName?.browseEndpoint?.browseId ||
    '';
  return isYtChannelId(browse) ? browse : '';
}

/**
 * スーパーサンクス等の金額。形が違えば null（数字は作らない）。
 * @param {any} node
 * @returns {{ amount: number, currency: string } | null}
 */
export function parseYtPaidCommentAmount(node) {
  if (!node || typeof node !== 'object') return null;
  const rawText =
    ytTextFromRunsOrSimple(node.superThanksAmount) ||
    ytTextFromRunsOrSimple(node.purchaseAmount) ||
    ytTextFromRunsOrSimple(node.paidCommentChip?.pdgCommentChipRenderer?.chipText) ||
    (typeof node.amount === 'number' || typeof node.amount === 'string' ? String(node.amount) : '') ||
    ytTextFromRunsOrSimple(node.amount) ||
    '';
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    const cur = String(node.currency || node.amountCurrency || '').trim().toUpperCase();
    const n = Number(node.amountValue ?? node.purchaseAmountValue);
    if (cur && Number.isFinite(n) && n > 0) return { amount: n, currency: cur };
    return null;
  }
  // 記号の読み方はライブチャットと同じ表(parsePurchaseAmount)にそろえる。
  //   以前はここだけ ¥ $ € £ しか知らず、NT$・HK$・CA$・A$・R$・₩・₹ などのスーパーサンクスが消えていた
  const parsed = parsePurchaseAmount(text);
  if (parsed.currency && parsed.amount > 0) return parsed;
  // 数字だけ(「500」)で、通貨は別の欄にあるとき
  const cur = String(node.currency || '').trim().toUpperCase();
  const n = /^\d[\d.,\s\u202f]*$/.test(text) ? localeAmountNumber(text, cur) : Number.NaN;
  if (cur && Number.isFinite(n) && n > 0) return { amount: n, currency: cur };
  return null;
}

/**
 * v0.1.2252: ページのデータ(innertube と同じ形)から読んだ投稿者を正にして、DOM で読んだ投稿者で補う。
 *   同じ人(@ハンドル・名前・UC… が一致)は DOM の行に UC… と顔を足す(DOM の返信数・ハート等はそのまま)。
 *   DOM にしかいない人・ページのデータにしかいない人はどちらも残す。
 * @param {YtVideoCommentAuthor[]} fromPage
 * @param {YtVideoCommentAuthor[]} fromDom
 * @param {number} [limit]
 * @returns {YtVideoCommentAuthor[]}
 */
export function mergeYtVideoCommentAuthors(fromPage, fromDom, limit = 80) {
  const page = Array.isArray(fromPage) ? fromPage : [];
  const dom = Array.isArray(fromDom) ? fromDom : [];
  if (!page.length) return dom;
  /** @param {YtVideoCommentAuthor} a */
  const keys = (a) => [a.channelId, a.handle, a.name && `name:${a.name}`].filter(Boolean).map(String);
  /** @type {Map<string, YtVideoCommentAuthor>} */
  const pageBy = new Map();
  // v0.1.2319: ページ側の一覧に同じ人が2回いる(ためたコメントの投稿者 + ページのデータの投稿者)と、2人として残り、
  //   横の欄で1人 2 件・「記録」が倍になっていた。同じ人は先の1人だけにする(件数は先の値=ためたコメントの数のまま)
  const dup = new Set();
  for (const a of page) {
    const hit = keys(a).map((k) => pageBy.get(k)).find(Boolean);
    const who = hit && hit !== a ? hit : a;
    if (who !== a) dup.add(a);
    for (const k of keys(a)) if (!pageBy.has(k)) pageBy.set(k, who);
  }
  const used = new Set(dup);
  /** @type {YtVideoCommentAuthor[]} */
  const out = [];
  for (const d of dom) {
    const hit = keys(d).map((k) => pageBy.get(k)).find(Boolean);
    if (hit) {
      used.add(hit);
      out.push({
        ...d,
        channelId: d.channelId || hit.channelId,
        handle: d.handle || hit.handle,
        ...(d.avatarUrl || hit.avatarUrl ? { avatarUrl: d.avatarUrl || hit.avatarUrl } : {}),
        ...(d.verified || hit.verified ? { verified: true } : {}),
        ...(d.postedAtMs || hit.postedAtMs ? { postedAtMs: d.postedAtMs || hit.postedAtMs } : {}),
        ...(d.pageAgeMs != null || hit.pageAgeMs != null ? { pageAgeMs: d.pageAgeMs != null ? d.pageAgeMs : hit.pageAgeMs } : {}),
      });
    } else out.push(d);
  }
  for (const a of page) if (!used.has(a)) out.push(a);
  // v0.1.2273: 並べ替えない。画面のコメント欄の順(評価順など)を残す。ページにだけいる人は後ろ。
  return out.slice(0, Math.max(1, limit));
}

/**
 * innertube 木から動画コメントの投稿者を集める（本文は返さない）。
 * @param {any} data
 * @param {{ limit?: number, nowMs?: number }} [opts]
 * @returns {YtVideoCommentAuthor[]}
 */
export function ytVideoCommentAuthorsFromInnertube(data, opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) ? Math.max(1, Math.floor(Number(opts.limit))) : 80;
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
  /** @type {YtVideoCommentAuthor[]} */
  const out = [];
  const seen = new Set();
  /** @type {{ n: number }} */
  const budget = { n: 0 };
  walkComments(data, out, seen, budget, 0, limit, nowMs);
  // v0.1.2273: 木を歩いた順(ページのデータに出ている順)のまま。新しい順には並べない。
  return out;
}

/**
 * @param {any} node
 * @param {YtVideoCommentAuthor[]} out
 * @param {Set<string>} seen
 * @param {{ n: number }} budget
 * @param {number} depth
 * @param {number} limit
 * @param {number} nowMs
 */
function walkComments(node, out, seen, budget, depth, limit, nowMs) {
  if (!node || typeof node !== 'object' || depth > 40 || budget.n > MAX_NODES || out.length >= limit) return;
  budget.n += 1;
  const entity = node.commentEntityPayload;
  if (entity && typeof entity === 'object') {
    takeCommentEntityAuthor(entity, out, seen, nowMs);
  }
  const renderer =
    node.commentRenderer ||
    node.commentViewModel ||
    (node.authorText || node.authorExternalChannelId ? node : null);
  if (renderer && typeof renderer === 'object' && (renderer.authorText || renderer.authorExternalChannelId || renderer.authorName)) {
    const channelId = channelIdFromEndpoint(renderer);
    const name = ytTextFromRunsOrSimple(renderer.authorText) || ytTextFromRunsOrSimple(renderer.authorName) || '';
    const handle = String(renderer.authorEndpoint?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\//, '');
    const paid = parseYtPaidCommentAmount(renderer) || parseYtPaidCommentAmount(node.paidCommentChip);
    const key = channelId || (name ? `name:${name}` : '');
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push({
        channelId,
        handle: handle.startsWith('@') ? handle : '',
        name: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        amount: paid ? paid.amount : null,
        currency: paid ? paid.currency : '',
      });
    }
  }
  const vals = Array.isArray(node) ? node : Object.values(node);
  for (const v of vals) {
    if (!v || typeof v !== 'object') continue;
    walkComments(v, out, seen, budget, depth + 1, limit, nowMs);
    if (out.length >= limit) return;
  }
}

/**
 * 2026 年の公開 next 応答は commentRenderer ではなく commentEntityPayload で来る。
 * 本文は返さない。同じ人は新しい投稿時刻を残す。
 * @param {any} entity
 * @param {YtVideoCommentAuthor[]} out
 * @param {Set<string>} seen
 * @param {number} nowMs
 */
function takeCommentEntityAuthor(entity, out, seen, nowMs) {
  const author = entity && typeof entity === 'object' ? entity.author || {} : {};
  const props = entity && typeof entity === 'object' ? entity.properties || {} : {};
  const channelId = isYtChannelId(author.channelId) ? String(author.channelId) : '';
  const display = String(author.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const fromUrl = String(author.channelCommand?.innertubeCommand?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\//, '');
  const handle = display.startsWith('@') ? display : (fromUrl.startsWith('@') ? fromUrl : '');
  const key = channelId || (display ? `name:${display}` : '');
  if (!key) return;
  const avatarUrl = String(author.avatarThumbnailUrl || '').trim();
  const postedAtMs = parseYtCommentPublishedAtMs(props.publishedTime, nowMs);
  const pageAgeMs = parseYtCommentAgeMs(props.publishedTime);
  if (seen.has(key)) {
    const prev = out.find((row) => (row.channelId && row.channelId === channelId) || (!channelId && `name:${row.name}` === key));
    if (prev) {
      if (avatarUrl && !prev.avatarUrl) prev.avatarUrl = avatarUrl;
      if (postedAtMs && (!prev.postedAtMs || postedAtMs > prev.postedAtMs)) prev.postedAtMs = postedAtMs;
      if (pageAgeMs != null && (prev.pageAgeMs == null || pageAgeMs < prev.pageAgeMs)) prev.pageAgeMs = pageAgeMs;
    }
    return;
  }
  seen.add(key);
  out.push({
    channelId,
    handle: handle.startsWith('@') ? handle : '',
    name: display,
    amount: null,
    currency: '',
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(props.commentId ? { commentId: String(props.commentId) } : {}),
    ...(postedAtMs ? { postedAtMs } : {}),
    ...(pageAgeMs != null ? { pageAgeMs } : {}),
  });
}


/**
 * YouTube の公開コメント ID は、返信だと「親ID.続き」。
 * @param {unknown} commentId
 * @returns {string}
 */
export function parentYtCommentId(commentId) {
  const s = String(commentId || '').trim();
  const i = s.lastIndexOf('.');
  return i > 0 ? s.slice(0, i) : '';
}

/**
 * innertube 木から、投稿者だけでなく返信（replyLevel / isCreator / parentId）も含めて集める。
 * 本文は返さない。
 * @param {any} data
 * @param {{ nowMs?: number, limit?: number }} [opts]
 * @returns {{ commentId: string, parentId: string, channelId: string, name: string, handle: string, avatarUrl: string, isCreator: boolean, replyLevel: number, postedAtMs: number | null }[]}
 */
export function ytVideoCommentsFromInnertube(data, opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) ? Math.max(1, Math.floor(Number(opts.limit))) : 200;
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
  /** @type {any[]} */
  const out = [];
  /** @type {{ n: number }} */
  const budget = { n: 0 };
  walkCommentRecords(data, out, budget, 0, limit, nowMs);
  return out;
}

/**
 * @param {any} node
 * @param {any[]} out
 * @param {{ n: number }} budget
 * @param {number} depth
 * @param {number} limit
 * @param {number} nowMs
 */
function walkCommentRecords(node, out, budget, depth, limit, nowMs) {
  if (!node || typeof node !== 'object' || depth > 40 || budget.n > MAX_NODES || out.length >= limit) return;
  budget.n += 1;
  if (node.commentEntityPayload && typeof node.commentEntityPayload === 'object') {
    const rec = commentRecordFromEntity(node.commentEntityPayload, nowMs);
    if (rec && rec.commentId) out.push(rec);
  }
  const vals = Array.isArray(node) ? node : Object.values(node);
  for (const v of vals) {
    if (!v || typeof v !== 'object') continue;
    walkCommentRecords(v, out, budget, depth + 1, limit, nowMs);
    if (out.length >= limit) return;
  }
}

/** @param {any} entity @param {number} nowMs */
function commentRecordFromEntity(entity, nowMs) {
  const author = entity && typeof entity === 'object' ? entity.author || {} : {};
  const props = entity && typeof entity === 'object' ? entity.properties || {} : {};
  const commentId = String(props.commentId || '').trim();
  const display = String(author.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const fromUrl = String(author.channelCommand?.innertubeCommand?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\//, '');
  const handle = display.startsWith('@') ? display : (fromUrl.startsWith('@') ? fromUrl : '');
  const replyLevel = Number(props.replyLevel);
  return {
    commentId,
    parentId: parentYtCommentId(commentId),
    channelId: isYtChannelId(author.channelId) ? String(author.channelId) : '',
    name: display,
    handle: handle.startsWith('@') ? handle : '',
    avatarUrl: String(author.avatarThumbnailUrl || '').trim(),
    isCreator: author.isCreator === true,
    replyLevel: Number.isFinite(replyLevel) && replyLevel > 0 ? Math.floor(replyLevel) : (parentYtCommentId(commentId) ? 1 : 0),
    postedAtMs: parseYtCommentPublishedAtMs(props.publishedTime, nowMs),
    // v0.1.2263: 本文も同じ記録から(DOM から読む ytVideoCommentsFromDom と同じ形にそろえる)
    text: safeSlice(String(props.content?.content || '').replace(/\s+/g, ' ').trim(), 600),
  };
}

/**
 * 画面に見えているコメント欄から投稿者を読む。新しい Observer は使わず、呼んだ瞬間の DOM だけ。
 * @param {ParentNode | null | undefined} root
 * @param {{ limit?: number }} [opts]
 * @returns {YtVideoCommentAuthor[]}
 */

/** ページの世界(ytCommentPhotoTag.js)が、まだ空の顔の img の代わりに置く属性。チャット欄と同じ名前 */
export const YT_COMMENT_TAGGED_PHOTO_ATTR = 'data-nl-author-photo';

/**
 * コメントの投稿者の顔の URL。img の src → data-src → ページの世界が写した属性(v0.1.2247・遅延読み込みでまだ空の顔)。
 * @param {Element} el
 * @returns {string}
 */
function ytCommentAvatarUrlFromEl(el) {
  const img = queryDeep(el, '#author-thumbnail img, yt-img-shadow img, img#img, #author-photo img');
  const fromImg = String(
    (img && typeof img.getAttribute === 'function' && (img.getAttribute('src') || img.getAttribute('data-src')))
    || (img && /** @type {any} */ (img).src)
    || '',
  ).trim();
  if (/^https?:\/\//i.test(fromImg)) return fromImg;
  const tagged = queryDeep(el, `[${YT_COMMENT_TAGGED_PHOTO_ATTR}]`);
  const url = String(tagged?.getAttribute?.(YT_COMMENT_TAGGED_PHOTO_ATTR) || '').trim();
  return /^https:\/\//i.test(url) ? url : fromImg;
}

const QUERY_DEEP_CHILD_CAP = 12;

/**
 * 自分の shadow に加え、子の shadow を深さ 2・子 12 件まで見る。
 * コメント要素の中だけ。ページ全体は歩かない。
 * @param {ParentNode | Element | null | undefined} root
 * @param {string} sel
 * @param {number} [depth]
 * @returns {Element | null}
 */
function queryDeep(root, sel, depth = 2) {
  if (!root || depth < 0 || typeof root.querySelector !== 'function') return null;
  try {
    const hit = root.querySelector(sel);
    if (hit) return hit;
  } catch {
    /* セレクタが古い環境でも他の場所を見る */
  }
  const sr = /** @type {any} */ (root).shadowRoot;
  if (sr && typeof sr.querySelector === 'function') {
    try {
      const hit = sr.querySelector(sel);
      if (hit) return hit;
    } catch {
      /* shadow が読めなくても外の DOM は使う */
    }
    if (depth > 0) {
      const kids = /** @type {any} */ (sr).children;
      const n = Math.min(kids?.length || 0, QUERY_DEEP_CHILD_CAP);
      for (let i = 0; i < n; i += 1) {
        const hit = queryDeep(kids[i], sel, depth - 1);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/**
 * スレッドの器は light DOM にあり、中の view-model や #author-thumbnail は shadow にあることがある。
 * @param {ParentNode} root
 * @returns {Element[]}
 */
const YT_COMMENT_THREAD_SEL = 'ytd-comment-thread-renderer';
const YT_COMMENT_VM_SEL = 'ytd-comment-view-model, ytd-comment-renderer, yt-comment-view-model';
const YT_COMMENT_SCOPE_SEL = 'ytd-reel-video-renderer, ytd-engagement-panel-section-list-renderer, ytd-shorts, #shorts-container, #comments, ytd-comments';

/**
 * 1段の shadowRoot まで見て、sel に合う要素を集める(監視は増やさない。読むだけ)。
 * @param {ParentNode|null|undefined} root
 * @param {string} sel
 * @param {Element[]} out
 * @param {number} shadowLeft
 */
function collectQueryAll(root, sel, out, shadowLeft) {
  if (!root) return;
  if (typeof root.querySelectorAll === 'function') {
    try {
      const list = root.querySelectorAll(sel);
      for (let i = 0; i < list.length; i += 1) out.push(list[i]);
    } catch {
      /* 読めない selector は飛ばす */
    }
  }
  const sr = /** @type {any} */ (root).shadowRoot;
  if (sr && shadowLeft > 0) collectQueryAll(sr, sel, out, shadowLeft - 1);
}

/**
 * Shorts のコメントは reel や engagement の shadow の中にあることがある。
 * @param {ParentNode} root
 * @returns {Element[]}
 */
function ytCommentThreadRoots(root) {
  /** @type {Element[]} */
  const threads = [];
  collectQueryAll(root, YT_COMMENT_THREAD_SEL, threads, 1);
  if (typeof root.querySelectorAll === 'function') {
    /** @type {ArrayLike<Element>} */
    let scopes = [];
    try { scopes = root.querySelectorAll(YT_COMMENT_SCOPE_SEL); } catch { scopes = []; }
    for (let i = 0; i < scopes.length; i += 1) collectQueryAll(scopes[i], YT_COMMENT_THREAD_SEL, threads, 1);
  }
  return [...new Set(threads)];
}

/**
 * コメント欄の印。light DOM の querySelectorAll では見えない shadow のスレッドと本文の数。
 * ホストは 40 件まで。ページ全体は歩かない。
 * @param {ParentNode | null | undefined} root
 * @returns {string}
 */
export function ytCommentDomMark(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return '0|0';
  const threads = ytCommentThreadRoots(root);
  const hosts = threads.length ? threads : ytCommentHostElements(root);
  const cap = Math.min(hosts.length, 40);
  let texts = 0;
  for (let i = 0; i < cap; i += 1) {
    /** @type {Element[]} */
    const bodies = [];
    collectQueryAll(hosts[i], '#content-text', bodies, 2);
    for (let j = 0; j < bodies.length; j += 1) {
      if (String(bodies[j].textContent || '').trim()) texts += 1;
    }
  }
  return `${threads.length || hosts.length}|${texts}`;
}

/**
 * @param {ParentNode} root
 * @returns {Element[]}
 */
function ytCommentHostElements(root) {
  /** @type {Element[]} */
  const hosts = [];
  const threads = ytCommentThreadRoots(root);
  for (let i = 0; i < threads.length; i += 1) {
    const th = threads[i];
    const vm = queryDeep(th, YT_COMMENT_VM_SEL);
    hosts.push(/** @type {Element} */ (vm || th));
  }
  if (hosts.length) return hosts;
  /** @type {Element[]} */
  const loose = [];
  collectQueryAll(root, YT_COMMENT_VM_SEL, loose, 1);
  if (typeof root.querySelectorAll === 'function') {
    /** @type {ArrayLike<Element>} */
    let scopes = [];
    try { scopes = root.querySelectorAll(YT_COMMENT_SCOPE_SEL); } catch { scopes = []; }
    for (let i = 0; i < scopes.length; i += 1) collectQueryAll(scopes[i], YT_COMMENT_VM_SEL, loose, 1);
  }
  return [...new Set(loose)];
}

/**
 * コメントの「3 時間前」「2 days ago」などの「何単位前」を、ミリ秒の古さ(n × 単位)で返す。いまの時刻には依存しない。
 *   同じ表示(「2 週間前」)なら、いつ・どの経路で読んでも同じ値になる。並びだけに使う(記録の時刻には入れない)。
 *   「7 日前」と「1 週間前」は同じ古さ。読めなければ null。
 * @param {unknown} text
 * @returns {number | null}
 */
export function parseYtCommentAgeMs(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const m = s.match(/(\d+)\s*(秒|seconds?|分|minutes?|時間|hours?|日|days?|週間|週|weeks?|(?:か|ヵ|ヶ|ケ|カ)?月|months?|年|years?)\s*(前|ago)/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 0) return null;
  const unit = m[2].toLowerCase();
  let ms = 0;
  if (/秒|second/.test(unit)) ms = n * 1000;
  else if (/分|minute/.test(unit)) ms = n * 60_000;
  else if (/時間|hour/.test(unit)) ms = n * 3_600_000;
  else if (/週|week/.test(unit)) ms = n * 7 * 86_400_000;
  else if (/日|day/.test(unit)) ms = n * 86_400_000;
  else if (/月|month/.test(unit)) ms = n * 30 * 86_400_000;
  else if (/年|year/.test(unit)) ms = n * 365 * 86_400_000;
  else return null;
  return ms;
}

/**
 * コメントの「3 時間前」「2 days ago」などから、おおよその投稿時刻を出す。並び用であり、記録の正式な時刻ではない。
 *   (v0.1.2269: 記録・マーケHTMLに入る値の意味は変えない = いま − 古さ。同じ表示の人どうしの並びは、時刻ではなく
 *   parseYtCommentAgeMs の古さで決める)
 * @param {unknown} text
 * @param {number} [nowMs]
 * @returns {number | null}
 */
export function parseYtCommentPublishedAtMs(text, nowMs = Date.now()) {
  const ms = parseYtCommentAgeMs(text);
  if (ms == null) return null;
  const now = Number(nowMs);
  const base = Number.isFinite(now) && now > 0 ? now : Date.now();
  return Math.floor(base - ms);
}

/**
 * v0.1.2269: 投稿者の「新しい順」の比べ方。両方に表示の古さ(pageAgeMs)があれば、それだけで比べる(同じ表示は同点 = 呼び出し順のまま)。
 *   どちらかに無ければ、従来どおり推定の投稿時刻(postedAtMs)の新しい順。
 * @param {{ pageAgeMs?: number | null, postedAtMs?: number | null }} a
 * @param {{ pageAgeMs?: number | null, postedAtMs?: number | null }} b
 * @returns {number}
 */
export function compareYtAuthorNewest(a, b) {
  const ageA = a && a.pageAgeMs != null && Number.isFinite(Number(a.pageAgeMs)) ? Number(a.pageAgeMs) : null;
  const ageB = b && b.pageAgeMs != null && Number.isFinite(Number(b.pageAgeMs)) ? Number(b.pageAgeMs) : null;
  if (ageA != null && ageB != null) return ageA - ageB;
  return (Number(b?.postedAtMs) || 0) - (Number(a?.postedAtMs) || 0);
}

/**
 * v0.1.2265: コメントの行のリンク(/watch?v=<動画>&lc=)が、別の動画を指しているか。画面に前の動画の行が残っていても付けない。
 * @param {Element} el
 * @param {unknown} videoId
 */
function ytCommentRowIsOtherVideo(el, videoId) {
  const own = ytCommentRowVideoId(el);
  return !!videoId && !!own && own !== String(videoId);
}

/**
 * 投稿者のハート。今の YouTube はどのコメントにも空の #creator-heart の枠を置くので、枠の中に描かれたハートの部品があるときだけ。
 *   横の欄(ytVideoCommentAuthorsFromDom)とマーケHTML(ytVideoCommentThreadSnapshot.js)が同じものを使う。
 */
export const YT_CREATOR_HEART_SELECTOR = '#creator-heart ytd-creator-heart-renderer, ytd-creator-heart-renderer #creator-heart-button';

/**
 * @param {any} root
 * @param {{ limit?: number, nowMs?: number, videoId?: string, start?: number, budget?: number, progress?: { next?: number, done?: boolean }, into?: Map<string, any> }} [opts]
 *   start/budget を渡すと、その範囲のスレッドだけ読む。into を渡すと、続きの回でも同じ人の件数を足す。
 */
export function ytVideoCommentAuthorsFromDom(root, opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) ? Math.max(1, Math.floor(Number(opts.limit))) : 80;
  if (!root || typeof root.querySelectorAll !== 'function') {
    noteYtDomScanProgress(opts, 0, true);
    return [];
  }
  // v0.1.2269: 1回の読み取りの全行で「いま」を1つにそろえる(行ごとに Date.now() を読むと、単位の境目をまたいだ行だけ時刻がずれる)
  const nowMs = Number.isFinite(Number(opts.nowMs)) && Number(opts.nowMs) > 0 ? Number(opts.nowMs) : Date.now();
  /** @type {Map<string, YtVideoCommentAuthor>} */
  const byKey = opts.into instanceof Map ? opts.into : new Map();
  const threads = ytCommentHostElements(root);
  const { start, budget } = ytDomScanWindow(opts);
  let visited = 0;
  for (let i = start; i < threads.length; i += 1) {
    if (visited >= budget) break;
    visited += 1;
    const el = threads[i];
    if (!el) continue;
    if (ytCommentRowIsOtherVideo(el, opts.videoId)) continue;
    let channelId = '';
    let handle = '';
    let commentId = String(el.getAttribute?.('comment-id') || el.getAttribute?.('data-comment-id') || '').trim();
    /** @type {Element[]} */
    const links = [];
    if (typeof el.querySelectorAll === 'function') {
      try {
        const light = el.querySelectorAll('a[href]');
        for (let j = 0; j < light.length; j += 1) links.push(light[j]);
      } catch {
        /* 読めないときは shadow 側だけ */
      }
    }
    // 本文と同じく、作者リンクが view-model の shadow の中だけでも ID を落とさない。
    // 名前だけ残って id が空だと、横の欄は匿名1枚になり会場の席にならない。
    if (!links.length) collectQueryAll(el, 'a[href]', links, 2);
    for (let j = 0; j < links.length; j += 1) {
      const href = String(links[j].getAttribute?.('href') || '');
      if (!channelId) {
        const uc = href.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
        if (uc) channelId = uc[1];
      }
      if (!handle) {
        const h = href.match(/\/(@[^/?#]+)/);
        if (h) {
          try { handle = decodeURIComponent(h[1]); } catch { handle = h[1]; }
        }
      }
      if (!commentId) {
        const lc = href.match(/[?&]lc=([^&]+)/);
        if (lc) {
          try { commentId = decodeURIComponent(lc[1]); } catch { commentId = lc[1]; }
        }
      }
    }
    const nameEl = queryDeep(el, '#author-text, #author-text yt-formatted-string, a#author-text, #name, yt-attributed-string#name');
    const name = String(nameEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const paidEl = queryDeep(el, '[id*="super-thanks"], [class*="super-thanks"], [class*="superThanks"], #paid-comment-chip, .paid-comment-chip');
    const paid = parseYtPaidCommentAmount({ amount: String(paidEl?.textContent || '').trim() });
    const avatarUrl = ytCommentAvatarUrlFromEl(el);
    // v0.1.2263(Codex 監査): 空の #creator-heart の枠はハートではない。描かれたハートの部品があるときだけ。
    const creatorHeart = Boolean(queryDeep(el, YT_CREATOR_HEART_SELECTOR));
    // 投稿者の返信は、返信の中の投稿者の印(creator 属性・channel-owner)だけ。ふつうの作者バッジ(アーティストなど)では返信扱いにしない。
    const replyHost = typeof el.closest === 'function' && !el.closest('ytd-comment-replies-renderer')
      ? (el.closest('ytd-comment-thread-renderer') || el) : null;
    const creatorReply = Boolean(replyHost && queryDeep(replyHost, 'ytd-comment-replies-renderer ytd-author-comment-badge-renderer[creator], ytd-comment-replies-renderer .channel-owner'));
    const pending = !creatorHeart && !creatorReply;
    const publishedEl = queryDeep(el, '#published-time-text, #published-time-text a, .published-time-text, yt-formatted-string#published-time-text');
    const publishedText = String(publishedEl?.getAttribute?.('aria-label') || publishedEl?.getAttribute?.('title') || publishedEl?.textContent || '').trim();
    const postedAtMs = parseYtCommentPublishedAtMs(publishedText, nowMs);
    const pageAgeMs = parseYtCommentAgeMs(publishedText);
    const verified = ytCommentAuthorMark(el) === 'verified';
    const key = channelId || handle || (name ? `name:${name}` : '');
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        channelId,
        handle,
        name,
        amount: paid ? paid.amount : null,
        currency: paid ? paid.currency : '',
        avatarUrl,
        commentId: pending ? commentId : (commentId || ''),
        commentCount: 1,
        creatorHeart,
        creatorReply,
        pending,
        postedAtMs,
        pageAgeMs,
        ...(verified ? { verified: true } : {}),
      });
    } else {
      if (verified) prev.verified = true;
      prev.commentCount = (Number(prev.commentCount) || 1) + 1;
      if (paid && (!prev.amount || paid.amount > prev.amount)) {
        prev.amount = paid.amount;
        prev.currency = paid.currency;
      }
      if (avatarUrl && !prev.avatarUrl) prev.avatarUrl = avatarUrl;
      prev.creatorHeart = prev.creatorHeart || creatorHeart;
      prev.creatorReply = prev.creatorReply || creatorReply;
      if (pending && !prev.pending) {
        prev.pending = true;
        if (commentId) prev.commentId = commentId;
      } else if (pending) {
        prev.pending = true;
        if (commentId && !prev.commentId) prev.commentId = commentId;
      }
      if (!pending && !prev.pending && commentId && !prev.commentId) prev.commentId = commentId;
      if (postedAtMs && (!prev.postedAtMs || postedAtMs > prev.postedAtMs)) prev.postedAtMs = postedAtMs;
      if (pageAgeMs != null && (prev.pageAgeMs == null || pageAgeMs < prev.pageAgeMs)) prev.pageAgeMs = pageAgeMs;
    }
    if (byKey.size >= limit && !prev) break;
  }
  const next = Math.min(threads.length, start + visited);
  noteYtDomScanProgress(opts, next, next >= threads.length || byKey.size >= limit);
  const rows = [...byKey.values()];
  // v0.1.2273: 画面に出ている順(Map に入れた順)のまま。新しい順には並べない。
  return rows;
}

/**
 * 画面に既に描かれているコメントから、返信（replyLevel / isCreator / parentId）も含めて集める。
 * v0.1.2263: 横の欄でその人が書いたことを見られるよう、本文(上限 YT_COMMENT_TEXT_MAX 字)といいね・ハートなども返す
 *   (このPCの中だけ・ytCommentExtrasFromViewModel)。新しい通信はしない。
 * 投稿者の印は .channel-owner か、ytd-author-comment-badge-renderer の creator 属性。
 * アーティストなどのバッジだけでは投稿者にしない。
 * @param {ParentNode | null | undefined} root
 * @param {{ nowMs?: number, limit?: number, videoId?: string, start?: number, budget?: number, progress?: { next?: number, done?: boolean } }} [opts]
 *   start/budget を渡すと、その範囲のスレッドだけ読む。progress.done が偽のあいだ、次の start から続きを読める。
 * @returns {{ commentId: string, parentId: string, channelId: string, name: string, handle: string, avatarUrl: string, isCreator: boolean, replyLevel: number, postedAtMs: number | null }[]}
 */
export function ytVideoCommentsFromDom(root, opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) ? Math.max(1, Math.floor(Number(opts.limit))) : 200;
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
  if (!root || typeof root.querySelectorAll !== 'function') {
    noteYtDomScanProgress(opts, 0, true);
    return [];
  }
  /** @type {{ commentId: string, parentId: string, channelId: string, name: string, handle: string, avatarUrl: string, isCreator: boolean, replyLevel: number, postedAtMs: number | null }[]} */
  const out = [];
  const threads = ytCommentThreadRoots(root);
  const useThreads = threads.length > 0;
  /** @type {any} */
  const hosts = useThreads ? threads : [];
  if (!useThreads) {
    const loose = ytCommentHostElements(root);
    for (let i = 0; i < loose.length; i += 1) hosts.push(loose[i]);
  }
  const { start, budget } = ytDomScanWindow(opts);
  let visited = 0;
  for (let i = start; i < hosts.length; i += 1) {
    if (visited >= budget) break;
    visited += 1;
    const th = hosts[i];
    /** @type {Element[]} */
    const rawVms = [];
    collectQueryAll(th, YT_COMMENT_VM_SEL, rawVms, 2);
    if (!rawVms.length) {
      const one = queryDeep(th, YT_COMMENT_VM_SEL);
      if (one) rawVms.push(one);
    }
    /** 未閉じの返信ブロックで、後続スレッドまで巻き込まれないようにする */
    const list = [];
    const source = rawVms.length ? rawVms : [th];
    for (let k = 0; k < source.length; k += 1) {
      const vm = source[k];
      if (!vm) continue;
      if (typeof vm.closest === 'function') {
        const owner = vm.closest('ytd-comment-thread-renderer');
        if (owner && owner !== th) continue;
      }
      list.push(vm);
    }
    if (!list.length) list.push(th);
    let topId = '';
    for (let j = 0; j < list.length; j += 1) {
      const el = list[j];
      if (!el) continue;
      const inReplies = typeof el.closest === 'function' && !!el.closest('ytd-comment-replies-renderer')
        && (!el.closest('ytd-comment-thread-renderer') || el.closest('ytd-comment-thread-renderer') === th);
      if (ytCommentRowIsOtherVideo(el, opts.videoId)) continue;
      const rec = ytCommentRecordFromViewModel(el, { nowMs, replyLevel: inReplies ? 1 : 0, parentId: inReplies ? topId : '' });
      if (!rec) continue;
      if (!inReplies && rec.commentId) topId = rec.commentId;
      if (inReplies && !rec.parentId && topId) rec.parentId = topId;
      out.push(rec);
      if (out.length >= limit) {
        noteYtDomScanProgress(opts, i + 1, true);
        return out;
      }
    }
  }
  const next = Math.min(hosts.length, start + visited);
  noteYtDomScanProgress(opts, next, next >= hosts.length);
  return out;
}

/**
 * @param {Element} el
 * @param {{ nowMs?: number, replyLevel?: number, parentId?: string }} [opts]
 */
function ytCommentRecordFromViewModel(el, opts = {}) {
  let channelId = '';
  let handle = '';
  let commentId = String(el.getAttribute?.('comment-id') || el.getAttribute?.('data-comment-id') || '').trim();
  if (!commentId) {
    const pubLink = queryDeep(el, '#published-time-text a[href], a#published-time-text[href]');
    const pubHref = String(pubLink?.getAttribute?.('href') || '');
    const lc = pubHref.match(/[?&]lc=([^&]+)/);
    if (lc) {
      try { commentId = decodeURIComponent(lc[1]); } catch { commentId = lc[1]; }
    }
  }
  /** @type {Element[]} */
  const links = [];
  if (typeof el.querySelectorAll === 'function') {
    try {
      const light = el.querySelectorAll('a[href]');
      for (let j = 0; j < light.length; j += 1) links.push(light[j]);
    } catch {
      /* 読めないときは shadow 側だけ */
    }
  }
  if (!links.length) collectQueryAll(el, 'a[href]', links, 2);
  for (let j = 0; j < links.length; j += 1) {
    const href = String(links[j].getAttribute?.('href') || '');
    if (!channelId) {
      const uc = href.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
      if (uc) channelId = uc[1];
    }
    if (!handle) {
      const h = href.match(/\/(@[^/?#]+)/);
      if (h) {
        try { handle = decodeURIComponent(h[1]); } catch { handle = h[1]; }
      }
    }
    if (!commentId) {
      const lc = href.match(/[?&]lc=([^&]+)/);
      if (lc) {
        try { commentId = decodeURIComponent(lc[1]); } catch { commentId = lc[1]; }
      }
    }
  }
  const nameEl = queryDeep(el, '#author-text, #author-text yt-formatted-string, a#author-text, #name, yt-attributed-string#name, ytd-channel-name #text');
  let name = String(nameEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name || /^@/.test(name)) {
    const aria = el.querySelector?.('#author-thumbnail-button')?.getAttribute?.('aria-label');
    const fromAria = String(aria || '').replace(/\s+/g, ' ').trim();
    if (fromAria) name = fromAria;
  }
  name = videoPersonName(name, handle).slice(0, 80);
  const avatarUrl = ytCommentAvatarUrlFromEl(el);
  const isCreator = Boolean(
    queryDeep(el, '.channel-owner, [class*="channel-owner"]')
    || queryDeep(el, 'ytd-author-comment-badge-renderer[creator]'),
  );
  const publishedEl = queryDeep(el, '#published-time-text, #published-time-text a, .published-time-text, yt-formatted-string#published-time-text');
  const publishedText = String(publishedEl?.getAttribute?.('aria-label') || publishedEl?.getAttribute?.('title') || publishedEl?.textContent || '').trim();
  const postedAtMs = parseYtCommentPublishedAtMs(publishedText, opts.nowMs);
  const mark = ytCommentAuthorMark(el);
  const replyLevel = Number(opts.replyLevel) > 0 ? 1 : 0;
  let parentId = String(opts.parentId || '').trim();
  if (replyLevel > 0 && !parentId) parentId = parentYtCommentId(commentId);
  if (!commentId && !channelId && !handle && !name) return null;
  return {
    commentId,
    parentId,
    channelId,
    id: channelId || handle || (name ? `name:${name}` : ''),
    name,
    handle,
    avatarUrl,
    isCreator,
    ...(mark === 'verified' ? { verified: true } : mark === 'artist' ? { artist: true } : {}),
    replyLevel,
    postedAtMs,
    ...ytCommentExtrasFromViewModel(el, publishedText),
  };
}

/**
 * 2026-12-09: 名前の横の印。投稿者の灰色の札の中の丸いチェック(実ページ kKl0E22tU78 の ytd-author-comment-badge-renderer #icon)か、
 *   ふつうの人の名前のバッジ(ytd-badge-supported-renderer の aria-label「確認済み」/「公式アーティスト チャンネル」)。無ければ ''。
 * @param {Element} el
 * @returns {'' | 'verified' | 'artist'}
 */
export function ytCommentAuthorMark(el) {
  const badge = queryDeep(el, 'ytd-channel-name ytd-badge-supported-renderer:not([hidden]) [aria-label], #header-author ytd-badge-supported-renderer:not([hidden]) [aria-label]');
  const label = String(badge?.getAttribute?.('aria-label') || '');
  if (/アーティスト|artist/i.test(label)) return 'artist';
  if (/確認済み|verified/i.test(label)) return 'verified';
  // 投稿者の札の中の印: 丸いチェック(M12 1C… の円)だけを確認済みにする(ほかの形は推測しない)
  const d = String(queryDeep(el, 'ytd-author-comment-badge-renderer #icon path')?.getAttribute?.('d') || '');
  return /^M12 1C/.test(d) ? 'verified' : '';
}

/**
 * v0.1.2269: たたまれた(まだ読めていない)返信の数。画面の「N 件の返信」(各スレッドの先頭の replyCount)から、
 *   そのスレッドで読めた返信(replyLevel 1)の数を引いた合計。読めた返信のほうが多いスレッドは 0 とみなす。
 *   行はページの並び(先頭 → その返信たち → 次の先頭)のまま渡す。通信も DOM の再走査もしない純粋関数。
 * @param {readonly any[] | null | undefined} comments ytVideoCommentsFromDom の行
 * @returns {number}
 */
export function ytUnreadReplyCount(comments) {
  if (!Array.isArray(comments)) return 0;
  /** @type {{ label: string, loadedReplies: number }[]} */
  const threads = [];
  for (const c of comments) {
    if (!c || typeof c !== 'object') continue;
    if (Number(c.replyLevel) > 0) {
      if (threads.length) threads[threads.length - 1].loadedReplies += 1;
      continue;
    }
    const n = Math.floor(Number(c.replyCount));
    threads.push({ label: Number.isFinite(n) && n > 0 ? `${n} 件の返信` : '', loadedReplies: 0 });
  }
  return countUnreadReplies(threads);
}

/** 本文の長さの上限(横の欄に出す分・保存の大きさを抑える) */
export const YT_COMMENT_TEXT_MAX = 600;

/**
 * v0.1.2263: 画面に描かれている1件のコメントから、横の欄の「詳しく」に出す項目を読む。新しい通信・Observer はしない。
 *   無い項目は返さない(作らない)。いいねの数は画面の表示のまま(「1.1万」)と、読み上げ用の文から取れた正確な数。
 *   セレクタの根拠: 2026-11-27 未ログインの実ページ(kKl0E22tU78)の ytd-comment-view-model。
 * @param {Element} el
 * @param {string} publishedText
 */
export function ytCommentExtrasFromViewModel(el, publishedText) {
  /** @type {Record<string, any>} */
  const out = {};
  try {
    const body = queryDeep(el, '#content-text');
    const message = body ? messageFromCommentBody(body) : null;
    const text = message ? message.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : '';
    if (text) out.text = safeSlice(text, YT_COMMENT_TEXT_MAX);
    if (message?.emotes.length) out.emotes = message.emotes;
    const timeText = String(publishedText || '').replace(/\s+/g, ' ').trim();
    if (timeText) out.timeText = timeText.replace(/\s*[（(](?:編集済み|edited)[）)]\s*/i, '').trim();
    if (/編集済み|edited/i.test(timeText)) out.edited = true;
    const likeText = String(queryDeep(el, '#vote-count-middle')?.textContent || '').replace(/\s+/g, ' ').trim();
    if (likeText && /\d/.test(likeText)) out.likes = likeText;
    const likeLabel = String(queryDeep(el, '#like-button button[aria-label]')?.getAttribute?.('aria-label') || '');
    const exact = likeLabel.match(/([\d,]+)\s*人/) || likeLabel.match(/([\d,]+)\s*other/i);
    if (exact) {
      const n = Number(exact[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 0) out.likeCount = n;
    }
    if (queryDeep(el, '#creator-heart ytd-creator-heart-renderer')) out.heart = true;
    if (el.hasAttribute?.('pinned') || String(queryDeep(el, '#pinned-comment-badge')?.textContent || '').trim()) out.pinned = true;
    const sponsor = queryDeep(el, '#sponsor-comment-badge img[alt], #sponsor-comment-badge [aria-label]');
    const member = String(sponsor?.getAttribute?.('alt') || sponsor?.getAttribute?.('aria-label') || '').replace(/\s+/g, ' ').trim();
    if (member) out.member = member.slice(0, 60);
    const badge = queryDeep(el, '#header-author ytd-badge-supported-renderer:not([hidden]) [aria-label], #header-author .badge[aria-label]');
    const badgeLabel = String(badge?.getAttribute?.('aria-label') || '').trim();
    if (badgeLabel) out.badge = badgeLabel.slice(0, 40);
    const chip = queryDeep(el, '#paid-comment-chip:not([hidden]) #comment-chip-price');
    const paid = String(chip?.textContent || '').replace(/\s+/g, ' ').trim();
    if (paid) out.paid = paid.slice(0, 30);
    /** @type {ArrayLike<Element>} */
    const tLinks = body && body.querySelectorAll ? body.querySelectorAll('a[href*="t="]') : [];
    const marks = [];
    for (let i = 0; i < tLinks.length && marks.length < 5; i += 1) {
      const t = String(tLinks[i].textContent || '').trim();
      if (/^\d{1,2}(?::\d{2}){1,2}$/.test(t)) marks.push(t);
    }
    if (marks.length) out.timeMarks = marks;
    // 返信の数(「54 件の返信」)。スレッドの先頭のコメントだけ(返信の中には無い)
    const thread = typeof el.closest === 'function' ? el.closest('ytd-comment-thread-renderer') : null;
    if (thread && !(typeof el.closest === 'function' && el.closest('ytd-comment-replies-renderer'))) {
      const more = thread.querySelector?.('ytd-comment-replies-renderer #more-replies button[aria-label], ytd-comment-replies-renderer #more-replies [aria-label]');
      const label = String(more?.getAttribute?.('aria-label') || more?.textContent || '');
      // v0.1.2269: 「1.2万 件の返信」「1.2K replies」「View reply」も読む(ytReplyCount.js)
      const n = parseYtReplyCountLabel(label);
      if (n != null && n > 0) out.replyCount = n;
    }
  } catch {
    /* 読めない項目は出さない */
  }
  return out;
}

/**
 * 本文の文字。絵文字の画像は alt の文字にする(画面に出ている文字のまま)。
 * @param {Element} node
 */
function messageFromCommentBody(node) {
  /** @type {import('./ytChatEmote.js').YtMessagePart[]} */
  const parts = [];
  let size = 0;
  const add = (/** @type {import('./ytChatEmote.js').YtMessagePart} */ p) => { parts.push(p); size += p.text.length; };
  /** @param {any} n @param {number} depth */
  const walk = (n, depth) => {
    if (!n || depth > 30 || size > YT_COMMENT_TEXT_MAX * 2) return;
    if (n.nodeType === 3) {
      add({ text: String(n.nodeValue || '') });
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = String(n.tagName || '').toLowerCase();
    if (tag === 'img') {
      add(ytPartFromCommentImg(n));
      return;
    }
    if (tag === 'br') {
      add({ text: '\n' });
      return;
    }
    const kids = n.childNodes || [];
    for (let i = 0; i < kids.length; i += 1) walk(kids[i], depth + 1);
  };
  walk(node, 0);
  return joinYtMessage(parts);
}

/**
 * 画面の「N 件のコメント」から数を取る。読み込まれた範囲の見出しであり、記録の件数ではない。
 * @param {ParentNode | null | undefined} root
 * @returns {number | null}
 */
export function ytCommentCountFromDom(root) {
  if (!root || typeof root.querySelector !== 'function') return null;
  /** @type {ArrayLike<Element>} */
  const els = root.querySelectorAll
    ? root.querySelectorAll(
        'ytd-comments-header-renderer #count, ytd-comments-header-renderer #title, ytd-comments-header-renderer, #comments #count, #comments #title, #leading-section',
      )
    : [];
  for (let i = 0; i < els.length; i += 1) {
    const text = String(els[i]?.textContent || '').replace(/\s+/g, ' ').trim();
    const m = text.match(COMMENT_HEADER_JA_RE) || text.match(/([0-9][0-9,]*)\s*Comments/i);
    if (!m) continue;
    const n = parseJaCompoundCount(m[1])?.value ?? Number(String(m[1]).replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0 && n <= 50_000_000) return Math.floor(n);
  }
  return ytShortsCommentCountFromDom(root);
}

const YT_SHORTS_OVERLAY_SCOPE_SEL = [
  'ytd-reel-player-overlay-renderer',
  'ytd-reel-video-renderer[is-active]',
  'ytd-shorts',
  '#shorts-container',
  '#shorts-inner-container',
  'yt-reel-action-button-view-model',
].join(', ');

const YT_SHORTS_COMMENT_BUTTON_SEL = [
  'ytd-reel-player-overlay-renderer #comments-button',
  'ytd-reel-video-renderer[is-active] #comments-button',
  'ytd-shorts #comments-button',
  '#shorts-container #comments-button',
  '#shorts-inner-container #comments-button',
  'ytd-reel-player-overlay-renderer button[aria-label]',
  'ytd-reel-video-renderer[is-active] button[aria-label]',
  'ytd-shorts button[aria-label]',
  '#shorts-container button[aria-label]',
  '#shorts-inner-container button[aria-label]',
  'yt-reel-action-button-view-model button[aria-label]',
  'ytd-reel-player-overlay-renderer [role="button"][aria-label]',
  'ytd-reel-video-renderer[is-active] [role="button"][aria-label]',
].join(', ');

/**
 * Shorts 右のコメントボタン（#comments-button）に既に出ている公式の件数。
 * いいねボタンの数は見ない。取れなければ null（0 を作らない）。
 * @param {ParentNode | null | undefined} root
 * @returns {number | null}
 */
export function ytShortsCommentCountFromDom(root) {
  if (!root) return null;
  /** @type {Element[]} */
  const buttons = [];
  collectQueryAll(root, YT_SHORTS_COMMENT_BUTTON_SEL, buttons, 1);
  if (typeof root.querySelectorAll === 'function') {
    /** @type {ArrayLike<Element>} */
    let scopes = [];
    try {
      scopes = root.querySelectorAll(YT_SHORTS_OVERLAY_SCOPE_SEL);
    } catch {
      scopes = [];
    }
    for (let i = 0; i < scopes.length; i += 1) {
      collectQueryAll(scopes[i], '#comments-button', buttons, 1);
      collectQueryAll(scopes[i], 'button[aria-label], [role="button"][aria-label]', buttons, 8);
    }
  }
  const seen = new Set();
  for (let i = 0; i < buttons.length; i += 1) {
    const el = buttons[i];
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const n = commentCountFromShortsCommentButton(el);
    if (n != null) return n;
  }
  return null;
}

/**
 * Shorts 右の操作ボタンの案内が、コメント件数か（日本語・英語）。
 * 「コメントを並べ替える」など、件数が無い案内は対象外。
 * @param {string} text
 * @returns {boolean}
 */
export function isShortsLikeActionLabel(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return false;
  if (/コメント|comments?/i.test(s)) return false;
  return /高評価|高く評価|いいね|(^|[^a-z])likes?\b|like this video|liked this/i.test(s);
}

/** @param {string} text @returns {boolean} */
export function looksLikeShortsCommentCountLabel(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return false;
  if (isShortsLikeActionLabel(s)) return false;
  return !!(
    s.match(/([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万|億|[kmb])?\s*件のコメント/i)
    || s.match(/コメント\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万|億|[kmb])?\s*件?/i)
    || s.match(/([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万|億|[kmb])?\s*comments?/i)
    || s.match(/(?:show|display|view|open)?\s*comments?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万|億|[kmb])?/i)
  );
}

/** @param {Element} el @returns {number | null} */
function commentCountFromShortsCommentButton(el) {
  const id = String(el.id || el.getAttribute?.('id') || '').toLowerCase();
  const aria = String(el.getAttribute?.('aria-label') || el.getAttribute?.('title') || '');
  const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
  if (isShortsLikeActionLabel(aria) || isShortsLikeActionLabel(text)) return null;
  /** @type {RegExpMatchArray | null} */
  let labeled = null;
  for (const re of SHORTS_COMMENT_LABEL_RES) {
    labeled = aria.match(re);
    if (labeled) break;
  }
  if (labeled) {
    const n = parseCompactMetricCount(`${labeled[1]}${labeled[2] || ''}`);
    if (n != null && n <= 50_000_000) return n;
  }
  // id が無い／変わったボタンは、案内の文言がコメント件数のときだけ採用する（いいねの数字を取らない）。
  if (id !== 'comments-button') return null;
  const direct = parseCompactMetricCount(text);
  if (direct != null && direct <= 50_000_000) return direct;
  const token = text.match(/([0-9][0-9,]*(?:\.[0-9]+)?\s*(?:万|億|[kmb])?)/i);
  if (!token) return null;
  const n = parseCompactMetricCount(token[1]);
  if (n != null && n <= 50_000_000) return n;
  return null;
}

/**
 * 画面の再生数表示から数を取る。
 * @param {ParentNode | null | undefined} root
 * @returns {number | null}
 */
export function ytViewCountFromDom(root) {
  if (!root || typeof root.querySelector !== 'function') return null;
  /** @type {ArrayLike<Element>} */
  const els = root.querySelectorAll
    ? root.querySelectorAll(
        [
          'ytd-watch-info-text #tooltip',
          'ytd-watch-info-text yt-formatted-string',
          'ytd-watch-info-text yt-attributed-string',
          'ytd-watch-info-text #info',
          'ytd-watch-info-text',
          '#info-container yt-formatted-string',
          '#info-container yt-attributed-string',
          'yt-formatted-string#info',
          'span.view-count',
          '#count .view-count',
        ].join(', '),
      )
    : [];
  for (let i = 0; i < els.length; i += 1) {
    const n = parseYtViewCountFromText(els[i]?.textContent);
    if (n != null) return n;
  }
  return null;
}

/**
 * @param {Record<string, any> | null | undefined} summaries
 * @param {string} broadcasterChannelId
 * @returns {{ streamCount: number, itemCount: number, videoIds: string[] }}
 */
export function summarizeChannelRecordedLives(summaries, broadcasterChannelId, broadcasterHandle = '') {
  const ch = String(broadcasterChannelId || '').trim();
  const handle = String(broadcasterHandle || '').trim().replace(/^@/, '').toLowerCase();
  const bag = summaries && typeof summaries === 'object' ? summaries : {};
  // v0.1.2263: チャンネルが分からないとき、全チャンネルの記録を数えない。@名前 があればそれで照合し、無ければ数えない。
  if (!ch && !handle) return { streamCount: 0, itemCount: 0, videoIds: [] };
  /** @type {Array<{ id: string, at: number, items: number }>} */
  const rows = [];
  for (const [id, sum] of Object.entries(bag)) {
    if (!isVideoId(id) && !String(id).startsWith('ytlive:')) {
      // YouTube の通常の動画IDだけ（他サービスの配信キーは混ぜない）
      if (!/^[A-Za-z0-9_-]{11}$/.test(String(id))) continue;
    }
    if (!isVideoId(id)) continue;
    const s = sum && typeof sum === 'object' ? sum : {};
    if (ch) {
      if (String(s.broadcasterChannelId || '').trim() !== ch) continue;
    } else if (String(s.broadcasterHandle || '').trim().replace(/^@/, '').toLowerCase() !== handle) continue;
    const items = Number(s.itemCount);
    if (!Number.isFinite(items) || items <= 0) continue;
    if (s.contentKind === 'video') continue;
    rows.push({
      id,
      at: Number(s.updatedAt || s.createdAt || 0) || 0,
      items: Math.floor(items),
    });
  }
  rows.sort((a, b) => b.at - a.at);
  return {
    streamCount: rows.length,
    itemCount: rows.reduce((acc, r) => acc + r.items, 0),
    videoIds: rows.map((r) => r.id),
  };
}

/**
 * @param {readonly any[]} commentRows
 * @returns {Map<string, { name: string, count: number, lastAt: number }>}
 */
export function liveCommenterMapFromRows(commentRows) {
  /** @type {Map<string, { name: string, count: number, lastAt: number }>} */
  const map = new Map();
  const list = Array.isArray(commentRows) ? commentRows : [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const id = String(row.channelId || row.ytChannelId || '').trim();
    if (!isYtChannelId(id)) continue;
    const name = String(row.name || row.nickname || row.authorName || '').replace(/\s+/g, ' ').trim();
    const at = Number(row.postedAtMs || row.recordedAt || row.ts || 0) || 0;
    const prev = map.get(id);
    if (!prev) map.set(id, { name: name.slice(0, 80), count: 1, lastAt: at });
    else {
      prev.count += 1;
      if (at > prev.lastAt) prev.lastAt = at;
      if (name && !prev.name) prev.name = name.slice(0, 80);
    }
  }
  return map;
}

/**
 * @param {readonly YtVideoCommentAuthor[]} videoAuthors
 * @param {Map<string, { name: string, count: number, lastAt?: number }> | Record<string, { n?: string, name?: string, c?: number, count?: number }>} liveMap
 * @returns {{ matched: Array<{ channelId: string, name: string, liveComments: number }>, videoAuthorCount: number, matchedCount: number }}
 */
export function matchVideoCommentersToLive(videoAuthors, liveMap) {
  const authors = Array.isArray(videoAuthors) ? videoAuthors : [];
  /** @param {string} id */
  const lookup = (id) => {
    if (!id) return null;
    if (liveMap && typeof liveMap.get === 'function') return liveMap.get(id) || null;
    if (liveMap && typeof liveMap === 'object') return /** @type {any} */ (liveMap)[id] || null;
    return null;
  };
  const seenVideo = new Set();
  /** @type {Array<{ channelId: string, name: string, liveComments: number }>} */
  const matched = [];
  let videoAuthorCount = 0;
  for (const a of authors) {
    const id = String(a?.channelId || '').trim();
    if (!isYtChannelId(id) || seenVideo.has(id)) continue;
    seenVideo.add(id);
    videoAuthorCount += 1;
    const hit = lookup(id);
    if (!hit) continue;
    const liveComments = Number(hit.count ?? hit.c) || 0;
    const name = String(a.name || hit.name || hit.n || '').replace(/\s+/g, ' ').trim();
    matched.push({ channelId: id, name, liveComments: liveComments > 0 ? liveComments : 1 });
  }
  matched.sort((a, b) => b.liveComments - a.liveComments || a.name.localeCompare(b.name, 'ja'));
  return { matched, videoAuthorCount, matchedCount: matched.length };
}

/**
 * 見えているスーパーサンクスの通貨別合計。
 * @param {readonly YtVideoCommentAuthor[]} authors
 * @returns {{ count: number, amounts: Record<string, number> }}
 */
export function tallyVisibleSuperThanks(authors) {
  /** @type {Record<string, number>} */
  const amounts = {};
  let count = 0;
  const list = Array.isArray(authors) ? authors : [];
  for (const a of list) {
    const cur = String(a?.currency || '').trim().toUpperCase();
    const n = Number(a?.amount);
    if (!cur || !Number.isFinite(n) || n <= 0) continue;
    count += 1;
    amounts[cur] = (amounts[cur] || 0) + n;
  }
  return { count, amounts };
}

/**
 * v0.1.2265: 画面(DOM)の数を、いまの動画のものとして読んでよいか。ミックスで A→B と移った直後は、
 *   画面の枠(ytd-watch-flexy の video-id)や再生数の印がまだ A のことがある。そのときは読まない(未測定のまま待つ)。
 *   印も枠の id も無いときは今まで通り(判断できないページで数を消さない)。
 * @param {Document} doc
 * @param {string} videoId
 */
export function ytWatchDomIsFor(doc, videoId) {
  if (!videoId || !doc) return false;
  const root = doc.documentElement;
  const tag = String(root?.getAttribute?.('data-nl-yt-view-count-video-id') || '');
  // 印があるなら、それがいまの動画のときだけ(無いときの判断は下へ)
  if (tag) return tag === videoId;
  const ids = ytWatchDomVideoIds(doc);
  if (ids.length) return ids.includes(videoId);
  // v0.1.2265(実ページ): 実際の Shorts は枠に video-id が無い。ページの世界が移動のたびに消して書き直す kind-video-id を手がかりにする
  const kindTag = String(root?.getAttribute?.('data-nl-yt-kind-video-id') || '');
  if (kindTag) return kindTag === videoId;
  // v0.1.2265: 印も枠の id も無いときは「この動画と確認できない」。ミックスで A→B と移った直後は
  //   印が消えても画面に A の「123,456 回視聴」が残ることがあるので、ここでは使わない(未測定)。
  //   本当に id を出さないページは、ページの世界が data-nl-yt-view-count-video-id を書いたあとで読む。
  return false;
}

/**
 * 画面の枠に書かれている動画 id(watch の ytd-watch-flexy、Shorts の reel など)。
 * @param {Document|Element|null|undefined} doc
 * @returns {string[]}
 */
export function ytWatchDomVideoIds(doc) {
  /** @type {string[]} */
  const out = [];
  if (!doc || typeof doc.querySelectorAll !== 'function') return out;
  const seen = new Set();
  const add = (/** @type {unknown} */ v) => {
    const id = String(v || '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  const nodes = doc.querySelectorAll('ytd-watch-flexy[video-id], ytd-reel-video-renderer[video-id], ytd-reel-video-renderer[is-active][data-video-id], [data-video-id], ytd-player[video-id]');
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    add(el.getAttribute('video-id'));
    add(el.getAttribute('data-video-id'));
  }
  const active = doc.querySelector('ytd-reel-video-renderer[is-active]');
  if (active && typeof active.querySelectorAll === 'function') {
    const links = active.querySelectorAll('a[href*="/shorts/"]');
    for (let i = 0; i < links.length; i += 1) {
      const m = String(links[i].getAttribute('href') || '').match(/\/shorts\/([A-Za-z0-9_-]{11})(?:[/?#]|$)/);
      if (m) add(m[1]);
    }
  }
  return out;
}

/**
 * 書き出し用の画面読み取りをしてよいか。URL が合っていても、画面の枠が別の動画ならまだ読まない。
 * @param {Document|null|undefined} doc
 * @param {string} videoId
 * @returns {{ ok: true } | { ok: false, reason: 'not-ready' | 'video-mismatch' }}
 */
export function ytPageExportSnapshotReady(doc, videoId) {
  const id = String(videoId || '').trim();
  if (!id) return { ok: false, reason: 'video-mismatch' };
  if (!ytWatchDomIsFor(doc, id)) return { ok: false, reason: 'not-ready' };
  return { ok: true };
}

/** @param {Document} doc @param {string} videoId */
export function readYtWatchIndicators(doc, videoId) {
  const root = doc.documentElement;
  const raw = root?.getAttribute('data-nl-yt-view-count') || '';
  const tagged = root?.getAttribute('data-nl-yt-view-count-video-id') === videoId;
  // v0.1.2265: 印が別の動画・画面の枠が前の動画なら、古い画面の数を新しい動画に付けない(null = 未測定)
  const viewCount = tagged && /^\d+$/.test(raw)
    ? Number(raw)
    : (ytWatchDomIsFor(doc, videoId) ? ytViewCountFromDom(doc) : null);
  let hasLiveChat = false;
  let hasLiveChatReplay = false;
  for (const frame of doc.querySelectorAll('iframe[src]')) {
    try {
      const url = new URL(frame.getAttribute('src') || '', 'https://www.youtube.com');
      const id = url.searchParams.get('v') || url.searchParams.get('video_id');
      if (!videoId || id !== videoId || !/(^|\.)youtube\.com$/i.test(url.hostname)) continue;
      if (url.pathname === '/live_chat_replay') hasLiveChatReplay = true;
      else if (url.pathname === '/live_chat') hasLiveChat = true;
    } catch { /* Ignore malformed iframe URLs. */ }
  }
  return { viewCount, hasLiveChat, hasLiveChatReplay };
}

/**
 * v0.1.2308: ページの初期データ(ytInitialData)のコメント欄の見出し(engagement-panel-comments-section の contextualInfo)から件数を取る。
 * コメント欄までスクロールする前でも、開いた瞬間に数を出すため。形が違えば null(0 を作らない)。
 * @param {any} data
 * @returns {number | null}
 */
export function ytCommentCountFromInitialData(data) {
  const panels = Array.isArray(data?.engagementPanels) ? data.engagementPanels : [];
  for (const p of panels) {
    const r = p?.engagementPanelSectionListRenderer;
    if (!r || String(r.panelIdentifier || '') !== 'engagement-panel-comments-section') continue;
    const runs = r.header?.engagementPanelTitleHeaderRenderer?.contextualInfo?.runs;
    const text = Array.isArray(runs) ? runs.map((/** @type {any} */ x) => String(x?.text || '')).join('') : '';
    const m = text.replace(/[,\s]/g, '').match(/^(\d+)$/);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= 0 && n <= 50_000_000) return Math.floor(n);
  }
  return null;
}
