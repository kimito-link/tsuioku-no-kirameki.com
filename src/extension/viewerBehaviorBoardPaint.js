import { REPLAY_COMPOSE_SELECTORS } from '../lib/replayCompose.js';
import { applyVideoComposeMark, VIDEO_COMPOSE_ATTR } from '../lib/videoWatch/videoPanelCompose.js';
import { readSavedVideoCard } from '../lib/videoWatch/readSavedVideoCard.js';
/**
 * 視聴者の行動ボードを、既にある storage の変化だけを見て塗る。
 * 新しいタイマー・Observer・通信は使わない。会場の数字は触らない。
 */
import { KEY_VIEWER_BEHAVIOR_BOARD, KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_LAST_WATCH_URL } from '../lib/storageKeys.js';
import { hydrateViewerBehaviorLiveLayout, onVideoInfluenceChange } from './viewerBehaviorLiveLayout.js';
import { hydrateVideoWatchCardBehavior } from '../lib/videoWatch/videoWatchCardStorage.js';
import { videoWatchCardArchiveKey } from '../lib/videoWatch/videoCommentArchive.js';
import { createArchiveReadPacer, createVideoRosterKeeper, videoRosterArchiveReply } from '../lib/videoWatch/videoBoardArchiveHydrate.js';
import { onNegativeVisibilityChange } from '../lib/moodPrefs.js';
import { hydrateNicoVideoVenueMore } from './hydrateNicoVideoVenueMore.js';
import { withVideoBoardScrollAnchor } from './popup/videoBoardScrollAnchor.js';
import { VIEWER_BEHAVIOR_PENDING_WORD } from '../lib/viewerBehavior.js';
import { reactionHeatCss } from '../lib/videoWatch/reactionHeat.js';
import { wireVideoLanePersonDetail } from './wireVideoLanePersonDetail.js';
import { videoIdentityFromUrl, videoCardWrapMatchesIdentity, videoPageUrlOfTab, nonYoutubeVideoPageUrl } from '../lib/videoWatch/videoIdentity.js';
import { ytVideoWatchCardHeadHtml, ytVideoWatchCardInnerHtml } from '../lib/youtube/ytVideoWatchCard.js';
import { nicoVideoWatchCardHeadHtml, nicoVideoWatchCardInnerHtml } from '../lib/niconico/nicoVideoWatchCard.js';
import { vodVideoWatchCardHeadHtml, vodVideoWatchCardInnerHtml } from '../lib/videoWatch/videoWatchCard.js';
import { videoTopStatsHtml, videoTopStatsModel, videoLoadState } from '../lib/videoWatch/videoTopStats.js';
import { shouldMarkVideoWatch, videoSurfacePeople } from '../lib/videoWatch/videoSurfaceRoster.js';
import { VIDEO_COMMENT_FEED_BAR_CSS, VIDEO_FEED_END_DONE, VIDEO_FEED_END_MORE, videoFeedEndLine, videoFeedPhase } from '../lib/videoWatch/videoCommentFeedBar.js';
import { COMMENT_TOPIC_TAG_CSS } from '../lib/commentTopicLabel.js';
import { VENUE_STAT_STRIP_CSS } from '../lib/venueStatStrip.js';
import { NICO_VIDEO_VENUE_CSS } from '../lib/niconico/nicoVideoVenueHtml.js';
import { summaryStorageKey, videoIdFromSummaryStorageKey } from '../lib/youtube/ytSplitPersist.js';
import { sendYtCommentFeedSignal } from '../lib/youtube/ytCommentFeedTabSignal.js';
import { youtubeVideoIdFromUrl } from '../lib/youtube/youtubeExportTabMatch.js';
import { createYtVideoAutoFeedController } from '../lib/youtube/ytVideoAutoFeed.js';
import { syncVoiceButtonLabel } from '../lib/voiceButtonLabel.js';

export const VIEWER_BEHAVIOR_BOARD_EL_ID = 'nlsb-viewer-behavior-board';
export const VIEWER_BEHAVIOR_BOARD_STYLE_ID = 'nlsb-viewer-behavior-board-style';

/**
 * @param {string} rootSel
 * @param {'overlay' | 'flow'} [_placement] 配置(今はどの配置でも同じ流れの中に置く)
 * @returns {string}
 */
