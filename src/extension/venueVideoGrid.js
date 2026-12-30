// venueVideoGrid.js — 会場モードの「動画のページ」だけに出す、席+吹き出し(DOM の配線)。
// v0.1.2270(TNKC-50・りんく 11-27 承認の見た目の案 v3): 動画では全員の吹き出しを最初から出す(漫画のように読める)。
//   並び・段・枠の色・👍・時刻の決まりは lib の videoVenueGrid.js(純関数・テスト付き)。ここは描くだけ。
//   材料は呼び出し元(YouTube 版の venue-inline-entry)が渡す動画のボード(横の欄と同じ・新しい取得なし)。
//   読むのは会場の既存の見回り(pollSpeech → paintStatStrip)に相乗りし、5秒に1回まで。
//   ★新しいタイマー・Observer・通信は作らない。ライブの会場(getVideoBoard を渡さない・種類が live)は何も変えない。
import { markLoading, setTextWithLoading } from '../lib/loadingMark.js';
import { likeCountLabel } from '../lib/likeText.js';
import { beginVenueTiles, noteVenueTile } from './venueInfluenceMark.js';
import { boxVenueSeatFace } from './venueSeatFaceBox.js';
import { buildVideoTopSupporters } from '../lib/videoWatch/videoTopSupporters.js';
import { copyPersonIdentityFields } from '../lib/influentialViewer.js';
import { onNegativeVisibilityChange } from '../lib/moodPrefs.js';
import { buildVideoVenueGridModel, videoSeatSig, pickVideoGridJumpTarget, isVideoSeatAuthor, VIDEO_GRID_LEGEND, videoGridEmptyHint, videoGridHintWhileFeed, isVideoCommentsNeverRead } from '../lib/videoVenueGrid.js';
import { applyEmotionTone } from '../lib/commentEmotionHeatmap.js';
import { videoFeedWallErrorText, videoFeedPhase, videoFeedExhausted, videoFeedEndLine, VIDEO_FEED_END_DONE, videoCommentFeedMore, videoCommentFeedBarHtml, videoHasNoComments, VIDEO_NO_COMMENTS_TEXT, VIDEO_COMMENT_FEED_BAR_CSS } from '../lib/videoWatch/videoCommentFeedBar.js';
import { setHiddenIfChanged, setTextIfChanged, setAttrIfChanged } from '../lib/domWriteIfChanged.js';
import { isSafeForeignProfileUrl } from '../lib/personDisplayResolver.js';
import { isVideoVenueContentKind } from '../lib/videoWatch/videoVenueKind.js';
import { placeVideoGridChrome } from './venueDockLayout.js';
import { VIDEO_WATCH_CARD_KEYS } from '../lib/storageKeys.js';
import { faceForMarkedImg } from '../lib/faceOnError.js';
import { splitTextByEmotes } from '../lib/platform/streamEmotes.js';
import { paintVenueBubbleText } from '../lib/venueBubbleText.js';
import { videoAuthorLineHtml, VIDEO_REPLY_AUTHOR_CSS } from '../lib/videoWatch/videoReplyAuthor.js';
import { applyReactionHeat, createReactionHeatStepper, reactionHeatCss, reactionHeatScore } from '../lib/videoWatch/reactionHeat.js';

/** 横の欄と同じ合図(viewerBehaviorBoardPaint.js / nico-video-watch-entry.js / vod-video-watch-entry.js と同じ文字列) */
const VIDEO_WATCH_REREAD_MESSAGE = 'NLS_VIDEO_WATCH_REREAD';

export const VENUE_VIDEO_GRID_CSS = `  /* v0.1.2270(TNKC-50): 動画のページだけの「席+吹き出し」。ライブの会場はこの class が付かない=見た目は変わらない。
     段・タイルは上のレーンの CSS(.nlsb-venue-lane-stack)をそのまま使い、吹き出しは席の上に小さく常に出す。 */
  .nlsb-vgrid-on .nlsb-seats > .nlsb-venue-lane-stack:not(.nlsb-vgrid),
  .nlsb-vgrid-on .nlsb-seats > .nlsb-empty-message:not(:has(> .nlsb-consent:not([hidden]))),
  .nlsb-vgrid-on .nlsb-seats > .nlsb-story-diag,
  .nlsb-vgrid-on .nlsb-bubble-layer {
    display: none !important;
  }
  .nlsb-vgrid-on .nlsb-seats.nlsb-mode-empty {
    display: block;
  }
  /* 記録の同意がまだなら、動画でも「同意して始める」を席の上に出す */
  .nlsb-vgrid-on .nlsb-seats > .nlsb-empty-message:has(> .nlsb-consent:not([hidden])) {
    display: block;
    margin-bottom: 8px;
  }
  .nlsb-venue-lane-stack.nlsb-vgrid {
    gap: 6px;
  }
  .nlsb-vgrid .nlsb-vgrid-caption {
    margin: 0;
    padding: 5px 10px 6px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1.45;
    color: #ffd88a;
    border-radius: 8px;
    background: rgba(14, 19, 27, 0.55);
  }
  .nlsb-vgrid-empty {
    margin: 0;
    padding: 28px 12px;
    color: rgb(255 255 255 / 80%);
    font-size: 13px;
    text-align: center;
    &:empty { display: none; }
  }
  .nlsb-venue-lane-stack.nlsb-vgrid .nl-story-userlane {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(188px, calc(50% - 5px)), 1fr));
    align-items: stretch;
    gap: 8px 10px;
  }
  .nlsb-vgrid .nlsb-vgrid-unit {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    min-width: 0;
  }
  .nlsb-vgrid .nlsb-vgrid-bubble {
    position: relative;
    flex: 1 0 auto;
    box-sizing: border-box;
    width: 100%;
    padding: 5px 8px 6px;
    border: 1px solid rgba(20, 29, 42, 0.16);
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.97);
    color: #141d28;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
    font-size: 12px;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
    word-break: break-all;
    transition: box-shadow 0.2s ease;
  }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-sentiment='positive'] { border-color: #e8b09a; border-width: 2px; }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-sentiment='neutral'] { border-color: rgba(20, 29, 42, 0.16); }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-sentiment='negative'] { border-color: #b8bcc2; }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-emotion] {
    border-width: 2px;
    padding-left: 22px;
    border-color: var(--tone);
    background: color-mix(in srgb, var(--tone) 10%, #fffdf8);
  }
  .nlsb-vgrid .nlsb-vgrid-ico {
    position: absolute; left: 5px; top: 6px;
    width: 13px; height: 13px; border-radius: 3px;
    font-size: 10px; font-weight: 800; line-height: 13px; text-align: center;
    color: #fff; background: var(--tone);
  }
  .nlsb-vgrid .nlsb-vgrid-bubble.light .nlsb-vgrid-ico { color: #3a2a10; }
  .nlsb-vgrid .nlsb-vgrid-bubble.nl-emotion-compact {
    padding: 2px 6px;
    border-width: 1px;
    font-size: 11px;
    font-weight: 500;
    color: #3b4556;
    background: rgb(255 255 255 / 85%);
    box-shadow: none;
  }
  .nlsb-vgrid .nlsb-vgrid-bubble.nl-emotion-compact .nlsb-vgrid-text {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nlsb-vgrid .nlsb-vgrid-bubble.nl-emotion-compact .nlsb-vgrid-ico { display: none; }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-emotion]:not(.nl-emotion-compact) {
    border-width: 2px;
    font-weight: 800;
  }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-likes='mid'] { border-width: 2px; }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-likes='high'] { border-width: 3px; }
  .nlsb-vgrid .nlsb-vgrid-bubble.nl-emotion-compact { border-width: 1px; }
  .nlsb-vgrid .nlsb-vgrid-bubble::after {
    position: absolute;
    top: 100%;
    left: 18px;
    width: 0;
    height: 0;
    border: 6px solid transparent;
    border-top-color: rgba(255, 255, 255, 0.97);
    content: "";
  }
  .nlsb-vgrid .nlsb-vgrid-text {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .nlsb-vgrid .nlsb-vgrid-unit.nlsb-vgrid-jump .nl-story-userlane-cell {
    background: color-mix(in srgb, var(--nl-user-accent) 20%, transparent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--nl-user-accent) 48%, transparent);
  }
  .nlsb-vgrid .nlsb-vgrid-unit.nlsb-vgrid-jump .nlsb-vgrid-bubble {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18), 0 0 0 3px rgba(141, 200, 255, 0.55);
  }
  /* v0.1.2303: コメントを全部読む(読み込んだ数・ボタン)と、続きの顔を見る(遅延ロード) */
  .nlsb-vgrid .nlsb-vgrid-feed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 0;
    padding: 5px 10px;
    border-radius: 8px;
    background: rgba(14, 19, 27, 0.55);
    color: #e8f1ff;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.45;
  }
  .nlsb-vgrid .nlsb-vgrid-feed[hidden] { display: none; }
  .nlsb-vgrid .nlsb-vgrid-feed button,
  .nlsb-vgrid .nlsb-vgrid-more {
    padding: 10px 14px;
    min-height: 40px;
    border: 1px solid rgba(255, 216, 138, 0.7);
    border-radius: 999px;
    background: rgba(255, 216, 138, 0.18);
    color: #ffd88a;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .nlsb-vgrid .nlsb-vgrid-more {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin: 8px auto;
    /* v0.1.2354(りんく 12-03): 小さな一言だと気づかれないので、色付きの押しやすいボタンに戻す(下まで来たら自動でも続きが出る) */
    border-color: rgba(255, 216, 138, 0.85);
    background: linear-gradient(180deg, rgba(255, 196, 77, 0.95), rgba(240, 160, 40, 0.95));
    color: #2a1a00;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
  }
  .nlsb-vgrid .nlsb-vgrid-more:hover { filter: brightness(1.06); }
  .nlsb-vgrid .nlsb-vgrid-more[data-vgrid-more="done"] {
    border-color: transparent;
    background: transparent;
    box-shadow: none;
    color: #ffd88a;
    font-size: 12px;
    font-weight: 600;
    opacity: 0.8;
    cursor: default;
  }
  .nlsb-vgrid .nlsb-vgrid-more[hidden] { display: none; }
  .nlsb-vgrid .nlsb-vgrid-replies {
    margin-top: 4px;
    padding: 3px 6px;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.35;
    text-align: left;
  }
  .nlsb-vgrid .nlsb-vgrid-replies-head { font-weight: 700; color: #1d4ed8; margin-bottom: 2px; }
  .nlsb-vgrid .nlsb-vgrid-bubble[data-emotion]:not(.nl-emotion-compact) .nlsb-vgrid-replies { margin-left: -16px; }
  .nlsb-vgrid .nlsb-vgrid-reply { margin-top: 3px; overflow-wrap: anywhere; word-break: normal; }
  .nlsb-vgrid .nlsb-vgrid-reply .nl-reply-author {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    gap: 0 4px;
    min-height: 28px;
    padding-left: 32px;
  }
  .nlsb-vgrid .nlsb-vgrid-reply :is(.nl-reply-author__face-link, .nl-reply-author > .nl-reply-author__face) { position: absolute; left: 0; top: 0; }
  .nlsb-vgrid .nlsb-vgrid-reply .nl-reply-author__face { width: 28px; height: 28px; font-size: 13px; }
  .nlsb-vgrid .nlsb-vgrid-reply .nl-reply-author__name { max-width: 100%; }
  .nlsb-vgrid .nlsb-vgrid-reply .nl-reply-author__handle { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .nlsb-vgrid .nlsb-vgrid-reply-text { display: block; }
  .nlsb-vgrid .nlsb-vgrid-replies-more { font-size: 10px; }
` + VIDEO_COMMENT_FEED_BAR_CSS + reactionHeatCss('.nlsb-vgrid') + VIDEO_REPLY_AUTHOR_CSS;

