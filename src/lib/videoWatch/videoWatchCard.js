/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube・ニコ動以外の通常動画ページに出すカードの文言と HTML
 * 【この箱に入らないもの】fetch / storage / chrome.* / 新しい Observer
 * 【書けるstorageキー】なし
 * 【正本宣言】Twitch/Kick/ツイキャス/ABEMA/TikTok/SHOWROOM/ミクチャ/ふわっち/Instagram の通常動画カードに出す言葉はこのファイル
 *   （視聴者の行動は viewerBehavior.js。YouTube・ニコ動のカード関数は変えない）
 */

import { broadcasterHeadHtml, vodOwnerPage } from '../broadcasterHead.js';
import { normalizeVideoFacts, videoFactsLineHtml } from './videoFacts.js';
import { likesLabelFor } from './videoOfficialMetrics.js';
import { videoCommentRowsForStore } from './videoCommentRows.js';
import { attachRepliesToPeople, buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml } from '../viewerBehavior.js';
import { videoPageWordFor } from '../platform/marketingPlatformPlan.js';
import { vodHandleOfId } from './vodHandle.js';
import { VIDEO_GRID_EMPTY_HINT_MEMBERS, VIDEO_GRID_EMPTY_HINT_PASSCODE, VIDEO_GRID_EMPTY_HINT_SHORTS, videoGridEmptyHint, videoGridHintWhileFeed } from '../videoVenueGrid.js';

export const VOD_VIDEO_WATCH_CARD_TITLE = 'この動画のデータ';

/** @param {string} platform */
export function vodVideoWatchCardTitle(platform) {
  return `この${videoPageWordFor(platform)}のデータ`;
}

const PLATFORMS = new Set(['twitch', 'kick', 'twitcasting', 'abema', 'tiktok', 'showroom', 'mixch', 'whowatch', 'instagram']);

/**
 * v0.1.2280: 詳しい状況の計器で「このサービスには無い」と書く項目(0件・未取得と書かない)。
 *   ツイキャスの録画コメントに返信・👍は無い。Kick の再生チャットに👍は無い(返信は「〇〇に返信」がある)。実測 2026-11-29。
 */
const CAPTURE_CONCEPTS = Object.freeze(/** @type {Record<string, Readonly<Record<string, boolean>>>} */ ({
  twitcasting: Object.freeze({ reply: false, likes: false }),
  kick: Object.freeze({ likes: false }),
}));

/** 録画の人の id(tc:aqua2207 / kk:@slug)のハンドル(@付き)。それ以外は '' @param {unknown} id */
function vodHandleOf(id) {
  const h = vodHandleOfId(id);
  return h ? `@${h}` : '';
}

/**
 * @param {{
 *   videoId?: string,
 *   pageKey?: string,
 *   platform?: string,
 *   title?: string,
 *   viewCount?: number | null,
 *   ownerId?: string,
 *   ownerName?: string,
 *   ownerIconUrl?: string,
 *   broadcasterCount?: unknown,
 *   description?: string,
 *   videoAuthors?: readonly any[],
 *   videoComments?: readonly any[],
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown, followers?: unknown },
 *   pageSignals?: any,
 *   access?: string,
 *   emptyHint?: string,
 *   nowMs?: number,
 * }} input
 */
