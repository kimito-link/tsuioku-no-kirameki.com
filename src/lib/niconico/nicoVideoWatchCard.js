/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の通常動画ページに出すカードの文言と HTML
 * 【この箱に入らないもの】fetch / storage / chrome.* / 新しい Observer
 * 【書けるstorageキー】なし
 * 【正本宣言】ニコ動の通常動画カードに出す言葉はこのファイル（視聴者の行動は viewerBehavior.js）
 */

import { normalizeVideoFacts, videoFactsLineHtml } from '../videoWatch/videoFacts.js';
import { attachRepliesToPeople, buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml, VIEWER_BEHAVIOR_GRID_CAP } from '../viewerBehavior.js';
import { videoCommentRowsForStore, videoCommentReadCount } from '../videoWatch/videoCommentRows.js';
import { NICO_VIDEO_COMMENT_ROWS_CAP } from './nicoVideoComments.js';
import { isNicoNumericUserId } from './nicoVideoWatchMeta.js';
import { attachVideoCommentsToPeople } from '../videoWatch/videoCommentDetail.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml } from './nicoVideoVenueHtml.js';

export const NICO_VIDEO_WATCH_CARD_TITLE = 'この動画のデータ';

/**
 * @param {{
 *   videoId?: string,
 *   title?: string,
 *   viewCount?: number | null,
 *   ownerId?: string,
 *   ownerName?: string,
 *   ownerIconUrl?: string,
 *   description?: string,
 *   recorded?: { streamCount?: number, itemCount?: number },
 *   videoAuthors?: readonly { userId?: string, name?: string, commentCount?: number, postedAtMs?: number }[],
 *   livePeople?: Record<string, any> | Map<string, any> | null,
 *   historyReady?: boolean,
 *   nowMs?: number,
 *   videoComments?: readonly any[],
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown },
 *   spend?: any,
 *   takeHome?: any,
 *   totalGiftPoint?: number | null,
 * }} input
 */