/** v0.1.2303: 動画の席は最初にこの数だけ描き、下まで送ったら同じ数ずつ足す(1万人いても一度に描かない) */
export const VIDEO_GRID_PAGE_SEATS = 60;
/** v0.1.2354: 会場の下端のボタン(押しても・下まで送っても同じ)。全部出したら「すべて表示しました」 */
export const VIDEO_GRID_MORE_SEATS_PREFIX = '▼ 続きを見る';
/** v0.1.2354: 会場を開いて最初のコメントを読んでいるあいだの一言 */
export const VIDEO_GRID_LOADING_CAPTION = 'コメントを読み込んでいます…';
/** 下端からこの距離まで来たら、続きの顔を足す */
const VIDEO_GRID_NEAR_BOTTOM_PX = 240;
/** v0.1.2354: 頼んだのに知らせが来ないとき、0 件として扱うまでの待ち */
export const VIDEO_GRID_FEED_WAIT_MS = 15000;
/** v0.1.2354: 失敗・0 件のあとの再試行の間(4 秒から倍々・最大 30 秒) */
export const VIDEO_GRID_RETRY_BASE_MS = 4000;
export const VIDEO_GRID_RETRY_MAX_MS = 30000;
/** v0.1.2359(レビュー①): 失敗(429 の busy を含む)・0 件が続いたら、この回数で自動の再試行をやめる(押せばまた読む) */
export const VIDEO_GRID_RETRY_LIMIT = 5;

/**
 * @param {{
 *   seatsHost: HTMLElement,
 *   topBarList: HTMLElement,
 *   getRoot: () => HTMLElement,
 *   isOpen: () => boolean,
 *   liveKey: () => string,
 *   getVideoBoard?: () => any,
 *   renderTopSupporters?: (list: ReturnType<typeof buildVideoTopSupporters>, pool: () => ReturnType<typeof buildVideoTopSupporters>[number]['participant'][]) => void,
 *   hoverDataByEl: WeakMap<object, any>,
 *   closeHoverCard: () => void,
 *   buildTile: (participant: any) => HTMLElement,
 *   emoteDict?: () => Record<string, string> | undefined,
 *   retryFaces?: () => void,
 *   displayName: (name: string, id: string) => string,
 *   platformId: string,
 *   syncLiveHeadcount?: () => void,
 *   onLoadChange?: () => void,
 *   commentFeed?: { getState: () => any, request: (mode: 'more' | 'auto' | 'all' | 'stop') => void, onChange?: (cb: () => void) => void, alsoReread?: boolean },
 * }} deps
 */