export function buildVodVideoWatchCardModel(input) {
  const src = input && typeof input === 'object' ? input : {};
  const platform = PLATFORMS.has(String(src.platform || '')) ? String(src.platform) : '';
  if (!platform) return null;
  // v0.1.2241: 読めなかった(null / 空)を 0 回にしない。Number(null) は 0 なので、0.1.2239 は Kick・ABEMA・TikTok・ツイキャスで
  //   「再生 0 回」と作った数を出していた(数字を作らない)。
  const viewCount = src.viewCount != null && String(src.viewCount) !== '' && Number.isFinite(Number(src.viewCount)) && Number(src.viewCount) >= 0
    ? Math.floor(Number(src.viewCount))
    : null;
  const authors = Array.isArray(src.videoAuthors) ? src.videoAuthors : [];
  const facts = normalizeVideoFacts(src.facts);
  const broadcasterCount = src.broadcasterCount && typeof src.broadcasterCount === 'object'
    ? src.broadcasterCount
    : facts?.followers != null
      ? { count: facts.followers, rounded: false }
      : null;
  const visiblePeople = attachRepliesToPeople(authors.map((a) => ({
    id: String(a?.id || a?.userId || a?.channelId || '').trim(),
    name: String(a?.name || '').trim(),
    // v0.1.2280: ツイキャス・Kick の録画はハンドル(@screen / @slug)が分かる。計器の並び比べと詳細に使う
    ...(platform === 'twitcasting' || platform === 'kick' || platform === 'instagram' ? (vodHandleOf(a?.id) ? { handle: vodHandleOf(a?.id) } : {}) : {}),
    ...(a?.login ? { login: String(a.login).trim() } : {}),
    ...(a?.channelId ? { channelId: String(a.channelId).trim() } : {}),
    avatarUrl: String(a?.avatarUrl || '').trim(),
    commentCount: Number(a?.commentCount) > 0 ? Math.floor(Number(a.commentCount)) : 1,
    giftCount: a?.giftCount,
    knownAmountJpy: a?.knownAmountJpy,
    at: Number(a?.postedAtMs || a?.at) > 0 ? Math.floor(Number(a.postedAtMs || a.at)) : 0,
    pending: a?.pending === true,
    commentAnchor: String(a?.commentAnchor || a?.commentId || '').trim(),
    creatorReplies: a?.creatorReplies,
    viewerReplies: a?.viewerReplies,
    replies: a?.replies,
    // v0.1.2263: 再生チャットで読めた本文(タップで「何を書いたか」)。読めなければ無い
    ...(Array.isArray(a?.comments) && a.comments.length ? { comments: a.comments.slice(0, 8) } : {}),
  })), src.videoComments);
  const behavior = buildViewerBehaviorBoard({
    visiblePeople,
    historyById: {},
    historyReady: false,
    nowMs: src.nowMs,
    viewCount,
    platform,
    contentKind: 'video',
  });
  const videoRows = videoCommentRowsForStore(vodCommentsInPageOrder(authors), {
    videoId: String(src.pageKey || src.videoId || '').trim(),
    platform,
    nowMs: src.nowMs,
  });
  // v0.1.2263(りんく 11-27「…まだ記録していません。…」は動画ページで否定から入って読める): 否定の言い方をやめる
  const loadedCommentCount = Math.max(Array.isArray(src.videoComments) ? src.videoComments.length : 0, videoRows.length);
  let recordedSummary = authorsSummary('いま見えている', authors.length, loadedCommentCount);
  // メンバーシップ限定の録画は「まだ読めません」でなく本当の理由(会場の空の案内も同じ言葉・videoBoardFromWatchCard が渡す)
  const emptyHint = authors.length > 0 ? '' : src.access === 'members' ? VIDEO_GRID_EMPTY_HINT_MEMBERS : src.access === 'passcode' ? VIDEO_GRID_EMPTY_HINT_PASSCODE : String(src.emptyHint || '');
  if (authors.length === 0) {
    recordedSummary = videoGridEmptyHint({ platform, emptyHint });
  }
  return {
    videoId: String(src.pageKey || src.videoId || '').trim(),
    pageKey: String(src.pageKey || src.videoId || '').trim(),
    kind: 'video',
    platform,
    title: String(src.title || '').replace(/\s+/g, ' ').trim(),
    description: String(src.description || '').trim().slice(0, 1500),
    viewCount,
    viewCountText: viewCount == null ? '' : `${viewCount.toLocaleString('ja-JP')} 回`,
    ownerId: String(src.ownerId || '').trim(),
    ownerName: String(src.ownerName || '').replace(/\s+/g, ' ').trim(),
    ownerIconUrl: /^https:\/\//.test(String(src.ownerIconUrl || '').trim())
      ? String(src.ownerIconUrl).trim().slice(0, 2048) // Instagram の署名付きの住所は 500 字を超える。切ると 403 になる
      : '',
    broadcasterCount,
    videoAuthorCount: authors.length,
    recordedSummary,
    ...(emptyHint ? { emptyHint } : {}),
    facts,
    behavior,
    // v0.1.2280: 計器(pageCaptureGauge.js)の「画面」の列と、このサービスに無い項目
    ...(src.pageSignals && typeof src.pageSignals === 'object' && (platform === 'twitcasting' || platform === 'kick') ? { pageSignals: src.pageSignals } : {}),
    ...(CAPTURE_CONCEPTS[platform] ? { captureConcepts: CAPTURE_CONCEPTS[platform] } : {}),
    // v0.1.2263: 会場が読む行(YouTube の動画のカードと同じ形・videoCommentRows.js)。読めた本文だけ
    // 録画の帯は 再生・コメント だけ。記録の件数は readComments を置かず、案内文(recordedSummary)に出す。
    videoRows,
  };
}