export function viewerBehaviorBoardStyleText(rootSel, _placement = 'overlay') {
  // ページのコメント欄や映像の上に浮かせない。どの配置でも自分の欄の中の流れにする。
  const box = 'position:relative;z-index:2;max-width:100%;margin:0 0 8px;max-height:none;';
  return (
    rootSel + '{' + box +
      'font:13px/1.45 system-ui,sans-serif;color:#1b1b1b;background:rgba(255,252,245,.96);' +
      'border:1px solid rgba(80,60,20,.28);border-radius:10px;padding:8px 10px;' +
      'box-shadow:none;pointer-events:auto;box-sizing:border-box;' +
    '}' +
    rootSel + ' .nlsb-viewer-behavior__title,' +
    rootSel + ' .nlsb-video-watch-card__title{margin:0 0 4px;font-size:13px;font-weight:700;}' +
    // v0.1.2313: 一番上の数字(ライブと同じ部品)と顔の一覧のあいだを少しあける
    rootSel + ' [data-nl-video-top-stats]{margin:0 0 8px;grid-template-columns:repeat(2,minmax(0,1fr));}' +
    // 数字のすぐ下の話題と場の空気。何件読んだかは真上の「記録」の札が言うので、ここでは繰り返さない
    rootSel + ' [data-nl-video-top-stats] + .nlsb-atm--light{margin:0 0 8px;}' +
    rootSel + ' [data-nl-video-top-stats] + .nlsb-atm .nlsb-topics__honest{display:none;}' +
    // 小さい数字は中身の幅で並べ、余った幅を分け合う(「長さ」だけ次の段に落ちない)
    rootSel + ' .nl-official-nico-stats__row{display:flex;flex-wrap:wrap;}' +
    rootSel + ' .nl-official-nico-stats__chip{flex:1 1 auto;min-width:0;}' +
    rootSel + ' .nlsb-video-watch-card__unread{margin:-2px 0 6px;font-size:11px;line-height:1.35;color:#8a5a00;}' +
    rootSel + ' p{margin:0 0 6px;}' +
    rootSel + ' p:last-child{margin-bottom:0;}' +
    rootSel + ' .nlsb-viewer-behavior{margin-bottom:0;}' +
    rootSel + ' .nlsb-video-watch-card .nlsb-viewer-behavior{margin-bottom:8px;}' +
    rootSel + ' .nlsb-viewer-behavior__summary-btn{display:block;width:100%;margin:0;padding:4px 0;border:0;background:transparent;font:inherit;font-weight:600;text-align:left;cursor:pointer;color:inherit;}' +
    rootSel + ' .nlsb-viewer-behavior__grid{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;max-height:168px;overflow:auto;}' +
    rootSel + ' .nlsb-viewer-behavior__tile{position:relative;width:40px;height:40px;padding:0;border:1px solid rgba(80,60,20,.2);border-radius:8px;background:#fff8ee;cursor:pointer;overflow:hidden;}' +
    rootSel + ' .nlsb-viewer-behavior__tile img{width:40px;height:40px;object-fit:cover;display:block;}' +
    rootSel + ' .nlsb-viewer-behavior__tile .nlsb-viewer-behavior__jump{display:none;}' +
    rootSel + ' .nlsb-viewer-behavior__tile--anon{display:flex;align-items:center;justify-content:center;flex-direction:column;font-size:10px;font-weight:700;}' +
    rootSel + ' .nlsb-viewer-behavior__anon-badge{font-size:14px;}' +
    rootSel + ' .nlsb-viewer-behavior__pending-toggle{margin:0 0 6px;padding:6px 14px;font:inherit;font-size:12px;font-weight:700;color:#5a4a32;background:#fff8ee;border:1px solid rgb(80 60 20 / 30%);border-radius:999px;cursor:pointer;}' +
    rootSel + ' .nlsb-viewer-behavior__pending-toggle[aria-pressed="true"]{color:#fff;background:#5a4a32;}' +
    rootSel + ' .nlsb-viewer-behavior__detail{margin:6px 0 0;padding:6px 0 0;border-top:1px solid rgba(80,60,20,.12);font-size:12px;}' +
    rootSel + ' .nlsb-person-detail{margin:0;}' +
    rootSel + ' .nlsb-person-detail p{margin:0 0 4px;}' +
    rootSel + ' .nlsb-person-detail__name{font-weight:700;}' +
    rootSel + ' .nlsb-person-detail__replies{margin:6px 0;}' +
    rootSel + ' .nlsb-person-detail__replies ul{margin:0;padding-left:1.2em;}' +
    // 2026-12-09: 返信はコメントの下にぶら下げる(顔・名前・@ハンドル・✓の1行+本文)
    rootSel + ' .nlsb-person-detail__reply-texts{list-style:none;margin:2px 0 4px;padding:0 0 0 8px;border-left:2px solid #93c5fd;}' +
    rootSel + ' .nlsb-person-detail__reply-line{margin:3px 0;}' +
    rootSel + ' .nlsb-person-detail__reply-body{display:block;padding-left:22px;}' +
    rootSel + ' .nlsb-person-detail__name--head .nl-reply-author__face{width:28px;height:28px;font-size:13px;}' +
    rootSel + ' .nlsb-person-detail__name--head .nl-reply-author__name{font-size:13px;}' +
    rootSel + ' .nlsb-person-detail__comeview{margin:6px 0 0;padding:4px 8px;font:inherit;font-size:12px;cursor:pointer;}' +
    rootSel + ' .nlsb-viewer-behavior--video .nlsb-viewer-behavior__pending-toggle{margin:0 0 6px;}' +
    rootSel + ' .nlsb-viewer-behavior__scope{font-size:11px;color:#5a4a32;}' +
    rootSel + ' .nlsb-viewer-behavior--pending-only .nlsb-viewer-behavior__tile:not([data-pending="1"]){display:none;}' +
    rootSel + ' .nlsb-viewer-behavior__totals{font-size:12px;}' +
    rootSel + ' .nl-story-userlane-stack{display:flex;flex-direction:column;gap:6px;margin:6px 0;}' +
    rootSel + ' .nl-story-userlane{display:flex;flex-wrap:wrap;gap:6px;align-items:flex-start;}' +
    // 2026-12-13(YouTube 動画で顔の列が揺れる): 顔の高さは 👍・💬 の札の有無と折り返しで 59〜76px とばらばらだった。
    //   見える範囲だけ顔を置く段は「行数×行の高さ」で上下の余白を決めるので、高さがそろわないと余白と実際がずれて段が伸び縮みした。
    //   札が2行に折り返しても収まる高さに全員そろえる。
    rootSel + ' .nl-story-userlane-cell{position:relative;display:inline-flex;flex-direction:column;align-items:center;width:52px;height:78px;overflow:hidden;padding:0;border:0;background:transparent;cursor:pointer;text-decoration:none;color:inherit;}' +
    rootSel + ' .nl-story-userlane-reactions{display:flex;flex-wrap:wrap;justify-content:center;gap:2px;margin-top:1px;font-size: 10px;line-height:1.15;}' +
    rootSel + ' .nl-story-userlane-avatar,.nl-story-userlane-cell img{width:40px;height:40px;object-fit:cover;border-radius:10px;display:block;}' +
    rootSel + ' .nl-story-userlane-meta{font-size:10px;line-height:1.2;text-align:center;max-width:52px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    rootSel + ' [data-live-lane-host]{max-height:none;overflow:visible;}' +
    reactionHeatCss(rootSel) +
    rootSel + ' .nl-video-stat-load{font-size:11px;font-weight:700;line-height:1.3;margin:1px 0 2px;color:#5a4a32;}' +
    rootSel + ' .nl-video-stat-load[data-load-state="done"]{color:#166534;}' +
    rootSel + ' .nl-video-stat-load[data-load-state="stopped"]{color:#b91c1c;}' +
    VIDEO_COMMENT_FEED_BAR_CSS +
    COMMENT_TOPIC_TAG_CSS +
    VENUE_STAT_STRIP_CSS +
    NICO_VIDEO_VENUE_CSS
  );
}

/**
 * @param {{
 *   document?: Document,
 *   html?: string,
 *   placement?: 'overlay' | 'flow',
 *   mountParent?: Element | null,
 *   hide?: boolean,
 * }} opts
 */

const ytVideoAutoFeed = createYtVideoAutoFeedController({
  sendSignal: (vid, mode) => {
    if (typeof chrome !== 'undefined' && chrome?.tabs?.query) {
      void sendYtCommentFeedSignal(chrome, vid, mode);
    }
  },
  isVisible: () => (typeof document === 'undefined' ? false : document.visibilityState === 'visible'),
});
// 住所が変わらない読み込み = 同じ動画のページの再読み込み(ページの中の移動なら change.url が付く)
globalThis.chrome?.tabs?.onUpdated?.addListener((_tabId, change, tab) => {
  if (change.status === 'loading' && !change.url) ytVideoAutoFeed.onPageReload(youtubeVideoIdFromUrl(/** @type {any} */ (tab).__ytUrl || tab.url || ''));
});

/**
 * DOM 上の動画カードから自動読み込み開始条件を判定する。
 * @param {Element} el
 */
function maybeAutoStartYtVideoFeed(el) {
  const allBtn = el.querySelector('[data-yt-feed="all"][data-video-id]');
  const vid = String(allBtn?.getAttribute('data-video-id') || '');
  if (!vid) return;
  const status = String(el.querySelector('.nlsb-feed-progress__status')?.textContent || '');
  const loading = Boolean(el.querySelector('.nlsb-feed-progress[aria-busy="true"]') || status.includes('読み込み中'));
  const done = /もうありません|最後まで読み込み済み/.test(status);
  const full = /ここまでです/.test(status);
  const error = /読めません|混み合|失敗/.test(status);
  ytVideoAutoFeed.maybeAutoStart({ videoId: vid, hasActionAll: Boolean(allBtn), loading, done, full, error });
}

/**
 * @param {HTMLElement & { __nlsbBoard?: any }} box
 */
