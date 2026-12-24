/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube の通常動画ページに出すカードの文言と HTML
 * 【この箱に入らないもの】fetch / storage / chrome.* / 新しい Observer
 * 【書けるstorageキー】なし
 * 【正本宣言】動画モードのカードに出す言葉はこのファイル
 */

import { broadcasterHeadHtml } from '../broadcasterHead.js';
import { normalizeYtRelatedVideos, ytRelatedVideosHtml } from './ytRelatedVideos.js';
import {
  estimateYoutubeSupportSpendJpy,
  estimateStreamerTakeHomeJpy,
  formatEstimatedViewerSpendDisplay,
  formatStreamerTakeHomeDisplay,
} from '../estimatedViewerSpend.js';
import { attachRepliesToPeople, buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml, VIEWER_BEHAVIOR_GRID_CAP } from '../viewerBehavior.js';
import { matchVideoCommentersToLive, tallyVisibleSuperThanks, ytUnreadReplyCount } from './ytVideoWatchMeta.js';
import { attachVideoCommentsToPeople } from '../videoWatch/videoCommentDetail.js';
import { normalizeVideoFacts, videoFactsLineHtml } from '../videoWatch/videoFacts.js';
import { videoCommentRowsForStore, videoCommentReadCount, videoCommentReadReplyCount } from '../videoWatch/videoCommentRows.js';
import { videoSurfaceRecordedCount } from '../videoWatch/videoSurfaceRoster.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_SEATS_SHOWN } from '../niconico/nicoVideoVenueHtml.js';
import { videoGridEmptyHint, VIDEO_GRID_EMPTY_HINT_SHORTS } from '../videoVenueGrid.js';
import { videoCommentFeedLine, videoCommentFeedMore, videoCommentFeedBarHtml } from '../videoWatch/videoCommentFeedBar.js';

/** カードの見出し */
export const YT_VIDEO_WATCH_CARD_TITLE = 'この動画のデータ';

/**
 * @typedef {{
 *   videoId: string,
 *   kind: 'video',
 *   title: string,
 *   viewCount: number | null,
 *   chatRecorded: number,
 *   viewCountText: string,
 *   recordedStreams: number,
 *   recordedComments: number,
 *   recordedSummary: string,
 *   videoAuthorCount: number,
 *   matchedCount: number,
 *   matchSummary: string,
 *   unreadReplies: number,
 *   feedText?: string,
 *   related?: import("./ytRelatedVideos.js").YtRelatedVideo[],
 *   feedAction?: string,
 *   feedActionLabel?: string,
 *   feedMoreLabel?: string,
 *   commentFeed?: Record<string, unknown> | null,
 *   matchedNames: string[],
 *   superThanksCount: number,
 *   spend: ReturnType<typeof formatEstimatedViewerSpendDisplay> | null,
 *   takeHome: ReturnType<typeof formatStreamerTakeHomeDisplay> | null,
 *   readComments?: number,
 *   readReplies?: number,
 *   behavior?: any,
 *   venue?: any,
 *   videoRows?: any[],
 *   facts?: { commentTotal: number | null, publishedText: string, lengthText: string },
 *   sourceUrl?: string,
 *   isShorts?: boolean,
 *   head?: any,
 *   emptyHint?: string,
 * }} YtVideoWatchCardModel
 */

/**
 * @param {{
 *   videoId?: string,
 *   title?: string,
 *   viewCount?: number | null,
 *   chatRecorded?: number,
 *   recorded?: { streamCount?: number, itemCount?: number },
 *   videoAuthors?: readonly any[],
 *   livePeople?: Map<string, any> | Record<string, any> | null,
 *   spend?: any,
 *   takeHome?: any,
 *   videoComments?: readonly any[],
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown },
 *   commentFeed?: any,
 *   nowMs?: number,
 *   sourceUrl?: string,
 *   isShorts?: boolean,
 *   head?: any,
 *   channelId?: string,
 *   handle?: string,
 *   related?: any[],
 * }} input
 * @returns {YtVideoWatchCardModel}
 */