/** @param {string} which @param {number} people @param {number} comments */
function authorsSummary(which, people, comments) {
  const more = people > 0 && comments > people ? `読み込み済み ${comments.toLocaleString('ja-JP')} 件（同じ人の複数投稿は1人として集計）。` : '';
  return `${which}コメントの投稿者は ${people.toLocaleString('ja-JP')} 人です。${more}`;
}

/**
 * 録画・動画の読み取り(人ごとに本文がまとまっている)を、会場の行のもと(新しい順の1コメントずつ)にする。
 *   人の並びはページの新しい順(時刻→DOM の順)、同じ人の本文は新しい順のまま。本文の無い人は行にしない(作らない)。
 * @param {readonly any[]} authors
 * @returns {any[]}
 */
export function vodCommentsInPageOrder(authors) {
  const list = Array.isArray(authors) ? authors.slice() : [];
  list.sort((a, b) => (Number(b?.postedAtMs) || 0) - (Number(a?.postedAtMs) || 0) || (Number(b?.seq) || 0) - (Number(a?.seq) || 0));
  /** @type {any[]} */
  const out = [];
  for (const a of list) {
    const id = String(a?.id || a?.userId || '').trim();
    if (!id || !Array.isArray(a?.comments)) continue;
    for (const c of a.comments) {
      const text = String(c?.text || '').trim();
      if (!text) continue;
      out.push({
        commentId: String(c?.id || ''),
        text,
        replayTimeText: String(c?.timeText || ''),
        channelId: id,
        ...(id.startsWith('ig:') ? { handle: vodHandleOf(id) } : {}),
        ...(String(a?.login || '').trim() ? { login: String(a.login).trim() } : {}),
        name: String(a?.name || '').trim(),
        avatarUrl: String(a?.avatarUrl || '').trim(),
        postedAtMs: Number(a?.postedAtMs) > 0 ? Math.floor(Number(a.postedAtMs)) : 0,
        ...(Number(c?.writtenAtMs) > 0 ? { writtenAtMs: Math.floor(Number(c.writtenAtMs)) } : {}),
        ...(c?.replyToName ? { replyToName: String(c.replyToName), replyLevel: 1, parentId: String(c.parentId || '') } : {}),
        ...(c?.paid || c?.giftName ? { paid: true, giftName: String(c.giftName || ''), amount: Number(c.amount) > 0 ? Number(c.amount) : 0, ...(Number(c.giftCount) > 1 ? { giftCount: Number(c.giftCount) } : {}) } : {}),
        ...(c?.parentId ? { parentId: c.parentId } : {}),
        ...(c?.likeCount != null ? { likeCount: c.likeCount } : {}),
        ...(c?.replyCount != null ? { replyCount: c.replyCount } : {}),
        ...(c?.isCreator ? { isCreator: true } : {}),
        ...(c?.verified ? { verified: true } : {}),
        ...(c?.postedAtKnown ? { postedAtKnown: true } : {}),
      });
    }
  }
  return out;
}

/**
 * 録画の頭: 投稿者はライブと同じ配信者カード(broadcasterHead.js・横の欄の一番上)。名前が無いときは題だけ。
 * @param {ReturnType<typeof buildVodVideoWatchCardModel> | null | undefined} model
 * @returns {string}
 */