export function bindViewerBehaviorBoardEvents(box) {
  if (!box || box.getAttribute('data-nlsb-bound') === '1') return;
  box.setAttribute('data-nlsb-bound', '1');
  box.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t) return;
    const jump = t.closest('[data-comment-jump]');
    if (jump) {
      ev.preventDefault();
      ev.stopPropagation();
      const id = String(jump.getAttribute('data-comment-jump') || '').trim();
      if (!id) return;
      const doc = box.ownerDocument;
      let el = null;
      try {
        el = doc.querySelector(`[comment-id="${CSS.escape(id)}"], [data-comment-id="${CSS.escape(id)}"]`);
      } catch {
        el = doc.querySelector(`[comment-id="${id}"]`);
      }
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        return;
      }
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
          chrome.runtime.sendMessage({ type: 'NLS_SCROLL_TO_VIDEO_COMMENT', commentId: id });
        }
      } catch {
        /* ページ側に届かなくてもボードは残す */
      }
      return;
    }
    if (t.closest('[data-open-comments]')) {
      lastInstalledBoard?.askPageToReread(true);
      return;
    }
    // v0.1.2308: 横の欄の「コメントを全部読む/止める」。会場と同じ合図を、その動画を開いているタブへ送るだけ(通信は視聴ページ側)
    const feedBtn = t.closest('[data-yt-feed]');
    if (feedBtn) {
      ev.preventDefault();
      const mode = String(feedBtn.getAttribute('data-yt-feed') || '');
      const vid = String(feedBtn.getAttribute('data-video-id') || '');
      if (mode === 'all' || mode === 'stop' || mode === 'more') {
        ytVideoAutoFeed.onUserSignal(vid, mode);
        void sendYtCommentFeedSignal(typeof chrome !== 'undefined' ? chrome : null, vid, mode);
      }
      return;
    }
    const summary = t.closest('[data-summary-toggle]');
    if (summary) {
      ev.preventDefault();
      const section = box.querySelector('.nlsb-viewer-behavior');
      const body = box.querySelector('.nlsb-viewer-behavior__body');
      if (!section || !body) return;
      const open = section.getAttribute('data-collapsed') !== '1';
      const next = !open;
      section.setAttribute('data-collapsed', next ? '0' : '1');
      summary.setAttribute('aria-expanded', next ? 'true' : 'false');
      if (next) body.removeAttribute('hidden');
      else body.setAttribute('hidden', '');
      return;
    }
    const pend = t.closest('[data-pending-toggle]');
    if (pend) {
      ev.preventDefault();
      const section = box.querySelector('.nlsb-viewer-behavior');
      if (!section) return;
      const on = section.classList.toggle('nlsb-viewer-behavior--pending-only');
      pend.setAttribute('aria-pressed', on ? 'true' : 'false');
      pend.textContent = on ? '全員を見る' : `${VIEWER_BEHAVIOR_PENDING_WORD}だけ見る`;
      const board = box.__nlsbBoard;
      if (board) {
        try { hydrateViewerBehaviorLiveLayout(box, board, { document: box.ownerDocument, pendingOnly: on }); } catch { /* 要約は残す */ }
      }
      return;
    }
  });
}

/**
 * 進捗バーに、まだ読んでいない件数があるか(20 / 338 のように続きボタンが消えていても)。
 * @param {Element} el
 */
function videoFeedRemaining(el) {
  const bar = el.querySelector('[role="progressbar"]');
  const nowN = Number(bar?.getAttribute('aria-valuenow'));
  const maxN = Number(bar?.getAttribute('aria-valuemax'));
  return Number.isFinite(nowN) && Number.isFinite(maxN) && maxN > nowN && nowN >= 0;
}

/**
 * v0.1.2354: 横の欄の動画の会場を一番下まで送ったら、コメントの続きを 1 ページだけ頼む('all' は使わない)。
 *   結果は3つ。'started'(今頼んだ) / 'inflight'(読み込み中・頼まない) / 'done'(もう続きは無い) / 'failed'(失敗が確定)。
 *   YouTube: 「続きを読む」か、読み込み済みがページの件数より少ないときだけ more。読み込み中は inflight(終わりにしない)。
 *   失敗の表示(読めません・混み合)を見ているだけは 'failed' で、ここでは送らない。待ちのあとや手動は opts.issue で新しい more を出す。
 *   ほかの動画(ニコ動・録画): 既存の「ページを読み直して」を1回。ページが持つ分は既に出ているので繰り返さない。
 * @param {Element} el
 * @param {{ issue?: boolean }} [opts] issue=true のときだけ、失敗の表示が残っていても新しい more を送る
 * @returns {'started' | 'inflight' | 'failed' | 'done'}
 */
export function askVideoCommentsMore(el, opts = {}) {
  const issue = !!(opts && typeof opts === 'object' && opts.issue === true);
  const status = String(el.querySelector('.nlsb-feed-progress__status')?.textContent || '');
  // 読み込み中(ボタンが消えている)は「終わり」ではなく「途中」。頼まず、数えもしない
  if (el.querySelector('.nlsb-feed-progress[aria-busy="true"]') || status.includes('読み込み中')) return 'inflight';
  const yt = el.querySelector('[data-yt-feed], .nlsb-feed-progress');
  if (yt) {
    const failed = /読めません|混み合/.test(status);
    // 前の結果を見ているだけ(issue なし)は送らない。同じ失敗表示を読み直して回数だけ増やす、にはしない
    if (failed && !issue) return 'failed';
    if (/もうありません|ここまでです|最後まで読み込み済み/.test(status)) return 'done';
    const btn = el.querySelector('[data-yt-feed="more"][data-video-id]');
    const vid = String(btn?.getAttribute('data-video-id') || el.querySelector('[data-video-id]')?.getAttribute('data-video-id') || '');
    const remain = videoFeedRemaining(el);
    if ((btn || remain || (issue && failed)) && /^[A-Za-z0-9_-]{11}$/.test(vid)) {
      void sendYtCommentFeedSignal(typeof chrome !== 'undefined' ? chrome : null, vid, 'more');
      return 'started';
    }
    if (remain) return 'inflight';
    return 'done';
  }
  // コメントの続きを読む仕組みが無いページ(ニコ動・録画): ページに読み直してもらうだけ。ページが持つ分は既に出ているので繰り返さない
  try { lastInstalledBoard?.askPageToReread(true); } catch { /* 頼めなくても一覧は残す */ } // v0.1.2369: 下まで送ったので、続きがあるサービス(Twitch 録画)は次の 1 ページも足す
  // 読めずに止まっている間は、失敗として数えさせる(間をあけ、続けて失敗したら自動では頼まない)
  return videoFeedPhase(/** @type {any} */ (el).__nlsbCommentFeed) === 'failed' ? 'failed' : 'done';
}

/** 一番下の 1 行。カードが読み込みの状態を持たないときは、進捗バーの残りで見る @param {any} el */
function boardEndLine(el) {
  const feed = el.__nlsbCommentFeed;
  if (feed && Object.keys(feed).length) return videoFeedEndLine(el.__nlsbUnreadReplies > 0 ? { ...feed, unreadReplies: el.__nlsbUnreadReplies } : feed);
  return hasMoreVideoComments(el) ? { text: VIDEO_FEED_END_MORE, kind: /** @type {const} */ ('feed') } : { text: VIDEO_FEED_END_DONE, kind: /** @type {const} */ ('done') };
}

/** v0.1.2354: YouTube のコメントの続きがまだあるか(読み込み中・進捗が残っているあいだも「ある」) @param {Element} el */
export function hasMoreVideoComments(el) {
  return !!el.querySelector('[data-yt-feed="more"][data-video-id], [data-yt-feed="stop"]') || videoFeedRemaining(el);
}