export function createVenueVideoGrid(deps) {
  const videoGridHost = document.createElement('div');
  videoGridHost.className = 'nlsb-venue-lane-stack nl-story-userlane-stack nlsb-vgrid';
  videoGridHost.hidden = true;
  const videoGridCaption = document.createElement('p');
  videoGridCaption.className = 'nlsb-vgrid-caption';
  const videoGridBody = document.createElement('div');
  videoGridBody.className = 'nlsb-vgrid-body';
  videoGridBody.style.display = 'contents';
  // v0.1.2303: 「全 N 件のうち M 件を読み込みました [コメントを全部読む]」と、続きの顔を見るボタン
  const videoGridFeed = document.createElement('p');
  videoGridFeed.className = 'nlsb-vgrid-feed';
  videoGridFeed.hidden = true;
  const videoGridMore = document.createElement('button');
  videoGridMore.type = 'button';
  videoGridMore.className = 'nlsb-vgrid-more';
  videoGridMore.hidden = true;
  /** 席が1つも無いときの理由。上の説明はメニューの中へ移る(placeVideoGridChrome)ので、席の場所にはこちらを出す */
  const videoGridEmpty = document.createElement('p');
  videoGridEmpty.className = 'nlsb-vgrid-empty';
  videoGridHost.append(videoGridCaption, videoGridFeed, videoGridEmpty, videoGridBody, videoGridMore);
  if (typeof deps.getVideoBoard === 'function') deps.seatsHost.appendChild(videoGridHost); // ニコ生版の会場には何も足さない
  if (typeof deps.getVideoBoard === 'function') placeVideoGridChrome(videoGridHost);
  //   材料は呼び出し元(YouTube 版の venue-inline-entry)が渡す動画のボード(横の欄と同じ・新しい取得なし)。
  //   読むのは既存の見回り(pollSpeech → paintStatStrip)に相乗りし、5秒に1回まで。新しいタイマー・Observer は作らない。
  let videoGridOn = false;
  let videoGridSeatCount = 0;
  let videoGridSig = '';
  /** 計器用: いまの席の気持ちのまとめ(画面のゲージは会場共通の .nlsb-atm) */
  let videoGridMoodLabel = '';
  let videoGridReadAt = 0;
  /** 処理中の読み取りの番号(0=なし)。v0.1.2271: 古い読み取りが後の読み取りの印を消さないように */
  let videoGridInFlight = 0;
  let videoGridInFlightSince = 0;
  /** 席に反映した読み取りの番号。これより古い読み取りが後から返っても使わない */
  let videoGridAppliedSeq = 0;
  let videoGridPending = false;
  let videoGridReadSeq = 0;
  /** v0.1.2271(TNKC-52): ライブへの切り替え・reset で増やす。読み取りの結果は、始めたときと同じ世代のときだけ使う */
  let videoGridGen = 0;
  const resetVideoGridRead = () => {
    videoGridGen += 1;
    videoGridReadAt = 0;
    videoGridInFlight = 0;
    videoGridPending = false;
  };
  /** 最後に sync で受け取った種類('' は分からない) */
  let videoGridLastKind = '';
  let videoGridJumpKey = '';
  let videoGridJumpName = '';
  /** v0.1.2303: いま描いてよい席の数(下まで送るたびに増やす)・描いた席の順・全部の席の数 */
  let videoGridShown = VIDEO_GRID_PAGE_SEATS;
  /** @type {string[]} */
  let videoGridPainted = [];
  /** 描いた席の要素と中身。席を足すときに、中身が変わった席(アイコンが後から届いた人など)を見つける @type {Map<string, { unit: HTMLElement, sig: string }>} */
  const videoGridUnits = new Map();
  let videoGridTotal = 0;
  const VIDEO_GRID_READ_GAP_MS = 5000;
  // 人がまだ居ない冷開きだけ短くする。人が出たあとは 5 秒のまま。
  // 既存の見回り（pollSpeech → paintStatStrip）に相乗りする。新しいタイマーは作らない。
  const VIDEO_GRID_COLD_GAP_MS = 1500;
  /** 返事の来ない読み取りを待つ上限。過ぎたら次の見回りで読み直す */
  const VIDEO_GRID_READ_WAIT_MS = 15_000;
  /**
   * v0.1.2354: 開いただけで最初の 1 ページ(more・約20件)を読んだ動画の鍵。動画 1 本につき 1 回だけ。
   *   全部読む(all)は自動で始めない(低スペック機で数千件を続けて読まない)。reset・別の動画で消す。
   */
  let videoGridPrimedKey = '';
  /**
   * v0.1.2365: 最後に読めた動画のボード(会場の「場の空気・話題」1行バーが使う)。
   *   会場の帯は約 0.8 秒ごとに描くので、そのたびに storage を読まず、この 5 秒(冷開き 1.5 秒)に 1 回の読み取りの結果を使い回す。
   * @type {any}
   */
  let videoGridLastBoard = null;
  let videoGridBoardKey = '';
  /** リプレイを手動で開いてライブ席に名前が並んでいるときは、空の動画グリッドで隠さない */
  const liveLaneHasNamedSeats = () => {
    const tiles = deps.seatsHost?.querySelectorAll?.('.nlsb-venue-lane-stack:not(.nlsb-vgrid) .nl-story-userlane-cell');
    return !!(tiles && tiles.length);
  };
  const feedState = () => {
    try {
      const st = deps.commentFeed ? deps.commentFeed.getState() : null;
      const unreadReplies = videoGridLastBoard?.unreadReplies;
      return st && unreadReplies > 0 ? { ...st, unreadReplies } : st;
    } catch {
      return null;
    }
  };
  const pageTotal = () => videoGridLastBoard?.commentTotal;
  /** v0.1.2329: 描き終わったあとに呼ぶ(スクロールで続きを足す仕組みが、目印がまだ見えているか確かめる) */
  let afterVideoGridPaint = () => {};
  /** 読み込んだ数とボタン(コメントの続きはページの世界が取りに行く・ここは合図を送るだけ) */
  // v0.1.2308: 中身が同じなら DOM を触らない(約5秒おきの見回りで毎回作り直して、ちらついていた)
  let videoGridFeedSig = '';
  const paintFeedBar = () => {
    if (!deps.commentFeed) return;
    const st = videoGridOn ? feedState() : null;
    const sig = st != null ? videoCommentFeedBarHtml(st, { actionAttr: 'data-vgrid-feed', wrap: false, pageTotal: pageTotal() }) : '';
    if (sig === videoGridFeedSig) return;
    videoGridFeedSig = sig;
    if (!sig) {
      setHiddenIfChanged(videoGridFeed, true);
      videoGridFeed.replaceChildren();
      return;
    }
    if (!videoGridFeed.classList.contains('nlsb-feed-progress')) videoGridFeed.classList.add('nlsb-feed-progress');
    videoGridFeed.innerHTML = sig;
    setHiddenIfChanged(videoGridFeed, false);
  };
  /** 一番下のボタン: まだ描いていない顔があれば「続きの顔」、無くて続きのコメントがあれば「コメントの続きを読む」 */
  const paintMoreButton = () => {
    const rest = Math.max(0, videoGridTotal - videoGridPainted.length);
    const st = feedState();
    /** @param {string} text @param {string} kind */
    const show = (text, kind) => {
      setTextWithLoading(videoGridMore, text);
      if (videoGridMore.dataset.vgridMore !== kind) videoGridMore.dataset.vgridMore = kind;
      setHiddenIfChanged(videoGridMore, false);
    };
    // v0.1.2329(りんく「ボタンを押さなくてもスクロールで増えるように」): 何をすれば続きが出るかを一言で
    if (videoGridOn && rest > 0) {
      show(`${VIDEO_GRID_MORE_SEATS_PREFIX}（あと ${rest.toLocaleString('ja-JP')} 人）`, 'seats');
    } else if (videoGridOn && deps.commentFeed) {
      const told = ['loading', 'retrying', 'failed', 'wall'].includes(videoFeedPhase(st)); // まだ誰も出せていなくても、理由ともう一度読むボタンは出す
      if (videoGridPainted.length > 0 || told || videoCommentFeedMore(st, { pageTotal: pageTotal() })) {
        const end = st ? videoFeedEndLine(st) : { text: VIDEO_FEED_END_DONE, kind: 'done' };
        show(end.text, end.kind);
      }
      else if (videoHasNoComments(st, pageTotal())) show(VIDEO_NO_COMMENTS_TEXT, 'done');
      else setHiddenIfChanged(videoGridMore, true);
    } else if (videoGridOn && videoGridPainted.length > 0) {
      show(VIDEO_FEED_END_DONE, 'done'); // commentFeed が無い動画(ニコ動・録画)も全部出したら同じ一言
    } else {
      setHiddenIfChanged(videoGridMore, true);
    }
  };
  /** 下まで送った・ボタンを押した: 描いていない顔を足す。全部描いていたらコメントの続きを 1 ページ読む(遅延ロード) */
  const showMoreSeats = () => {
    if (!videoGridOn) return;
    if (videoGridTotal > videoGridShown) {
      videoGridShown += VIDEO_GRID_PAGE_SEATS;
      invalidateVideoGrid();
      return;
    }
    if (videoGridPainted.length < Math.min(videoGridShown, videoGridTotal)) return; // まだ描き終わっていない
    const st = feedState();
    // v0.1.2354: 押したときは失敗のあとでもすぐ読み直す(request が失敗の印を消す)。読み込み中・全部読んだら何もしない
    // v0.1.2359: 上の階を読み終えた(返信だけ残る)ときも頼まない。人が押したら再試行の回数は数え直す
    if (deps.commentFeed && st && !st.loading && videoFeedEndLine(st).kind === 'feed') {
      feedRetryStreak = 0;
      feedRetryAt = 0;
      askFeedMore(Date.now());
    }
  };
  /**
   * v0.1.2354: 会場を開いた・まだ 1 件も読んでいない → 「コメントの続きを読む」と同じ 1 ページを 1 回だけ頼む。
   *   これまでは POP(横の欄)を動かさないと最初のコメント読みが始まらず、会場が 0 人のままだった。
   *   前に見たリールは記録から席が並ぶが、コメント欄を開くまでこのページには1件も届かない(unread)。そのときは席があっても頼む(2026-12-30 本物のリール: 39人のまま止まった)。
   *   読み込み中・完了・失敗・満杯・既に読んだ件数がある・人が止めたときは何もしない(2 ページ目以降は autoStep)。
   */
  const primeVideoCommentFeed = () => {
    if (!deps.commentFeed || !deps.isOpen() || feedUserStopped) return;
    const key = String(deps.liveKey() || '') || '-'; // 鍵が分からなくても 1 回(空文字は「まだ」と区別できないため '-')
    if (videoGridPrimedKey === key) return;
    const st = feedState();
    if (!st || st.loading || st.done || st.error || st.full) return;
    if (Number(st.loaded) > 0 || (videoGridSeatCount > 0 && st.unread !== true)) return;
    videoGridPrimedKey = key;
    try { deps.commentFeed.request('more'); } catch { /* 読めなくても会場は止めない */ }
  };
  /**
   * v0.1.2354: スクロールで続きを読む「1 ページずつ」の見張り(タイマー・Observer は増やさない。状態だけ)。
   *   頼んだ時点の読み込み済み件数を覚え、届いた件数で「増えた / 0 件 / 失敗」を判断する。
   */
  let videoGridUserScrolled = false;
  let feedAskLoaded = -1;   // 頼んだときの件数(-1 = 頼んでいない)
  let feedAskAt = 0;
  let feedSawLoading = false;
  let feedRetryStreak = 0;
  let feedRetryAt = 0;
  /** 人が「止める」を押した動画は、押し直すか自分で下まで送るまで続けない */
  let feedUserStopped = false;
  let feedLastMode = '';
  const resetFeedPaging = () => {
    feedUserStopped = false;
    feedLastMode = '';
    videoGridUserScrolled = false;
    feedAskLoaded = -1;
    feedAskAt = 0;
    feedSawLoading = false;
    feedRetryStreak = 0;
    feedRetryAt = 0;
  };
  const stopFeedByUser = () => {
    feedUserStopped = true;
    videoGridUserScrolled = false;
  };
  /** 知らせが届くたび: 読み込み中を見たら覚える(頼んだ直後の「まだ始まっていない」と「0 件で終わった」を分ける) */
  const noteFeedChange = () => {
    const st = feedState();
    // 横の欄で「止める」が押されたときも、全部読む→途中 への変化で分かる
    const mode = String(st?.mode ?? '');
    if (feedLastMode === 'all' && mode === '' && st?.hasMore === true && !st.error) stopFeedByUser();
    feedLastMode = mode;
    if (feedAskLoaded < 0) return;
    if (st && st.loading) feedSawLoading = true;
  };
  /**
   * 次の 1 ページまでの待ち(ms)。0 = 今頼んでよい、正 = その分あとで、負 = 頼まない(読み込み中・全部読んだ)。
   * @param {number} now
   */
  const nextFeedWaitMs = (now) => {
    const st = feedState();
    if (!st) return -1;
    if (videoFeedExhausted(st)) { feedAskLoaded = -1; return -1; } // 本当に全部読んだ(満杯・上の階の読み終わりも)ときだけ止める
    if (videoFeedWallErrorText(st.error)) return -1; // 待っても頼んでも、ログインするまで変わらない
    if (st.retrying === true) return -1; // 間をあけて自分で読み直すところ。ここで頼むと待ちが縮んで、また断られる
    if (st.loading) { feedSawLoading = feedAskLoaded >= 0 || feedSawLoading; return -1; }
    const loaded = Number(st.loaded) || 0;
    if (feedAskLoaded >= 0) {
      if (loaded > feedAskLoaded) {
        feedRetryStreak = 0;
        feedRetryAt = 0;
      } else {
        // まだ始まっていない(知らせ待ち)なら少し待つ。始まって終わった・失敗した・待ちすぎたら 0 件として間をあける
        if (!feedSawLoading && !st.error && now - feedAskAt < VIDEO_GRID_FEED_WAIT_MS) return VIDEO_GRID_FEED_WAIT_MS - (now - feedAskAt);
        feedRetryStreak += 1;
        feedRetryAt = now + Math.min(VIDEO_GRID_RETRY_MAX_MS, VIDEO_GRID_RETRY_BASE_MS * 2 ** (feedRetryStreak - 1));
      }
      feedAskLoaded = -1;
    }
    // v0.1.2359(レビュー①): 失敗・0 件が上限まで続いたら自動では頼まない(429 で叱られ続けない)。押せば数え直す
    if (feedRetryStreak >= VIDEO_GRID_RETRY_LIMIT) return -1;
    return feedRetryAt > now ? feedRetryAt - now : 0;
  };
  /** 会場を開いているだけで続きを読んでよいか。最初の1ページは primeVideoCommentFeed */
  const feedMayRunAlone = () => {
    const st = feedState();
    return !document.hidden && !feedUserStopped && Number(st?.loaded) > 0 && st.auto !== false && st.mode !== 'all';
  };
  /** @param {number} now @param {boolean} [alone] 人が下まで送っていない */
  const askFeedMore = (now, alone = false) => {
    const st = feedState();
    feedAskLoaded = Number(st && st.loaded) || 0;
    feedAskAt = now;
    feedSawLoading = false;
    try { deps.commentFeed?.request(alone && deps.commentFeed.alsoReread ? 'auto' : 'more'); } catch { /* 読めなくても会場は止めない(次は間をあけて再試行) */ }
  };
  /** v0.1.2354: commentFeed が無い動画ページ(ニコ動・Twitch/Kick 録画など)は、横の欄と同じ合図でページの DOM を読み直してもらう */
  const askPageToReread = () => {
    try {
      const rt = typeof chrome !== 'undefined' ? chrome.runtime : null;
      const p = rt && typeof rt.sendMessage === 'function' ? rt.sendMessage({ type: VIDEO_WATCH_REREAD_MESSAGE, key: String(deps.liveKey() || ''), ...(deps.commentFeed || document.hidden ? {} : { autoMore: true }) }) : null;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* 合図が届かなくても、ページ側はクリック・可視復帰で読む */ }
  };
  const paintEmptyVideoGrid = (/** @type {{ emptyHint?: unknown, sourceUrl?: unknown, isShorts?: unknown, platform?: unknown, commentTotal?: unknown } | null | undefined} */ board) => {
    videoGridSig = 'empty';
    videoGridSeatCount = 0;
    videoGridPainted = [];
    videoGridTotal = 0;
    videoGridJumpKey = '';
    videoGridJumpName = '';
    videoGridBody.replaceChildren();
    videoGridMoodLabel = '';
    const hint = videoGridEmptyHint({
      emptyHint: board && board.emptyHint,
      sourceUrl: (board && board.sourceUrl) || (typeof location !== 'undefined' ? location.href : ''),
      isShorts: board && board.isShorts,
      platform: board && board.platform,
    });
    // v0.1.2354: 開いた直後に最初の 1 ページを読んでいるあいだは「読み込み中」。読めなかったときだけ今までの案内(ショートの「コメントボタンを押す」等)
    const st = feedState();
    const none = videoHasNoComments(st, board?.commentTotal);
    const loading = !none && (!!(st && (st.loading || st.retrying)) || (!!videoGridPrimedKey && !!st && !st.needsOpen && !st.done && !st.error && !(Number(st.loaded) > 0) && !st.full));
    const text = loading ? VIDEO_GRID_LOADING_CAPTION : none ? VIDEO_NO_COMMENTS_TEXT : videoGridHintWhileFeed(hint, st);
    setTextWithLoading(videoGridCaption, text);
    setTextWithLoading(videoGridEmpty, text);
    videoGridCaption.dataset.guide = 'hint';
    if (!videoGridOn) setVideoGridOn(true);
    else syncVenueTitle();
  };
  const paintVideoGridCaption = () => {
    const who = videoGridJumpName ? `（いまは「${videoGridJumpName}」）` : '';
    videoGridCaption.replaceChildren(
      document.createTextNode(`顔を押すと、その人のコメントへ飛びます${who}`),
      document.createElement('br'),
      document.createTextNode(VIDEO_GRID_LEGEND)
    );
    videoGridCaption.dataset.guide = 'legend';
    markLoading(videoGridCaption, '');
  };
  /** 描いた席の上限ではなく、読み込んだ人の数。 */
  const videoGridHeadCount = () => Math.max(videoGridSeatCount, videoGridTotal);
  /** 動画の席が出ているときの見出し。出ていなければ空（ライブの見出しは会場側が書く）。 */
  const videoGridTitleText = () => (videoGridOn ? `会場参加者 ${videoGridHeadCount().toLocaleString('ja-JP')}人` : '');
  /** 動画の席が出ているあいだ、見出しの人数をライブ席の 0 人ではなく席の数にする(v0.1.2273)。ライブでは呼ばない。 */
  const syncVenueTitle = () => {
    const el = deps.getRoot()?.querySelector?.('.nlsb-title');
    if (!el) return;
    // v0.1.2303: 人数は描いた席の数ではなく、読み込んだコメントの人の数(遅延ロードで描いていない人も数える)
    if (videoGridOn) setTextIfChanged(/** @type {HTMLElement} */ (el), videoGridTitleText());
    paintFeedBar();
    paintMoreButton();
    afterVideoGridPaint();
  };
  /** @param {boolean} on */
  const setVideoGridOn = (on) => {
    videoGridOn = on;
    videoGridHost.hidden = !on;
    deps.getRoot().classList.toggle('nlsb-vgrid-on', on);
    if (!on) {
      videoGridSeatCount = 0;
      videoGridShown = VIDEO_GRID_PAGE_SEATS;
      videoGridPainted = [];
      videoGridTotal = 0;
      videoGridFeed.hidden = true;
      videoGridFeedSig = '';
      videoGridMore.hidden = true;
      resetVideoGridRead();
      videoGridLastBoard = null; // v0.1.2365: ライブへ戻った・閉じたら、前の動画の話題を出さない
      videoGridSig = '';
      videoGridJumpKey = '';
      videoGridJumpName = '';
      videoGridBody.replaceChildren();
      videoGridMoodLabel = '';
      // v0.1.2275: 閉じたらライブの見出し人数に戻す(呼び出し元の共有更新)
      if (typeof deps.syncLiveHeadcount === 'function') deps.syncLiveHeadcount();
    } else {
      syncVenueTitle();
    }
  };
  /** @type {(score: number) => number} */
  let videoGridHeatStep = () => 0;
  /** @param {any} seat */
  const seatHeatScore = (seat) => reactionHeatScore({ likes: seat.likeTotal, replies: seat.replyCount });
  /** 絵文字(名前 → 画像)。Twitch・Kick はサービスごとに覚えた物、YouTube はこの動画のコメントにある物 */
  const emoteMap = () => new Map([...Object.entries(deps.emoteDict?.() || {}), .../** @type {{ name: string, url: string }[]} */ (videoGridLastBoard?.emotes || []).map((e) => /** @type {[string, string]} */ ([e.name, e.url]))]);
  /** 席を描いたあとに覚えた絵文字を、まだ文字だけの吹き出しにも当てる */
  const repaintEmotes = () => {
    const dict = videoGridOn ? emoteMap() : null;
    if (!dict?.size) return;
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (videoGridBody.querySelectorAll('.nlsb-vgrid-text:not(:has(.nl-emote))'))) {
      const segments = splitTextByEmotes(el.textContent, dict);
      if (segments) paintVenueBubbleText(el, '', segments);
    }
  };
  /** @param {any} seat */
  const buildVideoGridUnit = (seat) => {
    const unit = document.createElement('div');
    unit.className = 'nlsb-vgrid-unit';
    if (seat.key === videoGridJumpKey) unit.classList.add('nlsb-vgrid-jump');
    unit.dataset.vgridKey = seat.key;
    unit.dataset.vgridName = seat.name;
    unit.dataset.vgridUid = seat.tileUserId;
    const bubble = document.createElement('div');
    bubble.className = 'nlsb-vgrid-bubble';
    bubble.dataset.sentiment = seat.sentiment;
    if (seat.likeBand) bubble.dataset.likes = seat.likeBand;
    applyEmotionTone(bubble, seat.text, { emotion: seat.emotion });
    const text = document.createElement('div');
    text.className = 'nlsb-vgrid-text';
    paintVenueBubbleText(text, seat.text, splitTextByEmotes(seat.text, emoteMap()));
    if (seat.emotion && seat.emotion.icon) {
      const ico = document.createElement('span');
      ico.className = 'nlsb-vgrid-ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = seat.emotion.icon;
      bubble.append(ico, text);
    } else {
      bubble.appendChild(text);
    }
    const tile = deps.buildTile({ key: seat.key, userId: seat.tileUserId, faceKey: seat.faceKey, name: seat.name, avatar: seat.avatarUrl, lastAt: seat.lastAt });
    // 2026-12-17/18: 動画の会場の席にも、分かっている登録者数・フォロワー数を付ける（ライブの席と同じ箱・控え・札）
    if (tile instanceof HTMLElement) {
      boxVenueSeatFace(tile);
      noteVenueTile(tile, copyPersonIdentityFields({ userId: seat.tileUserId, channelId: seat.channelId || seat.userId }, seat), 'video');
    }
    const metaLine = [seat.timeLabel, seat.likeLabel].filter(Boolean).join(' ');
    if (metaLine) {
      let idEl = tile.querySelector('.nl-story-userlane-meta__id');
      if (!idEl) {
        const meta = tile.querySelector('.nl-story-userlane-meta');
        if (meta) {
          idEl = document.createElement('span');
          idEl.className = 'nl-story-userlane-meta__id';
          meta.appendChild(idEl);
        }
      }
      if (idEl) idEl.textContent = metaLine;
    }
    // ホバーカード・押したときの発言パネル(ライブの席と同じ口)。手元のコメントをそのまま渡す=新しい取得なし
    deps.hoverDataByEl.set(tile, {
      uid: seat.tileUserId,
      channelId: seat.userId,
      channelUrl: seat.channelUrl,
      displayName: seat.name || deps.displayName(seat.name, seat.tileUserId),
      count: seat.count,
      hasGift: seat.giftCount > 0,
      giftCount: seat.giftCount,
      venueRank: 0,
      lastAt: seat.lastAt,
      lastText: seat.text,
      recentTexts: seat.recentTexts,
      recentMetas: seat.recentMetas,
      platformId: deps.platformId
    });
    // v0.1.2308: ライブ配信の会場と同じく、顔を押すとその人のアカウントを開く(ライブの席は <a href> のタイル)。
    //   住所は席が持つ https のチャンネル住所を、ライブと同じ isSafeForeignProfileUrl で確かめたものだけ
    const href = String(seat.channelUrl || '');
    if (href && isSafeForeignProfileUrl(href, String(deps.platformId || 'youtube'))) {
      if (tile instanceof HTMLAnchorElement) {
        setAttrIfChanged(tile, 'href', href);
        setAttrIfChanged(tile, 'target', '_blank');
        setAttrIfChanged(tile, 'rel', 'noopener noreferrer');
      } else {
        tile.classList.add('nl-story-userlane-cell--linkable');
        tile.setAttribute('role', 'link');
        tile.tabIndex = 0;
        tile.dataset.nlProfileHref = href;
        tile.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          try { window.open(href, '_blank', 'noopener,noreferrer'); } catch { /* 開けなくても会場は止めない */ }
        });
      }
    }
    if (seat.replyCount && seat.replyCount > 0) {
      // 2026-12-09(りんく「返信はぶらさげる」「本人のサムネ・アカウント情報も」): 返信は親の吹き出しの下に、
      //   返した人の顔・名前(@ハンドル)・✓・投稿者の札つきで古い順に(横の欄と同じ部品 videoReplyAuthor.js)
      const repBox = document.createElement('div');
      repBox.className = 'nlsb-vgrid-replies nl-reply-surface';
      const head = document.createElement('div');
      head.className = 'nlsb-vgrid-replies-head';
      head.textContent = `↳ 返信 ${seat.replyCount.toLocaleString('ja-JP')} 件`;
      repBox.appendChild(head);
      const list = Array.isArray(seat.replies) ? seat.replies : [];
      const platform = String(deps.platformId || 'youtube');
      for (const r of list.slice(0, 3)) {
        const line = document.createElement('div');
        line.className = 'nlsb-vgrid-reply';
        // 部品の HTML は名前・本文をすべて escape 済み
        line.innerHTML = videoAuthorLineHtml({ ...r, isCreator: r.kind === 'creator', channelId: r.id }, platform);
        if (r.text) {
          const body = document.createElement('span');
          body.className = 'nlsb-vgrid-reply-text';
          paintVenueBubbleText(body, r.text, splitTextByEmotes(r.text, emoteMap()));
          line.appendChild(body);
        }
        const img = /** @type {HTMLImageElement | null} */ (line.querySelector('img.nl-reply-author__face'));
        img?.addEventListener('error', () => { img.src = faceForMarkedImg(img); }, { once: true });
        // 名前のリンクを押しても席の「押したら発言パネル」にしない
        for (const a of line.querySelectorAll('a')) a.addEventListener('click', (e) => e.stopPropagation());
        repBox.appendChild(line);
      }
      // 書いた行の数だけ引く(返信の行がまだ読めていない人は「ほか」でなく見出しの件数だけ)
      const rest = seat.replyCount - Math.min(3, list.length);
      if (list.length > 0 && rest > 0) {
        const moreEl = document.createElement('div');
        moreEl.className = 'nlsb-vgrid-replies-more nl-reply-more';
        moreEl.textContent = `ほか ${rest.toLocaleString('ja-JP')} 件`;
        repBox.appendChild(moreEl);
      }
      bubble.appendChild(repBox);
    }
    if ((seat.likeTotal && seat.likeTotal > 0) || (seat.replyCount && seat.replyCount > 0)) {
      const rx = document.createElement('span');
      rx.className = 'nl-story-userlane-reactions';
      rx.style.cssText = 'display:flex;gap:2px;justify-content:center;font-size: 10px;margin-top:1px;';
      if (seat.likeTotal && seat.likeTotal > 0) {
        const lb = document.createElement('span');
        lb.className = 'nl-story-userlane-like-badge';
        lb.textContent = `👍${likeCountLabel(seat.likeTotal)}`;
        rx.appendChild(lb);
      }
      if (seat.replyCount && seat.replyCount > 0) {
        const rb = document.createElement('span');
        rb.className = 'nl-story-userlane-reply-badge';
        rb.textContent = `💬${seat.replyCount}`;
        rx.appendChild(rb);
      }
      tile.appendChild(rx);
    }
    applyReactionHeat(tile, videoGridHeatStep(seatHeatScore(seat)));
    unit.append(bubble, tile);
    videoGridUnits.set(seat.key, { unit, sig: videoSeatSig(seat) });
    return unit;
  };
  /** @param {import('../lib/videoVenueGrid.js').VideoGridModel} model */
  const paintVideoGrid = (model) => {
    videoGridSeatCount = model.seatCount;
    const hintText = `新しい順です。${videoGridHeadCount().toLocaleString('ja-JP')}人`;
    const curHint = videoGridBody.querySelector('.nl-story-userlane-tier-hint');
    if (model.sig === videoGridSig && videoGridOn) {
      // まだ描いていない席だけ増えた場合も、段の人数を見出しに合わせる。
      if (curHint && model.bands.length === 1) setTextIfChanged(curHint, hintText);
      syncVenueTitle();
      return;
    }
    videoGridSig = model.sig;
    videoGridEmpty.textContent = '';
    videoGridMoodLabel = String(model.mood?.summaryLabel || '');
    const seats = model.bands.flatMap((b) => b.seats);
    // 顔の温度(反応の多さ)の段は、いま並んでいる全員の数から決める
    videoGridHeatStep = createReactionHeatStepper(seats.map(seatHeatScore));
    const keys = seats.map((x) => x.key);
    const curLane = videoGridBody.querySelector('.nl-story-userlane');
    // v0.1.2303: 描いた席の並びがそのまま先頭にあり、増えただけなら、増えた席だけ足す(遅延ロード・1万人でも描き直さない)
    const appendOnly = !!curLane && model.bands.length === 1 && videoGridPainted.length > 0
      && keys.length > videoGridPainted.length && videoGridPainted.every((k, i) => keys[i] === k);
    if (appendOnly && curLane) {
      for (const seat of seats.slice(0, videoGridPainted.length)) {
        const old = videoGridUnits.get(seat.key);
        if (old && old.sig !== videoSeatSig(seat)) old.unit.replaceWith(buildVideoGridUnit(seat));
      }
      const add = document.createDocumentFragment();
      for (const seat of seats.slice(videoGridPainted.length)) add.appendChild(buildVideoGridUnit(seat));
      curLane.appendChild(add);
      if (curHint) curHint.textContent = hintText;
      videoGridPainted = keys;
      paintVideoGridCaption();
      if (!videoGridOn) setVideoGridOn(true);
      else syncVenueTitle();
      return;
    }
    videoGridUnits.clear();
    beginVenueTiles('video'); // 席を全部作り直すので、捨てた席を人数の札の控えに残さない
    const frag = document.createDocumentFragment();
    for (const band of model.bands) {
      const wrap = document.createElement('div');
      wrap.className = 'nl-story-userlane-tier-wrap';
      wrap.dataset.vgridBand = String(band.band);
      const hint = document.createElement('p');
      hint.className = 'nl-story-userlane-tier-hint';
      hint.textContent = model.bands.length === 1 ? hintText : band.hint;
      const lane = document.createElement('div');
      lane.className = 'nl-story-userlane';
      for (const seat of band.seats) lane.appendChild(buildVideoGridUnit(seat));
      wrap.append(hint, lane);
      frag.appendChild(wrap);
    }
    videoGridPainted = keys;
    paintVideoGridCaption();
    videoGridBody.replaceChildren(frag);
    if (!videoGridOn) setVideoGridOn(true);
    else syncVenueTitle();
  };
  /** @param {unknown} contentKind */
  const syncVideoGrid = (contentKind) => {
    if (typeof deps.getVideoBoard !== 'function') return; // ニコ生版の会場はここで終わり(何も変えない)
    const kind = String(contentKind || '');
    if (kind) videoGridLastKind = kind;
    if (!deps.isOpen() || (kind && !isVideoVenueContentKind(kind))) {
      // v0.1.2271(TNKC-52 #1): 出ていなくても世代を進める(処理中の動画の読み取りが、ライブの席の上に戻ってこない)
      if (videoGridOn) setVideoGridOn(false);
      else resetVideoGridRead();
      return;
    }
    if (!isVideoVenueContentKind(kind)) return; // 種類がまだ分からない間は、いまの見た目のまま(行き来させない)
    const now = Date.now();
    // v0.1.2271(TNKC-52 #4): 間隔は「最後に読みに行った時刻」だけで決める。
    // v0.1.2359: 人が居るあとは 5 秒に 1 回。まだ 0 人の冷開きだけ 1.5 秒（キャッシュ済みは最初の読みで人が居るので 5 秒のまま）。
    if (videoGridInFlight && now - videoGridInFlightSince < VIDEO_GRID_READ_WAIT_MS) { videoGridPending = true; return; }
    const readGap = videoGridTotal > 0 ? VIDEO_GRID_READ_GAP_MS : VIDEO_GRID_COLD_GAP_MS;
    if (videoGridReadAt && now - videoGridReadAt < readGap) return;
    videoGridPending = false;
    videoGridReadSeq += 1;
    const seq = videoGridReadSeq;
    const gen = videoGridGen;
    videoGridInFlight = seq;
    videoGridInFlightSince = now;
    videoGridReadAt = now;
    // v0.1.2354: commentFeed が無い動画ページは、会場が開いているこの 5 秒に 1 回の読み取りに相乗りして読み直しを頼む(新しいタイマーなし)
    if (!deps.commentFeed || deps.commentFeed.alsoReread === true) askPageToReread(); // v0.1.2369: Twitch 録画は続きの読み込みと DOM の読み直しの両方
    const forLive = deps.liveKey();
    const stillCurrent = () => gen === videoGridGen && isVideoVenueContentKind(videoGridLastKind) && deps.isOpen() && forLive === deps.liveKey();
    Promise.resolve()
      .then(() => deps.getVideoBoard())
      .then((board) => {
        if (!stillCurrent() || seq < videoGridAppliedSeq) return;
        videoGridAppliedSeq = seq;
        // 同じ動画のカードを読めなかったときだけ前回の席を保つ。正常な空配列は反映する。
        if (videoGridSeatCount && videoGridBoardKey === forLive &&
            (board?.contentKind !== 'video' || !Array.isArray(board.rows))) return;
        videoGridBoardKey = forLive;
        videoGridLastBoard = board && typeof board === 'object' ? board : null;
        // v0.1.2303: 描くのは videoGridShown 席まで(遅延ロード)。人数は全部の席で数える
        const allRows = board && typeof board === 'object' && Array.isArray(board.rows) ? board.rows : [];
        videoGridTotal = allRows.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + (isVideoSeatAuthor(r) ? 1 : 0), 0);
        const model = buildVideoVenueGridModel(board, { nowMs: Date.now(), maxSeats: videoGridShown });
        if (!model || model.seatCount === 0) {
          // 0席でもライブ空会場へ戻さない。ただし手動リプレイでライブ席が既にあるときは隠さない
          if (liveLaneHasNamedSeats()) {
            if (videoGridOn) setVideoGridOn(false);
          } else {
            primeVideoCommentFeed(); // v0.1.2354: 開いただけで最初の 1 ページを読む(動画 1 本につき 1 回・ショートも同じ)
            paintEmptyVideoGrid(board); // 読んでいるあいだは「読み込み中」、読めなかったときだけ案内
          }
          videoGridReadAt = now; // 空でも、次に読むのは冷開きの間隔のあと
          return;
        }
        paintVideoGrid(model);
        primeVideoCommentFeed();
        deps.retryFaces?.(); // 一度読めなかった顔は、間をあけて読み直す(ライブの席と同じ)
        deps.renderTopSupporters?.(buildVideoTopSupporters(board), () => buildVideoTopSupporters(board, allRows.length).map((x) => x.participant)); // 応援者トップも席と同じボードから(影響力の並びは全員から)
      })
      .catch(() => { /* 動画の席の失敗で会場を止めない */ })
      .finally(() => {
        if (videoGridInFlight !== seq) return;
        videoGridInFlight = 0;
        // 読み取り中にカードが増えていたら、間隔を待たずに取り直す(新しいタイマーは使わない)
        if (videoGridPending && (isVideoVenueContentKind(videoGridLastKind) || !videoGridLastKind) && deps.isOpen()) {
          videoGridPending = false;
          videoGridReadAt = 0;
          syncVideoGrid(videoGridLastKind || 'video');
        }
      });
  };
  /** 録画・動画のカードが増えたとき、5秒の間隔を待たずに席を取り直す(ライブでは動かない) */
  const invalidateVideoGrid = () => {
    if (videoGridLastKind && !isVideoVenueContentKind(videoGridLastKind)) return;
    videoGridReadAt = 0;
    if (!deps.isOpen()) { videoGridPending = true; return; }
    syncVideoGrid(videoGridLastKind || 'video');
  };
  /**
   * 上の顔を押したら、その人の吹き出しへ飛んで光らせる(動画の席が出ているときだけ)。発言パネルはライブと同じく開く。
   * @param {MouseEvent} e
   */
  const onTopBarVideoJump = (e) => {
    if (!videoGridOn) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const cell = e.target instanceof HTMLElement ? e.target.closest('.nlsb-topbar-cell') : null;
    if (!(cell instanceof HTMLElement)) return;
    const data = deps.hoverDataByEl.get(cell);
    const units = /** @type {HTMLElement[]} */ (Array.from(videoGridBody.querySelectorAll('.nlsb-vgrid-unit')));
    const target = pickVideoGridJumpTarget(
      {
        uid: data?.uid,
        // 顔の札の id の行と title の id の部分(YouTube はハンドル)。名前の行は id ではないので入れない
        ids: [cell.querySelector('.nl-story-userlane-meta__id')?.textContent, String(cell.querySelector('[title]')?.getAttribute('title') || '').split(' | ').pop()],
        names: [data?.displayName, cell.querySelector('.nl-story-userlane-meta__name')?.textContent]
      },
      units.map((u) => ({ key: String(u.dataset.vgridKey || ''), uid: String(u.dataset.vgridUid || ''), name: String(u.dataset.vgridName || '') }))
    );
    const targetEl = target >= 0 ? units[target] : null;
    if (!(targetEl instanceof HTMLElement)) return; // 吹き出しが無い・別人かもしれない人は今までどおり(普段のクリック)
    e.preventDefault(); // このあと発言パネルも開く(その人のページへはパネルから・2026-12-23)
    deps.closeHoverCard();
    for (const u of units) if (u !== targetEl && u instanceof HTMLElement) u.classList.remove('nlsb-vgrid-jump');
    targetEl.classList.add('nlsb-vgrid-jump');
    videoGridJumpKey = String(targetEl.dataset.vgridKey || '');
    videoGridJumpName = String(targetEl.dataset.vgridName || '');
    paintVideoGridCaption();
    try { targetEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); } catch { /* 飛べなくても光らせる */ }
  };
  if (typeof deps.getVideoBoard === 'function') deps.topBarList.addEventListener('click', onTopBarVideoJump, true);
  // v0.1.2303: 下まで送ったら続きの顔を足す(遅延ロード)・ボタンでも同じ。「全部読む」「止める」は合図を送るだけ
  if (typeof deps.getVideoBoard === 'function') {
    // v0.1.2329: 下端の「続き」ボタン自体を目印にして、見えたら自動で続きを足す(新しい DOM・DOM の変化の見張りは無し)。
    // v0.1.2354(りんく「スクロールで途中で止まる」): 旧版は通信を「1 回のスクロールにつき 3 ページ」に絞っていたため、
    //   読んだページに新しい人がいない・失敗した・0 件だったときに、一番下にいても止まったままになっていた。
    //   一番下が見えているあいだは 1 ページずつ続ける。
    // 2026-12-29(りんく「会場モードスクロールしないとPOPなどがよみこまれなかった」): 会場を開いていれば、スクロールしなくても続ける
    //   (横の欄を開いているときの続き読みと同じ)。人が止めた・サービスが auto を下ろしたときは、下まで送ったときだけ読む。
    //   読み込み中は重ねない・失敗/0 件は間をあけて再試行・本当に読み終わった(done/満杯)ときだけ止める。'all' は使わない。
    const AUTO_GAP_MS = 1200;          // 低スペック機: 1.2 秒に 1 回まで
    const FEED_GAP_MS = 2000;          // 通信は 2 秒に 1 回まで(YouTube に叱られない間隔・全部読むと同じ)
    let sentinelVisible = false;
    let ioVisible = false;
    let geomNear = false;
    /** @type {any} */
    let autoTimer = 0;
    let lastAutoAt = 0;
    const autoStep = () => {
      autoTimer = 0;
      if (!videoGridOn || !deps.isOpen()) return;
      const now = Date.now();
      if (sentinelVisible && videoGridTotal > videoGridShown) {
        if (now - lastAutoAt < AUTO_GAP_MS) { kickAuto(AUTO_GAP_MS - (now - lastAutoAt)); return; }
        lastAutoAt = now;
        showMoreSeats(); // 手元の DOM だけ
        kickAuto(AUTO_GAP_MS); // 描き直しを待たずに、下端が見えていれば次の席も見る
        return;
      }
      if (sentinelVisible && videoGridPainted.length < Math.min(videoGridShown, videoGridTotal)) {
        kickAuto(AUTO_GAP_MS); // 描き終わっていないあいだは止めない(あと N 人が残ったままにしない)
        return;
      }
      const asked = sentinelVisible && videoGridUserScrolled;
      if (!deps.commentFeed || !(asked || feedMayRunAlone())) return;
      const wait = nextFeedWaitMs(now);
      if (wait > 0) { kickAuto(wait); return; }
      if (wait < 0) return; // 読み込み中(届いたら onChange が呼ぶ)・本当に全部読んだ
      if (now - lastAutoAt < FEED_GAP_MS) { kickAuto(FEED_GAP_MS - (now - lastAutoAt)); return; }
      lastAutoAt = now;
      askFeedMore(now, !asked);
      if (feedState()?.auto === false) videoGridUserScrolled = false; // 自動の上限を超えたら、送るたびに1回だけ
      kickAuto(VIDEO_GRID_FEED_WAIT_MS); // 知らせが 1 つも来なくても、待ちすぎたら 0 件として再試行する
    };
    let autoDueAt = 0;
    /** 1 本のタイマーだけ使う。もっと早く見直したいときは早い方へ付け替える(遅い方を残さない) */
    const kickAuto = (/** @type {number} */ ms = 50) => {
      const due = Date.now() + Math.max(50, ms);
      if (autoTimer) {
        if (due >= autoDueAt) return;
        clearTimeout(autoTimer);
      }
      autoDueAt = due;
      autoTimer = setTimeout(autoStep, due - Date.now());
    };
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        for (const en of entries) ioVisible = en.isIntersecting;
        sentinelVisible = ioVisible || geomNear;
        if (sentinelVisible) kickAuto();
      }, { root: deps.seatsHost, rootMargin: `0px 0px ${VIDEO_GRID_NEAR_BOTTOM_PX}px 0px` })
      : null;
    io?.observe(videoGridMore);
    // スクロールの意思(ホイール・指・キー・つまみ)。一度あれば、一番下が見えているあいだは続きを読む
    const userScrolled = () => { videoGridUserScrolled = true; if (sentinelVisible) kickAuto(); };
    for (const ev of ['wheel', 'touchmove']) deps.seatsHost.addEventListener(ev, userScrolled, { passive: true });
    // つまみを引いたスクロールも人の操作。描き足しで位置がずれただけ(描いた直後)は数えない。
    // 目印(IntersectionObserver)が「見えていない」のままでも、スクロール位置が下端なら続きを出す(あと N 人で止まらない)。
    let lastPaintAt = 0;
    let lastTop = 0;
    deps.seatsHost.addEventListener('scroll', () => {
      const el = deps.seatsHost;
      const top = el.scrollTop;
      geomNear = el.scrollHeight > 0 && top + el.clientHeight >= el.scrollHeight - VIDEO_GRID_NEAR_BOTTOM_PX;
      sentinelVisible = io ? (ioVisible || geomNear) : geomNear;
      if (top > lastTop + 40 && Date.now() - lastPaintAt > 400) userScrolled();
      else if (sentinelVisible) kickAuto();
      lastTop = top;
    }, { passive: true });
    deps.seatsHost.addEventListener('keydown', (e) => { if (['PageDown', 'End', 'ArrowDown', ' '].includes(e.key)) userScrolled(); });
    // 描き終わった・コメントが届いたら、目印がまだ見えていれば次へ(IntersectionObserver は変化のときしか知らせないため)
    deps.commentFeed?.onChange?.(() => {
      noteFeedChange();
      kickAuto();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kickAuto(); });
    afterVideoGridPaint = () => {
      lastPaintAt = Date.now();
      kickAuto();
    };
    videoGridMore.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showMoreSeats();
    });
    videoGridFeed.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('[data-vgrid-feed]') : null;
      if (!btn || !deps.commentFeed) return;
      e.preventDefault();
      e.stopPropagation();
      const mode = String(btn.getAttribute('data-vgrid-feed') || '');
      if (mode === 'all' || mode === 'stop' || mode === 'more') {
        if (mode === 'stop') stopFeedByUser();
        else feedUserStopped = false;
        deps.commentFeed.request(mode);
      }
    });
    // 読み込んだ数が変わったら、その1行とボタンだけ描き直す(席はカードが変わったときに読み直す)
    deps.commentFeed?.onChange?.(() => {
      deps.onLoadChange?.();
      if (!videoGridOn) return;
      if (videoGridSig === 'empty') paintEmptyVideoGrid(videoGridLastBoard); // 「読み込んでいます…」を、止まった理由と並べて残さない
      paintFeedBar();
      paintMoreButton();
    });
  }
  // v0.1.2281: 録画・動画のカードが増えたとき、5秒の間隔を待たずに席を取り直す(新しいタイマーは使わない)
  if (typeof deps.getVideoBoard === 'function') {
    try {
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('nlsb-video-board-changed', invalidateVideoGrid);
      }
      onNegativeVisibilityChange(invalidateVideoGrid);
      const storageOnChanged = typeof chrome !== 'undefined' ? chrome.storage?.onChanged : null;
      storageOnChanged?.addListener?.((/** @type {any} */ changes, /** @type {string} */ area) => {
        if (area !== 'local') return;
        if (VIDEO_WATCH_CARD_KEYS.some((k) => changes?.[k])) invalidateVideoGrid(); // v0.1.2322: ニコ動のカードも
      });
    } catch { /* 古い DOM でも、次の定期 sync で読む */ }
  }

  return {
    /** 会場の数字の帯を描くたびに呼ぶ(種類が video / live_replay のとき読む。ライブは変えない) */
    sync: syncVideoGrid,
    /** 動画を移った・会場を閉じた */
    reset: () => {
      videoGridPrimedKey = ''; // v0.1.2354: 別の動画・閉じたあとは、また 1 回だけ読んでよい
      videoGridLastBoard = null; // v0.1.2365: 別の動画の話題を引きずらない
      resetFeedPaging();
      if (videoGridOn || videoGridSig) setVideoGridOn(false);
      else resetVideoGridRead();
    },
    /**
     * v0.1.2365: 会場の「場の空気・話題」1行バーに渡す、最後に読めた動画のボード(同期・新しい読み取りなし)。
     *   ライブ(種類が video / live_replay 以外)では null を返し、ライブの帯は今までどおりレーンの鏡で描く。
     */
    lastBoard: () => (isVideoVenueContentKind(videoGridLastKind) ? videoGridLastBoard : null),
    /** 会場の「読み込み中」(venueLoadingSign.js)に渡す、いまの読み込みの様子 */
    loadState: () => ({ on: isVideoVenueContentKind(videoGridLastKind), unread: isVideoVenueContentKind(videoGridLastKind) && !feedState() && isVideoCommentsNeverRead(deps.platformId), seats: videoGridSeatCount > 0, feed: feedState() ?? videoGridLastBoard?.commentFeed ?? null }),
    repaintEmotes,
    /** テスト・診断用 */
    isOn: () => videoGridOn,
    /** いま描いている席の数（最初は 60）。見出しの人数には使わない。 */
    seatCount: () => videoGridSeatCount,
    /** 読み込んだ人の数。描いた席が 60 でも、見出しはこちらを出す。 */
    headCount: () => videoGridHeadCount(),
    /** 動画の席が出ているときの見出し。出ていなければ空。 */
    titleText: () => videoGridTitleText(),
    /** 出ている吹き出しの色の件数(計器の「出ている」用。保存データの見積もりではない) */
    sentimentCounts: () => {
      const counts = { positive: 0, negative: 0, neutral: 0, summaryLabel: '', colors: /** @type {string[]} */ ([]) };
      if (!videoGridOn) return counts;
      const bubbles = videoGridBody.querySelectorAll('.nlsb-vgrid-bubble[data-sentiment]');
      for (let i = 0; i < bubbles.length; i += 1) {
        const el = bubbles[i];
        const s = String(el.getAttribute('data-sentiment') || '');
        if (s === 'positive' || s === 'negative' || s === 'neutral') counts[s] += 1;
        const tone = String(el.getAttribute('data-tone') || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(tone)) counts.colors.push(tone.toLowerCase());
      }
      counts.summaryLabel = videoGridMoodLabel;
      return counts;
    },
  };
}