export function buildYtVideoWatchCardModel(input) {
  const src = input && typeof input === 'object' ? input : {};
  const sourceUrl = String(src.sourceUrl || '').trim();
  const isShorts = src.isShorts === true;
  const emptyHint = videoGridEmptyHint({ sourceUrl, isShorts });
  // v0.1.2241: 読めなかった(null)を 0 回にしない(Number(null) は 0)
  const viewCount = src.viewCount != null && String(src.viewCount) !== '' && Number.isFinite(Number(src.viewCount)) && Number(src.viewCount) >= 0
    ? Math.floor(Number(src.viewCount))
    : null;
  const recorded = src.recorded && typeof src.recorded === 'object' ? src.recorded : {};
  const streamCount = Math.max(0, Math.floor(Number(recorded.streamCount) || 0));
  const itemCount = Math.max(0, Math.floor(Number(recorded.itemCount) || 0));
  const overlap = matchVideoCommentersToLive(src.videoAuthors || [], src.livePeople || {});
  const thanks = tallyVisibleSuperThanks(src.videoAuthors || []);
  const spend = src.spend || formatEstimatedViewerSpendDisplay(estimateYoutubeSupportSpendJpy(thanks.amounts));
  const takeHome = src.takeHome || formatStreamerTakeHomeDisplay('youtube', estimateStreamerTakeHomeJpy('youtube', { amounts: thanks.amounts }));
  // v0.1.2263: 動画ページで「まだ記録していません」と否定から入らない(りんく 11-27「youtubeなのにこちらの配信を記録してないとか」)。
  //   配信の記録があるときだけ、その事実を1行。無いときは何も出さない(この動画のコメントと人が主役)。
  let recordedSummary = '';
  if (streamCount > 0) {
    recordedSummary = `このチャンネルの配信を、このPCで ${streamCount.toLocaleString('ja-JP')} 本記録しています（コメント合計 ${itemCount.toLocaleString('ja-JP')} 件）。`;
  }
  // v0.1.2245: 未ログインの YouTube は投稿者が @名前 だけ(UC… が無い)。照合の数(UC… だけ)を「見えている人数」に使うと、
  //   顔は 20 人並ぶのに 0 人扱いになっていた(kKl0E22tU78 実機)。人数は横の欄に並べる人と同じ数え方にそろえる。
  const shownAuthorIds = new Set();
  let unknownAuthorCount = 0;
  for (const a of Array.isArray(src.videoAuthors) ? src.videoAuthors : []) {
    const id = String(a?.channelId || a?.id || a?.handle || '').trim();
    if (id) shownAuthorIds.add(id);
    else if (a && typeof a === 'object') unknownAuthorCount += 1;
  }
  const videoAuthorCount = Math.max(overlap.videoAuthorCount, shownAuthorIds.size);
  const readComments = videoCommentReadCount(src.videoComments);
  const unreadReplies = ytUnreadReplyCount(src.videoComments);
  let matchSummary = '';
  if (videoAuthorCount === 0) {
    matchSummary = emptyHint;
  } else if (streamCount === 0) {
    matchSummary = `いま見えているコメントの投稿者は ${videoAuthorCount.toLocaleString('ja-JP')} 人です。`;
  } else if (overlap.matchedCount === 0) {
    matchSummary = `いま見えている ${videoAuthorCount.toLocaleString('ja-JP')} 人のうち、このチャンネルの配信でもコメントしていた人はまだ見つかりません。`;
  } else {
    matchSummary = `いま見えている ${videoAuthorCount.toLocaleString('ja-JP')} 人のうち、${overlap.matchedCount.toLocaleString('ja-JP')} 人はこのチャンネルの配信でもコメントしていました。`;
  }
  if (videoAuthorCount > 0) {
    if (readComments > videoAuthorCount) {
      matchSummary += `読み込み済み ${readComments.toLocaleString('ja-JP')} 件（同じ人の複数投稿は1人として集計）。`;
    }
    if (unknownAuthorCount > 0) {
      matchSummary += `投稿者ID不明 ${unknownAuthorCount.toLocaleString('ja-JP')} 件は人数に含めていません。`;
    }
  }
  const matchedNames = overlap.matched
    .map((m) => m.name || m.channelId)
    .filter(Boolean)
    .slice(0, 5);
  const authors = Array.isArray(src.videoAuthors) ? src.videoAuthors : [];
  const livePeople = src.livePeople || {};
  const histCount = livePeople instanceof Map ? livePeople.size : Object.keys(livePeople || {}).length;
  const visiblePeople = attachRepliesToPeople(authors.map((a) => ({
      // v0.1.2241: 未ログインの YouTube のコメント欄は、投稿者のリンクが /@名前 だけ(UC… が無い・kKl0E22tU78 実測)。
      //   UC… が無い人を id 空=匿名にまとめていたため、横の欄が「匿名 39人」の1枚になっていた。@名前 でも一人ずつ並べる。
      id: String(a?.channelId || a?.id || a?.handle || '').trim(),
      name: String(a?.name || '').trim(),
      avatarUrl: String(a?.avatarUrl || '').trim(),
      commentCount: Number(a?.commentCount) > 0 ? Math.floor(Number(a.commentCount)) : 1,
      giftCount: Number(a?.amount) > 0 ? 1 : null,
      knownAmountJpy: String(a?.currency || '').toUpperCase() === 'JPY' && Number(a?.amount) > 0 ? Math.floor(Number(a.amount)) : null,
      at: Number(a?.postedAtMs || a?.at) > 0 ? Math.floor(Number(a.postedAtMs || a.at)) : 0,
      // v0.1.2269: 並びだけに使う「表示の古さ」(記録の時刻ではない)
      ageMs: a?.pageAgeMs != null && Number.isFinite(Number(a.pageAgeMs)) ? Number(a.pageAgeMs) : null,
      pending: a?.pending === true,
      commentAnchor: String(a?.commentId || '').trim(),
      creatorReplies: a?.creatorReplies,
      viewerReplies: a?.viewerReplies,
      replies: a?.replies,
      channelId: String(a?.channelId || '').trim(),
      handle: String(a?.handle || '').trim(),
      channelUrl: ytChannelUrlOf(a),
      ...(a?.verified === true ? { verified: true } : {}),
    })), src.videoComments);
  // v0.1.2263: サムネイルを押したときに出す「この動画で書いたこと」(本文・いいね・返信)。ページの行だけ・作らない。
  const peopleWithComments = attachVideoCommentsToPeople(visiblePeople, src.videoComments);
  const behavior = buildViewerBehaviorBoard({
    // v0.1.2303: コメントを全部読んだときは全員を札に載せる(会場・横の欄は見える分だけ描く=遅延ロード)。
    //   今までどおり画面の分だけのときは 80 人のまま(VIEWER_BEHAVIOR_GRID_CAP)。
    ...(peopleWithComments.length > VIEWER_BEHAVIOR_GRID_CAP ? { cap: peopleWithComments.length } : {}),
    visiblePeople: peopleWithComments,
    historyById: livePeople,
    historyReady: streamCount > 0 || histCount > 0,
    nowMs: src.nowMs,
    viewCount,
    spend,
    takeHome,
    platform: 'youtube',
    contentKind: 'video',
  });

  const feedSrc = src.commentFeed && typeof src.commentFeed === 'object' ? src.commentFeed : {};
  const pageTotal = normalizeVideoFacts(src.facts).commentTotal;
  const feedLine = videoCommentFeedLine(feedSrc, { unreadReplies, pageTotal });
  const feedMore = videoCommentFeedMore(feedSrc, { pageTotal });

  return {
    videoId: String(src.videoId || '').trim(),
    kind: 'video',
    sourceUrl,
    isShorts: isShorts || emptyHint === VIDEO_GRID_EMPTY_HINT_SHORTS,
    emptyHint,
    title: String(src.title || '').replace(/\s+/g, ' ').trim(),
    viewCount,
    // 終わった配信を配信中に記録したチャットの件数(ページのコメント欄とは別)。通常の動画は 0
    chatRecorded: Math.max(0, Math.floor(Number(src.chatRecorded) || 0)),
    viewCountText: viewCount == null ? '—' : `${viewCount.toLocaleString('ja-JP')} 回`,
    recordedStreams: streamCount,
    recordedComments: itemCount,
    recordedSummary,
    videoAuthorCount,
    matchedCount: overlap.matchedCount,
    matchSummary,
    // v0.1.2269: たたまれた返信のうち、まだ読めていない数(0 なら行を出さない)
    unreadReplies,
    // v0.1.2308: 横の欄にも会場と同じ「全部読む/続きを読む/止める」。文は会場と同じ videoCommentFeedLine
    feedText: src.commentFeed ? String(feedLine?.text || '') : '',
    feedAction: String(feedLine?.action || ''),
    feedActionLabel: String(feedLine?.actionLabel || ''),
    feedMoreLabel: String(feedMore?.label || ''),
    commentFeed: src.commentFeed && typeof src.commentFeed === 'object' ? src.commentFeed : {},
    matchedNames,
    superThanksCount: thanks.count,
    spend,
    takeHome,
    behavior,
    // v0.1.2294: 横の欄に描く「動画の会場」(顔+本文の吹き出し+気持ちの色+空気の帯)。ニコ動の動画と同じ作り(videoVenueGrid.js)。
    //   前は顔とハンドルだけで本文が出ず、凡例はあるのに席に色が付かなかった。計器はここの数を「出ている数」に使う(pageCaptureGauge.js)
    // v0.1.2308: 保存するのは最初の 24 人だけ。続きは描く側がボタンで 24 人ずつ足す(全員を保存しない)
    venue: buildNicoVideoVenue(behavior, { maxShown: NICO_VIDEO_VENUE_SEATS_SHOWN }),
    // 会場モード・マーケHTML・コメビュが、この動画のコメントを記録の行と同じ形で読む(videoCommentRows.js)
    facts: normalizeVideoFacts(src.facts),
    videoRows: videoCommentRowsForStore(src.videoComments, { videoId: String(src.videoId || '').trim(), platform: 'youtube' }),
    // 本文の行があればその数。本文が落ちて顔だけあるときは、顔と同じ人数(0 のままにしない)
    readComments: videoSurfaceRecordedCount(behavior.rows, readComments),
    // 2026-12-22: 読み込んだコメントのうち返信の件数(上限なし)。videoRows は 200 行で切るので、一番上の「返信 N 件」はこちらを使う(videoTopStats.js)
    readReplies: videoCommentReadReplyCount(src.videoComments),
    // v0.1.2308: 右の関連動画(ページに出ていた分)
    related: normalizeYtRelatedVideos(src.related),
    // v0.1.2308: 動画の頭(題・チャンネル名と住所・アイコン・登録者数・概要)。ページに出ていた文字と画像だけ
    head: {
      title: String(src.head?.pageTitle || src.title || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      channelName: String(src.head?.channelName || '').trim().slice(0, 100),
      channelIconUrl: /^https:\/\//.test(String(src.head?.channelIconUrl || '').trim())
        ? String(src.head.channelIconUrl).trim().slice(0, 500)
        : '',
      channelUrl: ytChannelUrlOf({ channelId: src.channelId, handle: src.handle }),
      subscribersText: String(src.head?.subscribersText || '').trim().slice(0, 40),
      description: String(src.head?.description || '').trim().slice(0, 3000),
    },
  };
}

/** @param {any} a @returns {string} */
function ytChannelUrlOf(a) {
  const ch = String(a?.channelId || '').trim();
  if (/^UC[A-Za-z0-9_-]{22}$/.test(ch)) return `https://www.youtube.com/channel/${ch}`;
  const h = String(a?.handle || (String(a?.id || '').startsWith('@') ? a.id : '')).trim();
  return /^@[^\s/?#]{1,100}$/.test(h) ? `https://www.youtube.com/${encodeURIComponent(h).replace(/^%40/, '@')}` : '';
}

/** @param {unknown} s */
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * 動画の頭: 投稿者はライブと同じ配信者カード(broadcasterHead.js・横の欄の一番上)。チャンネルが読めないときは題だけ。
 * @param {YtVideoWatchCardModel | null | undefined} model
 * @returns {string}
 */
export function ytVideoWatchCardHeadHtml(model) {
  if (!model || model.kind !== 'video') return '';
  const head = /** @type {any} */ (model).head;
  if (!head || typeof head !== 'object') return '';
  const card = broadcasterHeadHtml({
    name: head.channelName,
    pageUrl: /^https:\/\/www\.youtube\.com\//.test(String(head.channelUrl || '')) ? head.channelUrl : '',
    iconUrl: head.channelIconUrl,
    followLabel: 'チャンネルを見る',
    count: head.subscribersText,
    platform: 'youtube',
    title: head.title,
  });
  return card || (head.title ? `<p class="nlsb-video-watch-card__video-title">${escHtml(head.title)}</p>` : '');
}

/**
 * v0.1.2308: 概要は折りたたむ。
 * @param {any} head
 */
function videoDescHtml(head) {
  return head && head.description
    ? `<details class="nlsb-video-watch-card__desc"><summary>概要</summary><p style="white-space:pre-wrap">${escHtml(head.description)}</p></details>`
    : '';
}

/**
 * カードの内側 HTML（呼び出し側で枠に入れる）。HTML 特殊文字は逃がす。
 * @param {YtVideoWatchCardModel | null | undefined} model
 * @param {{ head?: boolean }} [opts] head:false = 頭(配信者カード)は呼び出し側が数字の上に置く
 * @returns {string}
 */
export function ytVideoWatchCardInnerHtml(model, opts = {}) {
  if (!model || model.kind !== 'video') return '';
  const esc = (/** @type {unknown} */ s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const names = model.matchedNames.length
    ? `<p class="nlsb-video-watch-card__names">${model.matchedNames.map(esc).join('、')}</p>`
    : '';
  const thanks = [];
  if (model.superThanksCount > 0) {
    thanks.push(`<p>スーパーサンクス ${esc(model.superThanksCount.toLocaleString('ja-JP'))} 件（いま見えている範囲）</p>`);
    if (model.spend && model.spend.text) {
      thanks.push(`<p title="${esc(model.spend.title || '')}">${esc(model.spend.label || '推定（視聴者の購入額）')} ${esc(model.spend.text)}</p>`);
    }
    if (model.takeHome && model.takeHome.text) {
      thanks.push(`<p title="${esc(model.takeHome.title || '')}">${esc(model.takeHome.label || '推定（配信者の受取）')} ${esc(model.takeHome.text)}</p>`);
    }
  }
  return (
    `<section class="nlsb-video-watch-card" data-video-id="${esc(model.videoId)}" aria-label="${esc(YT_VIDEO_WATCH_CARD_TITLE)}">` +
    (opts.head === false ? '' : ytVideoWatchCardHeadHtml(model)) +
    videoDescHtml(/** @type {any} */ (model).head) +
    // v0.1.2301: 開いた瞬間に来てくれた人の顔が見えるよう、顔一覧をコメント本文（動画の会場）より先に置く。
    viewerBehaviorBoardInnerHtml(model.behavior) +
    nicoVideoVenueInnerHtml(buildNicoVideoVenue(model.behavior) || model.venue || null, 'youtube') +
    `<h2 class="nlsb-video-watch-card__title">${esc(YT_VIDEO_WATCH_CARD_TITLE)}</h2>` +
    // 横の欄では同じ数字が一番上の札(videoTopStats.js)に出ているので、ここでは繰り返さない
    (opts.head === false
      ? ''
      : `<p class="nlsb-video-watch-card__views"><span class="nlsb-video-watch-card__label">再生</span> ${esc(model.viewCountText)}</p>` +
        videoFactsLineHtml(model.facts)) +
    ytRelatedVideosHtml(/** @type {any} */ (model).related) +
    (model.recordedSummary ? `<p class="nlsb-video-watch-card__recorded">${esc(model.recordedSummary)}</p>` : '') +
    (model.matchSummary ? `<p class="nlsb-video-watch-card__match">${esc(model.matchSummary)}</p>` : '') +
    (model.feedText || model.feedAction || model.feedMoreLabel || Number(model.unreadReplies) > 0
      ? videoCommentFeedBarHtml(/** @type {any} */ (model).commentFeed, {
        videoId: model.videoId,
        unreadReplies: model.unreadReplies,
        actionAttr: 'data-yt-feed',
      })
      : '') +
    names +
    thanks.join('') +
    `</section>`
  );
}

/**
 * v0.1.2263: 動画のカード(yt_video_watch_card_v1・横の欄の「この動画のデータ」と同じ正本)の再生数。
 *   会場の帯と横の欄の数字カードは、どちらもここから読む(通常動画で帯だけ「再生」が出なかった)。
 *   別の動画のカードや、読めていない(null)ときは null。
 * @param {any} wrap ストレージの値 { videoId, at, card }
 * @param {string} videoId
 * @returns {number | null}
 */
export function videoCardViewCount(wrap, videoId) {
  const vid = String(videoId || '').trim();
  if (!vid || !wrap || typeof wrap !== 'object' || String(wrap.videoId || '') !== vid) return null;
  const v = wrap.card?.viewCount;
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/**
 * v0.1.2263: 動画のカードの置き場(YouTube・録画/動画のサービス)のうち、この鍵のカード。無ければ null。
 * @param {readonly any[]} wraps
 * @param {string} key
 */
export function videoCardWrapForKey(wraps, key) {
  const k = String(key || '').trim();
  if (!k || !Array.isArray(wraps)) return null;
  for (const w of wraps) if (w && typeof w === 'object' && String(w.videoId || '') === k) return w;
  return null;
}

/**
 * v0.1.2263: 動画のカードの「ページに出ているコメント数」(facts.commentTotal)。別の動画・読めていないなら null。
 * @param {any} wrap
 * @param {string} videoId
 * @returns {number | null}
 */
export function videoCardCommentTotal(wrap, videoId) {
  const vid = String(videoId || '').trim();
  if (!vid || !wrap || typeof wrap !== 'object' || String(wrap.videoId || '') !== vid) return null;
  const v = wrap.card?.facts?.commentTotal;
  const n = v == null || v === '' ? NaN : Number(v);
  if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  // 録画・動画のサービス(Twitch・Kick・ツイキャス・TikTok)はページに総数が出ないことが多い。
  //   そのときは、横の欄と同じ「いまページに出ているコメント」の数(behavior.commentsTotal)。0 は「まだ読めていない」とみて出さない
  const b = Number(wrap.card?.behavior?.commentsTotal);
  return Number.isFinite(b) && b > 0 ? Math.floor(b) : null;
}

/**
 * このPCが読み込んだコメントの件数。ページの公式の件数（facts.commentTotal / commentFeed.total）は使わない。
 * @param {any} wrap
 * @param {string} videoId
 * @returns {number | null}
 */
export function videoCardReadComments(wrap, videoId) {
  const vid = String(videoId || '').trim();
  if (!vid || !wrap || typeof wrap !== 'object' || String(wrap.videoId || '') !== vid) return null;
  const card = wrap.card && typeof wrap.card === 'object' ? wrap.card : null;
  const read = Number(card?.readComments);
  if (Number.isFinite(read) && read > 0) return Math.floor(read);
  const loaded = Number(card?.commentFeed?.loaded);
  if (Number.isFinite(loaded) && loaded > 0) return Math.floor(loaded);
  return null;
}

/**
 * 会場の帯の「記録」に使う数。読み込んだ件数を先にし、動画でまとめの件数が公式のコメント数と同じときは使わない。
 * @param {any} sum
 * @param {any} wrap
 * @param {string} videoId
 * @returns {number | null}
 */
export function videoRecordedCountHint(sum, wrap, videoId) {
  const read = videoCardReadComments(wrap, videoId);
  if (read != null) return read;
  const item = Number(sum?.itemCount);
  if (!Number.isFinite(item) || item < 0) return null;
  const official = Number(sum?.slotCommentCount);
  const video = sum?.contentKind === 'video' || wrap?.card?.kind === 'video';
  if (video && Number.isFinite(official) && Math.floor(item) === Math.floor(official)) return null;
  return Math.floor(item);
}

/**
 * 動画のカードの facts にある公式の数(likes / hype / commentTotal など)。別の動画・読めていないなら null。
 * @param {any} wrap
 * @param {string} videoId
 * @param {string} key
 * @returns {number | null}
 */
export function videoCardFactCount(wrap, videoId, key) {
  const vid = String(videoId || '').trim();
  if (!vid || !wrap || typeof wrap !== 'object' || String(wrap.videoId || '') !== vid) return null;
  const v = wrap.card?.facts?.[key];
  const n = v == null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}