/**
 * @param {{ document?: Document | null, html?: string, hide?: boolean, placement?: 'overlay' | 'flow', board?: any, card?: any, videoKey?: string, collapsed?: boolean, mountParent?: Element | null }} [opts]
 */
export function paintViewerBehaviorBoardEl(opts = {}) {
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  const existing = doc.getElementById(VIEWER_BEHAVIOR_BOARD_EL_ID);
  const html = String(opts.html || '');
  if (opts.hide || !html) {
    existing?.remove();
    return;
  }
  if (!doc.getElementById(VIEWER_BEHAVIOR_BOARD_STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = VIEWER_BEHAVIOR_BOARD_STYLE_ID;
    st.textContent = viewerBehaviorBoardStyleText('#' + VIEWER_BEHAVIOR_BOARD_EL_ID, opts.placement || 'overlay');
    (doc.head || doc.documentElement).appendChild(st);
  }
  // 絵文字の名前と絵の対応は、文字を描く前に渡す。あとから渡すと、次に描くまで名前の文字で出る
  if (opts.videoKey && opts.board?.emotes?.length) /** @type {any} */ (globalThis).__nlNoteVideoEmotes?.(opts.videoKey, opts.board.emotes);
  const afterPaint = (/** @type {any} */ el) => {
    bindViewerBehaviorBoardEvents(el);
    // 動画のタイルは詳細を横の欄に出す。ライブの発言一覧クリックは popup-entry の既存配線のまま。
    if (opts.board) {
      try {
        el.__nlsbBoard = opts.board;
        el.__nlsbCommentFeed = opts.card?.commentFeed || null;
        el.__nlsbUnreadReplies = Number(opts.card?.unreadReplies) || 0;
        const people = opts.board.contentKind === 'video' ? videoSurfacePeople(opts.board.rows).length : 0;
        if (people > 0) el.dataset.nlSurfacePeople = String(people);
        else delete el.dataset.nlSurfacePeople;
        hydrateViewerBehaviorLiveLayout(el, opts.board, { document: doc });
        hydrateNicoVideoVenueMore(el, { onReachEnd: (intent) => askVideoCommentsMore(el, intent), endLine: () => boardEndLine(el) });
      } catch { /* 帯とレーンが出せなくても要約は残す */ }
    }
    // 配信者カードの顔が読めなければ、ライブと同じ「未取得」の札にする(白い丸を残さない)
    for (const img of el.querySelectorAll('img.nl-caster-banner__icon')) {
      if (img.dataset.nlErrBound === '1') continue;
      img.dataset.nlErrBound = '1';
      const toFallback = () => { const fb = img.dataset.fallbackSrc; if (fb && img.getAttribute('src') !== fb) img.src = fb; };
      img.addEventListener('error', toFallback, { once: true });
      if (img.complete && img.naturalWidth === 0) toFallback();
    }
    try { wireVideoLanePersonDetail(el, { board: opts.board, document: doc }); } catch { /* 詳細が出なくてもカードは残す */ }
    // ライブの応援件数(#count)は動画では隠している。記録の件数を同じ要素へ写す(再読み込みの件数確認が読める)。
    try { mirrorVideoRecordedToHeroCount(doc, opts.card); } catch { /* 件数が書けなくてもカードは残す */ }
    try { maybeAutoStartYtVideoFeed(el); } catch { /* 自動読み込みが始められなくてもカードは残す */ }
    if (opts.collapsed === true) {
      const section = el.querySelector('.nlsb-viewer-behavior');
      const body = el.querySelector('.nlsb-viewer-behavior__body');
      const btn = el.querySelector('[data-summary-toggle]');
      if (section) section.setAttribute('data-collapsed', '1');
      if (body) body.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  };
  if (existing) {
    withVideoBoardScrollAnchor(existing, () => {
      if (existing.innerHTML !== html) existing.innerHTML = html;
      afterPaint(existing);
    });
    return;
  }
  const box = doc.createElement('div');
  box.id = VIEWER_BEHAVIOR_BOARD_EL_ID;
  box.innerHTML = html;
  afterPaint(box);
  const parent = opts.mountParent || doc.body || doc.documentElement;
  if (opts.placement === 'flow' && parent && parent.firstChild) {
    const notice = typeof parent.querySelector === 'function' ? parent.querySelector('#whatsNewNotice') : null;
    if (notice && notice.nextSibling) parent.insertBefore(box, notice.nextSibling);
    else parent.insertBefore(box, parent.firstChild);
  } else {
    parent.appendChild(box);
  }
}

/**
 * 動画の身元(videoIdentity.js)で照合する。書く側(視聴ページ)と同じ関数で作った鍵なので、サービスが増えてもずれない。
 * @param {{ videoId?: string, card?: any }} wrap
 * @param {import('../lib/videoWatch/videoIdentity.js').VideoIdentity | null} identity
 * @param {'youtube' | 'niconico'} slot
 * @returns {string}
 */
function videoCardHtmlIfMatches(wrap, identity, slot) {
  if (!wrap || typeof wrap !== 'object') return '';
  if (!videoCardWrapMatchesIdentity(wrap, identity, slot)) return '';
  const noHead = { head: false };
  const html = slot === 'niconico' ? nicoVideoWatchCardInnerHtml(wrap.card, noHead) : ytVideoWatchCardInnerHtml(wrap.card, noHead);
  const head = slot === 'niconico' ? nicoVideoWatchCardHeadHtml(wrap.card) : ytVideoWatchCardHeadHtml(wrap.card);
  // v0.1.2313: 一番上にライブと同じ形の「記録・再生数」と小さな数字の並び(横の欄だけ・ページ側のカードは変えない)
  // 2026-12-07: その上に配信者カード(ライブの #casterBanner と同じ位置・同じ形)
  return html ? head + videoTopStatsHtml(wrap.card) + html : '';
}

/**
 * @param {{ videoId?: string, card?: any }} wrap
 * @param {import('../lib/videoWatch/videoIdentity.js').VideoIdentity | null} identity
 */
function vodCardHtmlIfMatches(wrap, identity) {
  if (!wrap || typeof wrap !== 'object') return '';
  if (!videoCardWrapMatchesIdentity(wrap, identity, 'vod')) return '';
  const html = vodVideoWatchCardInnerHtml(wrap.card, { head: false });
  return html ? vodVideoWatchCardHeadHtml(wrap.card) + videoTopStatsHtml(wrap.card) + html : '';
}

/** 動画ページを前に出しているとき、横の欄のライブ用の数字(同時視聴・来場・経過など)を隠す印 */
export const VIDEO_WATCH_ROOT_ATTR = 'data-nl-video-watch';
/** どの動画カードを塗ったか(youtube-video / vod-video / niconico-video)。印と一緒に付け外しする */
export const VIDEO_WATCH_SOURCE_ATTR = 'data-nl-video-source';
export const VIDEO_WATCH_HIDE_STYLE_ID = 'nlsb-video-watch-hide-live-stats';
/**
 * 動画には「いま何人」が無い。ライブ用の枠を出すと「読み込み中」のまま止まって見える(0.1.2239 実機・全 7 ページ)。
 * 行や枠は足さず、既存の枠を隠すだけ。ライブのページでは印が付かないので何も変わらない。
 * v0.1.2245: ライブ用の「記録 0 応援コメント」の札・りんくのイベント順位の一言(#nlEventStanding)・
 *   下の「応援 0 コメント／まだ応援コメントがないのだ…」の欄(section.nl-stats)も、動画ページでは隠す。
 *   どれも前に見ていたライブ配信のもので、動画のカード(人が並ぶ)と食い違って見えた(Twitch の動画で「りんく: YouTube には…」)。
 */
export const VIDEO_WATCH_HIDE_LIVE_STATS_CSS =
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #watchConcurrentCard,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #liveStatCards .nl-official-nico-stats__row,` +
  // 影響力の段だけは残す(中身はいまの動画のコメントの人・popup-entry.js の paintInfluenceRankingLane)
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #liveStatCards > :not(#influenceRankingSection),` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #nlEventStanding,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] section.nl-stats,` +
  // v0.1.2263(りんく 11-27 監査): 動画ページでは「配信ページが見つかりません」の箱も出さない
  // 発言欄は、公式にコメント欄がある動画だけに出す(videoPanelCompose.js)
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #noWatchRankingHint,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] #topSupportRankStrip,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"]:not([${VIDEO_COMPOSE_ATTR}]) #commentInput,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"]:not([${VIDEO_COMPOSE_ATTR}]) .nl-cheer-palette-wrapper,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"]:not([${VIDEO_COMPOSE_ATTR}]) #postCommentBtn,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"]:not([${VIDEO_COMPOSE_ATTR}]) #postStatus,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"] .nl-record-nav-hint{display:none !important;}` +
  // 記録の無い録画・ニコ動の動画では、スクショ・再読み込みは、この動画を対象にできない。
  // コメビュは、その動画の保存行を開く（読み上げは過去のコメントなので押せないまま）。
  //   (v0.1.2288: ニコ動の動画のマーケHTML は、動画のカードから作れるので押せる。押せるかは marketingExportGate.js だけが決める・v0.1.2290)
  //   (v0.1.2291: 録画も同じ。マーケHTML のボタンは CSS で押せなくしない＝押せる/押せないは disabled だけ)
  //   (どれもライブの watch・記録の行を前提にしている)。押せない見た目にして、「0件です」や前の配信の画面を開かない。
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="vod-video"] #captureScreenshot,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="vod-video"] #reloadWatchTabBtn,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="vod-video"] #reloadWatchTabPanelBtn,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="niconico-video"] #captureScreenshot,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="niconico-video"] #reloadWatchTabBtn,` +
  `html[${VIDEO_WATCH_ROOT_ATTR}="1"][${VIDEO_WATCH_SOURCE_ATTR}="niconico-video"] #reloadWatchTabPanelBtn{opacity:.4 !important;pointer-events:none !important;filter:grayscale(1);}` +
  REPLAY_COMPOSE_SELECTORS.map((x) => `html[${VIDEO_WATCH_ROOT_ATTR}="1"]:not([${VIDEO_COMPOSE_ATTR}]) ${x}`).join(',') +
  '{display:none !important;}';

/**
 * 横の欄の根元に「動画ページを見ている」印を付け外しする(印が変わるときだけ DOM を触る)。
 * @param {Document | null | undefined} doc
 * @param {boolean} on
 * @param {string} [source] 塗ったカード(planViewerBehaviorBoardPaint の source)
 */
export function applyVideoWatchRootMark(doc, on, source = '') {
  const root = doc?.documentElement;
  if (!root) return;
  const src = on ? String(source || '') : '';
  if ((root.getAttribute(VIDEO_WATCH_SOURCE_ATTR) || '') !== src) {
    if (src) root.setAttribute(VIDEO_WATCH_SOURCE_ATTR, src);
    else root.removeAttribute(VIDEO_WATCH_SOURCE_ATTR);
  }
  const cur = root.getAttribute(VIDEO_WATCH_ROOT_ATTR) === '1';
  // 印が付いたままでも、隠す style が消えていたら戻す。無いと再読み込み後に同接が見える。
  if (on && !doc.getElementById(VIDEO_WATCH_HIDE_STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = VIDEO_WATCH_HIDE_STYLE_ID;
    st.textContent = VIDEO_WATCH_HIDE_LIVE_STATS_CSS;
    (doc.head || root).appendChild(st);
  }
  const voice = /** @type {HTMLButtonElement|null} */ (doc.getElementById('openComeviewVoiceBtn'));
  if (voice?.tagName === 'BUTTON') {
    if (on && !voice.disabled) {
      voice.disabled = true;
      voice.setAttribute('aria-disabled', 'true');
      voice.setAttribute('data-nl-video-voice-disabled', '1');
    } else if (!on && voice.hasAttribute('data-nl-video-voice-disabled')) {
      voice.disabled = false;
      voice.removeAttribute('aria-disabled');
      voice.removeAttribute('data-nl-video-voice-disabled');
    }
    syncVoiceButtonLabel(voice); // v0.1.2317: 押せないあいだは「読み上げを止めます」でなく押せない理由
  }
  if (cur === on) return;
  if (on) root.setAttribute(VIDEO_WATCH_ROOT_ATTR, '1');
  else root.removeAttribute(VIDEO_WATCH_ROOT_ATTR);
}

/**
 * storage にあるカード／ボードを、いまのページ用だけ塗る。
 * @param {{
 *   document?: Document,
 *   storage?: { local: { get: Function }, onChanged?: { addListener: Function } },
 *   getUrl: () => string,
 *   placement?: 'overlay' | 'flow',
 *   mountParent?: Element | null,
 *   skipIfVideoCardId?: string,
 * }} opts
 */

/**
 * ライブの板は出さない。通常動画のカードだけを、その URL のときだけ塗る。
 * @param {{ url?: string, sources?: string, nicoCard?: any, ytCard?: any, vodCard?: any, liveWrap?: any }} input
 */
export function planViewerBehaviorBoardPaint(input) {
  const src = input && typeof input === 'object' ? input : {};
  const url = String(src.url || '');
  const sources = src.sources === 'live' ? 'live' : 'video';
  // ライブ配信の URL・知らない URL は身元が null = 何も塗らない(ライブの画面は master と同じ)。
  const identity = sources !== 'live' ? videoIdentityFromUrl(url) : null;
  const nico = videoCardHtmlIfMatches(src.nicoCard, identity, 'niconico');
  const yt = videoCardHtmlIfMatches(src.ytCard, identity, 'youtube');
  const vod = !nico && !yt ? vodCardHtmlIfMatches(src.vodCard, identity) : '';
  // ライブ配信の「視聴者の行動」は出さない（コメントごとに書いて横の欄をちらつかせない）。
  return {
    html: nico || yt || vod || '',
    // v0.1.2291: 塗ったカードの置き場の値(マーケHTML のボタンの対象・videoCardMarketingSource.js)
    wrap: (nico && src.nicoCard) || (yt && src.ytCard) || (vod && src.vodCard) || null,
    board: (nico && src.nicoCard?.card?.behavior) || (yt && src.ytCard?.card?.behavior) || (vod && src.vodCard?.card?.behavior) || null,
    hide: !(nico || yt || vod),
    source: nico ? 'niconico-video' : yt ? 'youtube-video' : vod ? 'vod-video' : 'none',
    identityKey: identity ? identity.key : '',
  };
}

/**
 * 動画カードの「記録」件数を、ライブ用ヒーロー #count へ写す。
 * 動画のあいだ #count の親は隠れるが、件数の確認は #count の文字を読む。
 * @param {Document} doc
 * @param {any} card
 */
function mirrorVideoRecordedToHeroCount(doc, card) {
  const el = doc?.getElementById?.('count');
  if (!el) return;
  const m = videoTopStatsModel(card);
  const recorded = m?.recorded ?? (m?.chatRecorded || null);
  if (recorded == null || !Number.isFinite(recorded)) return;
  const text = String(Math.max(0, Math.floor(recorded)));
  if (el.textContent !== text) el.textContent = text;
  el.classList.remove('is-placeholder');
}

/** 視聴ページの入口(vod-video-watch / nico-video-watch)に「いまの DOM を読み直して」と頼む合図 */
export const VIDEO_WATCH_REREAD_MESSAGE = 'NLS_VIDEO_WATCH_REREAD';

/**
 * storage にあるカード／ボードを、いまのページ用だけ塗る(横の欄)。
 * @param {any} opts document / storage / getUrl / placement / sources / mountParent / sendToTab / tabs / windows
 */
export function installViewerBehaviorBoardFromStorage(opts) {
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  const storage = opts.storage;
  const noop = { refresh: () => {}, notePageTab: () => {}, askPageToReread: () => {} };
  if (!doc || !storage?.local?.get) return noop;

  /**
   * 横の欄が前に出しているタブの本当の URL(既存の refresh() が既に問い合わせたタブを渡してもらう)。
   * ライブに戻ったあとも、一つ前の動画の保存URLへ戻らないように保持する。
   */
  let pageTabUrl = '';
  let pageTabKey = '';
  /** 前面タブの動画のサービス(youtube / niconico / twitch …)。動画でなければ '' */
  let pageTabService = '';
  /** いまのページ用に塗った動画のカード(置き場の値)。無ければ null(v0.1.2291) @type {any} */
  let pageCardWrap = null;
  /** @type {number|null} */
  let pageTabId = null;
  let refreshSequence = 0;
  /** v0.1.2329: 直前に YouTube の動画の形にしたタブと時刻(同じタブで次の曲へ移った直後も、ライブの形に倒さない) */
  let ytVideoHold = { tabId: /** @type {number|null} */ (null), at: 0 };
  /** この欄に焼いた動画(YouTube 以外)。あるあいだは別のタブで印を消さない */
  let embeddedVideoKey = '';
  let embeddedVideoService = '';
  const bakedUrl = nonYoutubeVideoPageUrl(String(opts.embeddedVideoUrl || ''));
  const bakedId = videoIdentityFromUrl(bakedUrl);
  if (bakedId && bakedId.service !== 'youtube') {
    embeddedVideoKey = bakedId.key;
    embeddedVideoService = bakedId.service;
  }

  /** 発言欄を出すか・どこへ送るかを、いまの動画に合わせる */
  const syncCompose = () => {
    applyVideoComposeMark(doc, pageTabService);
    opts.onVideoPage?.();
  };

  const refresh = () => {
    const sequence = ++refreshSequence;
    try {
      if (opts.skipIfVideoCardId && doc.getElementById(opts.skipIfVideoCardId)) {
        paintViewerBehaviorBoardEl({ document: doc, hide: true });
        return;
      }
      // v0.1.2263: YouTube はページ側が決めた種別(まとめの contentKind)も読む。カードを塗れたかどうかと切り離す
      const ytSumKey = pageTabService === 'youtube' && pageTabKey ? summaryStorageKey(pageTabKey) : '';
      void storage.local.get([KEY_VIEWER_BEHAVIOR_BOARD, KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_LAST_WATCH_URL, ...(ytSumKey ? [ytSumKey] : [])]).then(async (/** @type {any} */ bag) => {
        if (sequence !== refreshSequence) return;
        if (pageTabKey && pageTabService !== 'youtube' && pageTabService !== 'niconico' && bag?.[KEY_VOD_VIDEO_WATCH_CARD]?.videoId !== pageTabKey) {
          const saved = await readSavedVideoCard(pageTabKey, pageTabService, typeof chrome !== 'undefined' ? chrome.runtime : null) || (pageCardWrap?.videoId === pageTabKey ? pageCardWrap : null);
          if (sequence !== refreshSequence) return;
          if (saved) bag[KEY_VOD_VIDEO_WATCH_CARD] = saved;
        }
        try {
          if (opts.skipIfVideoCardId && doc.getElementById(opts.skipIfVideoCardId)) {
            paintViewerBehaviorBoardEl({ document: doc, hide: true });
            return;
          }
          const url = pageTabUrl || bakedUrl || String(opts.getUrl ? opts.getUrl() : '') || String(bag?.[KEY_LAST_WATCH_URL] || '');
          const planned = planViewerBehaviorBoardPaint({
            url,
            sources: opts.sources,
            nicoCard: bag?.[KEY_NICO_VIDEO_WATCH_CARD],
            ytCard: bag?.[KEY_YT_VIDEO_WATCH_CARD],
            vodCard: bag?.[KEY_VOD_VIDEO_WATCH_CARD],
            liveWrap: bag?.[KEY_VIEWER_BEHAVIOR_BOARD],
          });
          const html = planned.html;
          const board = planned.board;
          pageCardWrap = planned.wrap || null;
          // v0.1.2244: 「動画を見ている」印は、いまのページ用の動画カードを実際に塗れたときだけ付ける。
          //   YouTube のライブも /watch?v= なので URL だけでは決められない(0.1.2241 はライブでも同時視聴者数を隠していた)。
          //   動画カードは、ページ側が「動画」と判定したときにしか書かれない(ライブでは消される)。
          // v0.1.2263: 録画・ニコ動の URL は形だけで動画と決まる(ライブと同じ URL にならない)。カードを塗る前・塗れないときも動画の形にする。
          //   YouTube はライブも /watch?v= なので、今までどおりページ側が「動画」と決めて書いたカードを塗れたときだけ。
          const urlIsVideoOnly = !!pageTabKey && planned.identityKey === pageTabKey && pageTabService !== 'youtube' && pageTabService !== '';
          const ytSum = ytSumKey ? bag?.[ytSumKey] : null;
          const ytKindVideo = !!ytSum && String(ytSum.videoId || '') === pageTabKey && ytSum.contentKind === 'video';
          // v0.1.2329(りんく PC 実測・mix の曲送りの直後に別の窓/タブへ移って戻す): 新しい曲のカードと種別が届くまでの数秒、
          //   横の欄がライブの形(記録 0・同時視聴者数に再生数)になっていた。同じタブで直前まで動画だったなら、
          //   ページが「ライブ」と決めるまで(最大 20 秒)動画の形のままにする(ライブの数は出さない)
          const now = Date.now();
          const ytLiveNow = !!ytSum && String(ytSum.videoId || '') === pageTabKey
            && (ytSum.isLive === true || ytSum.contentKind === 'live' || ytSum.contentKind === 'live_replay');
          const ytHold = pageTabService === 'youtube' && pageTabId != null && ytVideoHold.tabId === pageTabId
            && now - ytVideoHold.at < 20_000 && !ytLiveNow;
          if (pageTabService === 'youtube' && pageTabId != null && (!!html || ytKindVideo)) ytVideoHold = { tabId: pageTabId, at: now };
          else if (ytLiveNow) ytVideoHold = { tabId: null, at: 0 };
          const markVideo = shouldMarkVideoWatch({ html, urlIsVideoOnly, ytKindVideo, ytHold });
          applyVideoWatchRootMark(doc, markVideo, planned.source !== 'none' ? planned.source : (urlIsVideoOnly ? (pageTabService === 'niconico' ? 'niconico-video' : 'vod-video') : (ytKindVideo || ytHold || !!html ? 'youtube-video' : '')));
          syncCompose();
          // v0.1.2375: 同じ動画で前に戻せた名簿の方が多ければ、読みを待たずにそれを塗る。人数を減らさない
          const card = planned.wrap?.card;
          const kept = card?.rosterInArchive ? popVideoRosterKeeper.peek(videoWatchCardArchiveKey(card, planned.wrap)) : null;
          const held = kept && kept.rows > (Array.isArray(card.behavior?.rows) ? card.behavior.rows.length : 0) ? kept : null;
          const paintOpts = {
            document: doc,
            html,
            card,
            videoKey: String(planned.wrap?.videoId || ''),
            placement: opts.placement || 'flow',
            mountParent: opts.mountParent || (opts.placement === 'flow' ? doc.getElementById('nlPopupPrimary') : (doc.body || doc.documentElement)),
            hide: !html,
            board: held ? held.behavior : board,
            collapsed: opts.collapsed === true,
          };
          paintViewerBehaviorBoardEl(paintOpts);
          opts.onVideoBoard?.(html ? paintOpts.board : null);
          // 2026-12-07: 読み込みの状態を呼び出し側へ(全部読み終えた合図の効果音)。動画の鍵は前面タブの鍵、無ければ動画 ID
          if (html && typeof opts.onVideoLoadState === 'function') {
            const loadKey = String(pageTabKey || planned.wrap?.videoId || '');
            try { opts.onVideoLoadState(loadKey, videoLoadState(planned.wrap?.card).state); } catch { /* 合図が失敗しても描画は残す */ }
          }
          maybeHydrateVideoRosterFromArchive({
            wrap: planned.wrap,
            held,
            sequence,
            currentSequence: () => refreshSequence,
            paint: (/** @type {any} */ hydrated) => {
              paintViewerBehaviorBoardEl({ ...paintOpts, board: hydrated });
              opts.onVideoBoard?.(hydrated);
            },
          });
        } catch {
          /* ボードが出せなくても会場の数字は出す */
        }
      }).catch(() => {});
    } catch {
      /* 同上 */
    }
  };

  onNegativeVisibilityChange(refresh);

  /**
   * 既存の refresh()(横の欄の定期の見回り・可視復帰)が問い合わせた前面タブを受け取る。
   * 新しいタイマー・Observer・通信は足さない。動画ページのときだけ、
   *   ① 横の欄のライブ用の数字を隠す印を付け、② 身元が変わったら塗り直し、③ ページの入口に DOM の読み直しを頼む
   *   (Twitch の録画チャットのように、開いたあとで描かれるコメントを拾うため。変化が無ければページ側は書かない)。
   * ライブ・知らないページでは、URL を読むだけで何もしない。
   * @param {{ id?: number, url?: string, pendingUrl?: string, __ytUrl?: string } | null | undefined} tab
   */
  const notePageTab = (tab, forceRefresh = false) => {
    try {
      const url = videoPageUrlOfTab(tab);
      if (!url) return;
      // 拡張の画面や about:blank は前面タブ照会が拾うが、見ている動画は変わっていない。印は消さない。
      let http = false;
      try {
        const p = new URL(url).protocol;
        http = p === 'http:' || p === 'https:';
      } catch { http = false; }
      if (!http) return;
      const identity = videoIdentityFromUrl(url);
      const key = identity ? identity.key : '';
      const service = identity ? String(identity.service || '') : '';
      if (embeddedVideoKey && (key !== embeddedVideoKey || service !== embeddedVideoService)) return;
      // 保存の読みを待たずに隠す。再読み込み直後の数秒、ライブの「経過」「同時視聴者数」が見えるのを止める。
      if (identity && service !== 'youtube') {
        applyVideoWatchRootMark(doc, true, service === 'niconico' ? 'niconico-video' : 'vod-video');
      } else if (!identity) {
        applyVideoWatchRootMark(doc, false, '');
      }
      const changed = key !== pageTabKey || service !== pageTabService ||
        (!key && !pageTabUrl && !!doc.querySelector('.nlsb-video-watch-card'));
      if (key !== pageTabKey || service !== pageTabService) pageCardWrap = null;
      pageTabKey = key;
      pageTabService = service;
      pageTabUrl = url;
      syncCompose();
      pageTabId = key && tab && typeof tab.id === 'number' ? tab.id : null;
      if (!changed && !forceRefresh) return;
      refresh();
      if (changed) askPageToReread(); // 移った直後に1回。再読み込みだけでは続き読みをやり直さない
    } catch {
      /* 前面タブが読めなくても、今までの照合で塗る */
    }
  };

  /** 動画ページの入口に「いまの DOM を読み直して」と頼む(動画ページのときだけ・変化が無ければページ側は書かない) */
  const askPageToReread = (/** @type {boolean} */ more = false, /** @type {boolean} */ autoMore = false) => {
    if (!pageTabKey || pageTabId == null || typeof opts.sendToTab !== 'function') return;
    try {
      const p = opts.sendToTab(pageTabId, {
        type: VIDEO_WATCH_REREAD_MESSAGE,
        key: pageTabKey,
        ...(more === true ? { more: true } : {}),
        ...(autoMore === true ? { autoMore: true } : {}),
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* 入口がまだ無いタブでも塗りは続く */
    }
  };

  /*
   * v0.1.2244: 前面タブは、タブの切り替え・ページの移動の知らせ(chrome.tabs の既存イベント)で受け取る。
   *   0.1.2241 は横の欄の refresh() にだけ頼っていたが、実機の横の欄では定期の見回りが refresh() まで進まないことが多く
   *   (描き直しの間引き・取得中の見送り)、同じタブでページを移っても動画カードが塗られなかった。
   *   外枠(sidepanel-iframe-boot-entry.js)と同じ仕組み・同じ条件(このウィンドウの前面タブだけ)。タイマー・Observer・通信は足さない。
   */
  let takeFrontTab = () => {};
  const tabsApi = opts.tabs;
  if (tabsApi && typeof tabsApi.query === 'function') {
    try {
      /** @type {number|null} */
      let ownWindowId = null;
      try {
        void Promise.resolve(opts.windows?.getCurrent?.()).then((w) => { ownWindowId = w && w.id != null ? w.id : null; }, () => {});
      } catch { /* ウィンドウが分からなくても前面タブで照合する */ }
      /** @param {any} tab */
      const take = (tab) => {
        if (!tab || tab.active === false) return;
        if (ownWindowId != null && tab.windowId != null && tab.windowId !== ownWindowId) return;
        notePageTab(tab);
      };
      tabsApi.onActivated?.addListener?.((/** @type {any} */ info) => {
        try {
          void Promise.resolve(tabsApi.get(info.tabId)).then(take, () => {});
        } catch { /* 次の知らせで追う */ }
      });
      // 追跡中の録画・ニコ動は、前面でなくても再読み込みで印を戻す。YouTube はライブと同じ URL なので対象外。
      const trackedNonYtVideo = (/** @type {any} */ tab) => {
        if (pageTabId == null || !tab || tab.id !== pageTabId) return false;
        const idn = videoIdentityFromUrl(videoPageUrlOfTab(tab));
        if (!idn || idn.service === 'youtube') return false;
        notePageTab(tab, true);
        return true;
      };
      tabsApi.onUpdated?.addListener?.((/** @type {any} */ id, /** @type {any} */ changeInfo, /** @type {any} */ tab) => {
        if (pageTabId != null && id === pageTabId && changeInfo?.title) askPageToReread(); // 録画の題は、移ったあとで書き換わる。次の見回り(3秒)を待たない
        if (changeInfo && changeInfo.url) {
          if (!trackedNonYtVideo(tab)) take(tab);
        } else if (changeInfo?.status === 'complete') {
          // 同じ URL の再読み込みでも、動画の印と隠す style を戻す。
          if (trackedNonYtVideo(tab)) return;
          if (!tab || tab.active === false) return;
          if (ownWindowId != null && tab.windowId != null && tab.windowId !== ownWindowId) return;
          notePageTab(tab, true);
        }
      });
      takeFrontTab = () => {
        void Promise.resolve(tabsApi.query({ active: true, currentWindow: true })).then((ts) => take(Array.isArray(ts) ? ts[0] : null), () => {});
      };
      takeFrontTab(); // 開いた瞬間の前面タブ
    } catch {
      /* 知らせが取れなくても refresh() からの受け取りで照合する */
    }
  }

  try {
    storage.onChanged?.addListener?.((/** @type {any} */ changes, /** @type {string} */ area) => {
      if (area !== 'local') return;
      // 同梱の画面には ytm: を外した鍵で変化が届く。鍵の文字ではなく動画 ID で比べる
      const ytSumChanged = pageTabService === 'youtube' && !!pageTabKey
        && Object.keys(changes || {}).some((k) => videoIdFromSummaryStorageKey(k) === pageTabKey);
      if (!changes?.[KEY_VIEWER_BEHAVIOR_BOARD] && !changes?.[KEY_YT_VIDEO_WATCH_CARD] && !changes?.[KEY_NICO_VIDEO_WATCH_CARD] && !changes?.[KEY_VOD_VIDEO_WATCH_CARD] && !ytSumChanged) return;
      // TikTok のおすすめは、動画を送ってもタブの URL が変わらない。書いたタブが前面なら、その動画へ付け替える
      if (changes?.[KEY_VOD_VIDEO_WATCH_CARD]?.newValue?.feedTabId != null) takeFrontTab();
      refresh();
    });
  } catch {
    /* 監視できなくても初回の塗で足りる */
  }
  // 2026-12-25: 動画の会場の席・返信した人の札は、カードを文字に直すときの人数で付く。あとから届いた人数でも
  //   描き直す(会社PC の YouTube 動画で、POP のこの欄だけ人数があるのに札が無い人が9人いた)。レーンと同じ 1.2 秒まとめに乗せる
  try {
    onVideoInfluenceChange(refresh);
  } catch {
    /* 人数が読めなくても塗りは続く */
  }
  if (embeddedVideoKey) notePageTab({ url: bakedUrl }, true);
  refresh();
  lastInstalledBoard = { refresh, notePageTab, askPageToReread, pageIdentity: () => (pageTabKey ? { service: pageTabService, key: pageTabKey, url: pageTabUrl, card: pageCardWrap, tabId: pageTabId } : null) };
  return lastInstalledBoard;
}

/** @type {{ refresh: () => void, notePageTab: (tab: any) => void, askPageToReread: (more?: boolean, autoMore?: boolean) => void, pageIdentity?: () => ({ service: string, key: string, url?: string, card?: any, tabId?: number | null } | null) } | null} */
let lastInstalledBoard = null;

/**
 * v0.1.2244: 横の欄の既存の定期の見回り(3秒・隠れているときは止まる)の先頭から呼ぶ。
 *   動画ページを前に出しているときだけ、ページの入口に読み直しを頼む(Twitch の録画チャットのように後から増えるコメント用)。
 *   ライブ・知らないページでは何もしない。新しいタイマーではない。
 */
export function pulseVideoPageTabForSidePanel() {
  try {
    const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
    lastInstalledBoard?.askPageToReread(false, visible);
  } catch {
    /* 頼めなくても塗りは続く */
  }
}

/**
 * v0.1.2280: 横の欄が照合に使っている前面の動画ページの身元(無ければ null)。詳しい状況の計器が、ニコ動の動画のときに使う
 *   v0.1.2291: card = いまのページ用に塗った動画のカード(マーケHTML のボタンの対象)。
 * @returns {{ service: string, key: string, url?: string, card?: any, tabId?: number | null } | null}
 */
export function videoPageIdentityForSidePanel() {
  try {
    return lastInstalledBoard?.pageIdentity?.() || null;
  } catch {
    return null;
  }
}

/**
 * v0.1.2241: 横の欄の refresh() が既に問い合わせた前面タブを、動画カードの照合へ渡す(問い合わせは増やさない)。
 *   ライブのタブなら URL を読むだけで何もしない(notePageTab)。失敗しても横の欄は続ける。
 * @param {any} tab
 */
export function noteVideoPageTabForSidePanel(tab) {
  try {
    lastInstalledBoard?.notePageTab(tab);
  } catch {
    /* 動画カードが出せなくても横の欄は続ける */
  }
}

/**
 * v0.1.2320: 小さくしたカードのとき、記録の箱から名簿と本文を戻して横の欄を描き直す。
 *   新しい入口や popup-entry は増やさない。既存の控えの読み口(YT_READ_VIDEO_COMMENT_ARCHIVE)を使う。
 * @param {{ wrap: any, held: any, sequence: number, currentSequence: () => number, paint: (board: any) => void }} args
 */
function maybeHydrateVideoRosterFromArchive(args) {
  const wrap = args && args.wrap;
  const card = wrap && wrap.card;
  if (!card || !card.rosterInArchive) return;
  const key = videoWatchCardArchiveKey(card, wrap);
  if (!key || typeof chrome === 'undefined' || typeof chrome.runtime?.sendMessage !== 'function') return;
  popVideoArchivePacer.request(key, { ...args, key });
}

const popVideoArchivePacer = createArchiveReadPacer({
  read: (/** @type {any} */ job, done) => {
    const card = job.wrap.card;
    const stale = (/** @type {any} */ j) => j.currentSequence() !== j.sequence;
    if (stale(job)) { done(0); return; } // 待つ間に別のページへ移った
    try {
      chrome.runtime.sendMessage({ type: 'YT_READ_VIDEO_COMMENT_ARCHIVE', key: job.key }, (res) => {
        const rows = res && res.ok && Array.isArray(res.rows) ? res.rows : [];
        try {
          const hydrated = rows.length ? hydrateVideoWatchCardBehavior(card, rows) : null;
          // v0.1.2376: 次の描き直しが始まった後の返事も捨てない。いちばん新しい描き直しに塗る
          const to = popVideoArchivePacer.latest(job.key) || job;
          const next = videoRosterArchiveReply({
            keeper: popVideoRosterKeeper, key: job.key, hydrated, held: to.held, stale: stale(to),
          });
          if (next) to.paint(next);
        } catch { /* 控えの描き直し失敗は小さくしたカードのまま */ }
        done(rows.length);
      });
    } catch { done(0); /* メッセージが送れなくてもカードの描画は残す */ }
  },
});

/** v0.1.2375: 横の欄で同じ動画の名簿を減らさないための控え(1 件だけ) */
const popVideoRosterKeeper = createVideoRosterKeeper();