export function vodVideoWatchCardHeadHtml(model) {
  if (!model || model.kind !== 'video' || !PLATFORMS.has(String(model.platform || ''))) return '';
  const ownerPage = vodOwnerPage(model.platform, model.ownerId);
  const card = broadcasterHeadHtml({
    // 名前が読めないときは、ページを作れる ID(Kick のチャンネル名など)をそのまま名前にする
    name: model.ownerName || (ownerPage.pageUrl ? model.ownerId : ''),
    pageUrl: ownerPage.pageUrl,
    iconUrl: model.ownerIconUrl,
    followLabel: ownerPage.followLabel,
    count: model.broadcasterCount,
    platform: model.platform,
    title: model.title,
  });
  if (card) return card;
  const t = String(model.title || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return t ? `<p class="nlsb-video-watch-card__video-title">${t}</p>` : '';
}

/**
 * Instagram のリールは、ページのコメント欄を開くまでコメントが1件も届かない。横の欄から開けるようにする(viewerBehaviorBoardPaint.js が受ける)。
 * @param {any} card
 */
function openCommentsButtonHtml(card) {
  if (card.platform !== 'instagram' || card.videoAuthorCount > 0 || card.emptyHint !== VIDEO_GRID_EMPTY_HINT_SHORTS) return '';
  const loading = card.commentFeed?.loading === true;
  return `<div class="nlsb-feed-progress"><button type="button" class="nlsb-feed-progress__btn nlsb-feed-progress__btn--primary" data-open-comments${loading ? ' disabled' : ''}>${loading ? 'コメントを読み込み中…' : 'コメントを読む'}</button></div>`;
}

/**
 * @param {ReturnType<typeof buildVodVideoWatchCardModel> | null | undefined} model
 * @param {{ head?: boolean }} [opts] head:false = 頭(配信者カード)は呼び出し側が数字の上に置く
 * @returns {string}
 */
export function vodVideoWatchCardInnerHtml(model, opts = {}) {
  if (!model || model.kind !== 'video' || !PLATFORMS.has(String(model.platform || ''))) return '';
  const esc = (/** @type {unknown} */ s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const views = model.viewCountText
    ? `<p class="nlsb-video-watch-card__views"><span class="nlsb-video-watch-card__label">再生</span> ${esc(model.viewCountText)}</p>`
    : '';
  // そのサービスの呼び方(ツイキャスは「この録画のデータ」・ABEMA は「この見逃し視聴のデータ」)
  const title = vodVideoWatchCardTitle(model.platform);
  const descHtml = model.description
    ? `<details class="nlsb-video-watch-card__desc"><summary>概要</summary><p style="white-space:pre-wrap">${esc(model.description)}</p></details>`
    : '';
  // 前に開いたときの記録も足したカード(videoRecordedCard.js)は、上の「記録」・会場と同じ全部の人数で言う
  const card = /** @type {any} */ (model);
  const openButton = openCommentsButtonHtml(card);
  const summary = card.recordKey && model.videoAuthorCount > 0 ? authorsSummary('このPCに記録した', model.videoAuthorCount, Number(card.readComments) || 0) : videoGridHintWhileFeed(model.recordedSummary, card.commentFeed);
  return (
    `<section class="nlsb-video-watch-card" data-video-id="${esc(model.videoId)}" data-platform="${esc(model.platform)}" aria-label="${esc(title)}">` +
    (opts.head === false ? '' : vodVideoWatchCardHeadHtml(model)) +
    descHtml +
    openButton +
    viewerBehaviorBoardInnerHtml(model.behavior) +
    `<h2 class="nlsb-video-watch-card__title">${esc(title)}</h2>` +
    // 横の欄では同じ数字が一番上の札(videoTopStats.js)に出ているので、ここでは繰り返さない
    (opts.head === false ? '' : views + videoFactsLineHtml(model.facts, likesLabelFor(model.platform))) +
    // 開くボタンがあるあいだは、同じことを言う案内を出さない。開いても届かなかったときは、ページで押す物を案内する
    (!summary || (openButton && card.commentFeed?.needsOpen !== true) ? '' : `<p class="nlsb-video-watch-card__recorded">${esc(summary)}</p>`) +
    `</section>`
  );
}