export function buildNicoVideoWatchCardModel(input) {
  const src = input && typeof input === 'object' ? input : {};
  // v0.1.2241: 読めなかった(null)を 0 回にしない(Number(null) は 0)
  const viewCount = src.viewCount != null && String(src.viewCount) !== '' && Number.isFinite(Number(src.viewCount)) && Number(src.viewCount) >= 0
    ? Math.floor(Number(src.viewCount))
    : null;
  const recorded = src.recorded && typeof src.recorded === 'object' ? src.recorded : {};
  const streamCount = Math.max(0, Math.floor(Number(recorded.streamCount) || 0));
  const itemCount = Math.max(0, Math.floor(Number(recorded.itemCount) || 0));
  const authors = Array.isArray(src.videoAuthors) ? src.videoAuthors : [];
  const numericAuthors = authors.filter((a) => isNicoNumericUserId(a?.userId));
  const rawHist = src.livePeople;
  const histCount = rawHist instanceof Map ? rawHist.size : rawHist && typeof rawHist === 'object' ? Object.keys(rawHist).length : 0;
  const historyReady = src.historyReady != null ? !!src.historyReady : streamCount > 0 || histCount > 0;
  // v0.1.2280: 本文・再生位置・ニコる・>>番号・ギフト・ニコニ広告(nicoVideoComments.js)を、YouTube 動画と同じく人に付ける
  const visiblePeople = attachRepliesToPeople(authors.map((a) => ({
      id: String(a?.userId || '').trim(),
      name: String(a?.name || '').trim(),
      avatarUrl: String(a?.avatarUrl || '').trim(),
      commentCount: a?.commentCount,
      giftCount: a?.giftCount,
      knownAmountJpy: a?.knownAmountJpy,
      at: a?.postedAtMs,
      // v0.1.2280: 並びだけに使う「表示の古さ」(nicoVideoComments.js)。ギフト・ニコニ広告の人が上限で切られないように
      ageMs: a?.pageAgeMs != null && Number.isFinite(Number(a.pageAgeMs)) ? Number(a.pageAgeMs) : null,
      pending: a?.pending,
      commentAnchor: String(a?.commentAnchor || a?.commentId || '').trim(),
      creatorReplies: a?.creatorReplies,
      viewerReplies: a?.viewerReplies,
      replies: a?.replies,
    })), src.videoComments);
  // v0.1.2320: YouTube 動画と同じく、読めた人は 80 人で切らず全員を札に載せる。横の欄は見える行だけ描く。
  const peopleWithComments = attachVideoCommentsToPeople(visiblePeople, src.videoComments);
  const behavior = buildViewerBehaviorBoard({
    ...(peopleWithComments.length > VIEWER_BEHAVIOR_GRID_CAP ? { cap: peopleWithComments.length } : {}),
    visiblePeople: peopleWithComments,
    historyById: rawHist || {},
    historyReady,
    nowMs: src.nowMs,
    viewCount,
    spend: src.spend || null,
    takeHome: src.takeHome || null,
    platform: 'niconico',
    contentKind: 'video',
  });
  // v0.1.2263: 記録が無いときに「まだ記録していません」と否定から入らない(何も出さない)
  let recordedSummary = '';
  if (streamCount > 0) {
    recordedSummary = `この投稿者の配信を、このPCで ${streamCount.toLocaleString('ja-JP')} 本記録しています（コメント合計 ${itemCount.toLocaleString('ja-JP')} 件）。`;
  } else if (histCount > 0) {
    recordedSummary = `この投稿者の配信や動画で、このPCに残っている人が ${histCount.toLocaleString('ja-JP')} 人います。いま見えているコメントと照合します。`;
  }
  const matched = numericAuthors.filter((a) => {
    if (!rawHist) return false;
    const id = String(a.userId);
    return rawHist instanceof Map ? rawHist.has(id) : Object.prototype.hasOwnProperty.call(rawHist, id);
  });
  return {
    videoId: String(src.videoId || '').trim(),
    kind: 'video',
    platform: 'niconico',
    title: String(src.title || '').replace(/\s+/g, ' ').trim(),
    description: String(src.description || '').trim().slice(0, 1500),
    viewCount,
    viewCountText: viewCount == null ? '—' : `${viewCount.toLocaleString('ja-JP')} 回`,
    ownerId: String(src.ownerId || '').trim(),
    ownerName: String(src.ownerName || '').replace(/\s+/g, ' ').trim(),
    ownerIconUrl: (() => {
      const explicit = String(src.ownerIconUrl || '').trim();
      if (/^https:\/\//.test(explicit)) return explicit.slice(0, 500);
      const oid = String(src.ownerId || '').trim();
      if (/^\d+$/.test(oid)) {
        const numId = Number(oid);
        if (Number.isSafeInteger(numId) && numId > 0) {
          return `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/${Math.floor(numId / 10000)}/${numId}.jpg`;
        }
      }
      return '';
    })(),
    recordedStreams: streamCount,
    recordedComments: itemCount,
    recordedSummary,
    facts: normalizeVideoFacts(src.facts),
    videoAuthorCount: authors.length,
    matchedCount: matched.length,
    behavior,
    // v0.1.2280: 横の欄に描く「動画の会場」(席+吹き出し+空気の帯)。計器はここの数を「出ている数」に使う
    venue: buildNicoVideoVenue(behavior),
    // v0.1.2320: 控えと「記録」用。ページがすでに読んだコメントの分だけ(新しい通信はしない)。保存時は札だけ 80 人に小さくする
    videoRows: videoCommentRowsForStore(
      (Array.isArray(src.videoComments) ? src.videoComments : []).map((c) => {
        if (!c || typeof c !== 'object') return c;
        const userId = String(c.userId || '').trim();
        return userId && !String(c.channelId || '').trim() ? { ...c, channelId: userId } : c;
      }),
      {
        videoId: String(src.videoId || '').trim(),
        platform: 'niconico',
        cap: NICO_VIDEO_COMMENT_ROWS_CAP,
      },
    ),
    readComments: videoCommentReadCount(src.videoComments),
    // v0.1.2280: ページに出ている「この動画へのギフトの合計」(ページが読んだ totalGiftPoint)。読めなければ出さない
    totalGiftPoint: src.totalGiftPoint != null && Number.isFinite(Number(src.totalGiftPoint)) && Number(src.totalGiftPoint) >= 0 ? Math.floor(Number(src.totalGiftPoint)) : null,
  };
}

/**
 * @param {ReturnType<typeof buildNicoVideoWatchCardModel> | null | undefined} model
 * @returns {string}
 */
export function nicoVideoWatchCardInnerHtml(model) {
  if (!model || model.kind !== 'video') return '';
  const esc = (/** @type {unknown} */ s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const ownerIconUrl = /^https:\/\//.test(String(model.ownerIconUrl || '').trim()) ? String(model.ownerIconUrl).trim() : '';
  const ownerIcon = ownerIconUrl
    ? `<img class="nlsb-video-watch-card__channel-icon" src="${esc(ownerIconUrl)}" alt="" width="24" height="24" loading="lazy" referrerpolicy="no-referrer" style="width:24px;height:24px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:4px">`
    : '';
  const ownerNameHtml = model.ownerName
    ? (/^\d+$/.test(String(model.ownerId || '').trim())
      ? `<a href="https://www.nicovideo.jp/user/${esc(model.ownerId)}" target="_blank" rel="noopener noreferrer">${esc(model.ownerName)}</a>`
      : esc(model.ownerName))
    : '';
  const ownerLine = ownerNameHtml || ownerIcon
    ? `<p class="nlsb-video-watch-card__channel" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">${ownerIcon}${ownerNameHtml}</p>`
    : '';
  const videoTitleHtml = model.title ? `<p class="nlsb-video-watch-card__video-title">${esc(model.title)}</p>` : '';
  const descHtml = model.description
    ? `<details class="nlsb-video-watch-card__desc"><summary>概要</summary><p style="white-space:pre-wrap">${esc(model.description)}</p></details>`
    : '';
  return (
    `<section class="nlsb-video-watch-card" data-video-id="${esc(model.videoId)}" data-platform="niconico" aria-label="${esc(NICO_VIDEO_WATCH_CARD_TITLE)}">` +
    videoTitleHtml +
    ownerLine +
    descHtml +
    // v0.1.2301: 開いた瞬間に来てくれた人の顔が見えるよう、顔一覧をコメント本文（動画の会場）より先に置く。
    viewerBehaviorBoardInnerHtml(model.behavior) +
    nicoVideoVenueInnerHtml(/** @type {any} */ (model).venue || null) +
    `<h2 class="nlsb-video-watch-card__title">${esc(NICO_VIDEO_WATCH_CARD_TITLE)}</h2>` +
    `<p class="nlsb-video-watch-card__views"><span class="nlsb-video-watch-card__label">再生</span> ${esc(model.viewCountText)}</p>` +
    videoFactsLineHtml(/** @type {any} */ (model).facts) +
    (/** @type {any} */ (model).totalGiftPoint != null ? `<p class="nlsb-video-watch-card__gift"><span class="nlsb-video-watch-card__label">ギフト（ページの合計）</span> ${esc(Number(/** @type {any} */ (model).totalGiftPoint).toLocaleString('ja-JP'))}pt</p>` : '') +
    (model.recordedSummary ? `<p class="nlsb-video-watch-card__recorded">${esc(model.recordedSummary)}</p>` : '') +
    `</section>`
  );
}
