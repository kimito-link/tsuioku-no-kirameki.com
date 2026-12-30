import { readVideoCardOf } from '../../src/lib/videoWatch/readSavedVideoCard.js';
// venue-inline-entry.js — ニコ生版の視聴ページの「🏟 会場モード」(content-entry.js が呼ぶ mountVenueBarButton)を、
//   YouTube の視聴ページでそのまま動かす入口(content script・上の枠だけ)。
//   ニコ生版は視聴ページの URL(/watch/lv…)で配信を決める。YouTube の視聴ページは /watch?v=… なので、
//   動画の疑似 lv を venueBar に教えてから(ビルド時に足す __ytSetVenueLiveId)、ニコ生版と同じ呼び方で出す。
//   会場の作り・見た目・席・吹き出し・読み上げはニコ生版の venueBar.js のまま(手を加えない)。
//   ★2026-11-04 りんく「このかたちがいい」(ニコ生版の視聴ページのボタン)・「画面をくろくおおわないで」(0.1.69 の重ね窓は撤去)。
import { pseudoLvForVideoId, ytImportantVoiceReasonOfKey, streamKeyForWatchUrl, ytSummaryToNicoSnapshot } from './ytNicoShim.js';
import { ytInstallLocalAssetUrls, ytPrefetchLocalAssets, ytPrefetchLocalAssetsInOrder } from './ytLocalAssetUrls.js';
import { listBundledEffectSoundPaths } from '../../src/lib/effectSoundPlayer.js';
import { VENUE_STAT_STRIP_FACE_PATHS } from '../../src/lib/venueStatStrip.js';
import { listCharaLiveImagePaths } from '../../src/lib/charaLiveStage.js';
import { VoicePlayer } from '../../src/lib/voicePlayer.js';
import { ytShouldVoiceWhenCrowded, ytCrowdSpeedBoost, YT_VOICE_CROWD_QUEUE } from '../../src/lib/youtube/ytVoicePriority.js';
import { createYtVoiceReadLog } from '../../src/lib/youtube/ytVoiceReadLog.js';
import { ytCommentSendReasonText } from '../../src/lib/youtube/ytCommentSendReason.js';
// @ts-ignore ビルド時に venueBar.js の末尾へ足す(scripts/build-youtube-ext.mjs の ytVenueLiveIdPlugin)
import { mountVenueBarButton, __ytSetVenueLiveId } from '../../src/extension/venueBar.js';
// ニコ生版の放送ページと同じ見回り: 拡張が入れ替わったあと古い版のまま止まったページを、自分で読み込み直す
//   (content-entry.js の startOrphanTabAutoReloadInPage。2026-11-04 実機: 更新後も古い会場が動き続け、キャラ画像が読めない)。
import { platformOfHostname } from '../../src/lib/platform/streamPlatform.js';
import { venuePagePlatformId } from '../../src/lib/platform/venuePagePlatform.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { isExtensionContextAlive } from '../../src/lib/reportSilentError.js';
import { createPageWatchScheduler } from '../../src/lib/pageWatchScheduler.js';
import { watchPageUrl, WATCH_VIDEO_CHANGED_EVENT } from '../../src/extension/watchPageUrl.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { installLastStreamUrlRemember } from './pfLastStreamUrl.js';
import { venueRootVisibilityAction } from '../../src/lib/venueWatchPageVisibility.js';
import { VIDEO_WATCH_CARD_KEYS, KEY_VIEWER_BEHAVIOR_BOARD, KEY_VENUE_BUTTON_VISIBLE } from '../../src/lib/storageKeys.js';
import { readVenueButtonSetting } from '../../src/lib/venueButtonSetting.js';
import { videoCardWrapForKey } from '../../src/lib/youtube/ytVideoWatchCard.js';
import { ytRelatedVideosFromDom, countYtRelatedLiveVideos } from '../../src/lib/youtube/ytRelatedVideos.js';
import { hypePointsFromDom, hypeRankFromRootAttr } from '../../src/lib/videoWatch/videoOfficialMetrics.js';
import { videoBoardFromWatchCard } from '../../src/lib/youtube/ytVenueStandaloneVideo.js';
import { createVideoBoardArchiveHydrator, readVideoArchiveViaRuntime, countVideoArchiveViaRuntime } from '../../src/lib/videoWatch/videoBoardArchiveHydrate.js';
import { videoIdentityFromUrl } from '../../src/lib/videoWatch/videoIdentity.js';
import { canPostVideoComment, postVideoComment } from '../../src/lib/videoWatch/videoCommentPost.js';
import { isMixchMoviePageKey, venueVideoPageFromUrl, venueVideoSummarySeed, vodWatchPageFromUrl } from '../../src/lib/videoWatch/vodWatchUrl.js';
import { ytChatDeletedHintKey, ytSummaryWithoutDeleted } from '../../src/lib/youtube/ytChatDeleted.js';
import { applyVenueToggleClearance } from '../../src/lib/venueToggleClearance.js';
import { reattachVenueOverlayHost } from '../../src/lib/venueOverlayHost.js';
import { readPlatformEventBoards } from './ytVenueEventBoards.js';
import { createYtVenueCommentFeed } from './ytVenueCommentFeed.js';
import { createVodVenueCommentFeed } from '../../src/lib/videoWatch/vodVenueCommentFeed.js';

/** Twitch/Kick の視聴ページで動いているか(council/twitch-support-PLAN.md・会場は YouTube と同じくニコ生版の venueBar をそのまま使う) */
const PAGE_PLATFORM = platformOfHostname(location.hostname);
/** 会場の数字の帯を、このページのサービスに合わせる(youtube / niconico / twitch など・ytVenueBoot.js の1つで決める)。 */
const STAT_PLATFORM = venuePagePlatformId(location.hostname);
/** YouTube 以外のページか(v0.1.2322: ニコニコ動画も。YouTube のコメントの読み込み・スーパーチャットを出さない) */
const IS_TWITCH_PAGE = STAT_PLATFORM !== 'youtube';
/** ニコニコ動画の通常動画のページ(会場から発言する口は無い=入力欄を出さない) */
const IS_NICO_VIDEO_PAGE = STAT_PLATFORM === 'niconico';
applyVenueToggleClearance(document, PAGE_PLATFORM?.id);

/** @returns {string} 視聴ページの配信キー(YouTube は動画 id・Twitch は記録のある配信キー)。視聴ページでなければ '' */
function currentVideoId() {
  const href = watchPageUrl();
  // v0.1.2263: 録画・動画のページ(Twitch・Kick・ツイキャス・TikTok)は、チャンネルの配信の鍵でなく録画・動画の鍵(pageKey)。
  //   会場のコメント・帯の再生数が、そのチャンネルのライブでなく開いている録画のものになる(videoCardWrapForKey と同じ鍵)
  const vod = venueVideoPageFromUrl(href);
  if (vod) return vod.pageKey;
  return streamKeyForWatchUrl(href);
}

// ニコ生版の会場は、ニコ生の視聴ページの文字の大きさ(16px)を受け継ぐ前提で作られている(例: 人の札の幅 26ch)。
//   YouTube の視聴ページは html の文字が 10px なので、札が 140px に細くなり1〜2文字ずつ折り返していた(2026-11-04 実測:
//   ニコ生 224px・YouTube 140px)。会場の根元だけ、ニコ生のページと同じ 16px にする(会場の中の見た目はニコ生版のまま)。
function ensureBaseFontSize() {
  if (document.getElementById('ytNlsbVenueBaseFont')) return;
  const st = document.createElement('style');
  st.id = 'ytNlsbVenueBaseFont';
  st.textContent = '#nlsb-venue-root{font-size:16px;}';
  (document.head || document.documentElement).appendChild(st);
}

let mountedVid = '';
/** 録画・動画の入口へ最後に知らせた動画 */
let shownVid = '';
/** v0.1.2375: 録画のコメントの続きを読めるサービス(録画の入口 vod-video-watch-entry.js の vodFeedReaders と同じ並び) */
// 2026-12-07: ニコニコ動画も(過去ログを読み足す・nico-video-watch-entry.js。動画の id は videoIdentityFromUrl の sm9 など)
const VOD_FEED_PLATFORMS = new Set(['twitch', 'kick', 'twitcasting', 'tiktok', 'niconico', 'instagram', 'mixch', 'whowatch']);
/** v0.1.2303: YouTube の動画のコメントを全部読む(会場の「コメントを全部読む」・下まで送ったら続き)。ほかのサービスでは使わない */
const ytCommentFeed = IS_TWITCH_PAGE ? null : createYtVenueCommentFeed({ getVideoId: () => (/^[A-Za-z0-9_-]{11}$/.test(mountedVid) ? mountedVid : '') });
/** v0.1.2369: Twitch 録画のコメントの続き(下まで送ると録画の入口が次の 1 ページを足す)。
 *  v0.1.2375: Kick・ツイキャスの録画も同じ形(動画の id は録画の入口が書くのと同じ vodWatchPageFromUrl から)。ほかのサービスでは使わない */
const twVodFeed = VOD_FEED_PLATFORMS.has(STAT_PLATFORM) ? createVodVenueCommentFeed(document, {
  getVideoId: () => {
    if (IS_NICO_VIDEO_PAGE) return videoIdentityFromUrl(location.href)?.key || '';
    const page = vodWatchPageFromUrl(watchPageUrl());
    if (!page || (page.platform === 'mixch' && !isMixchMoviePageKey(page.pageKey))) return '';
    return page.videoId;
  },
}) : null;
/**
 * 会場の数字の帯の材料(ニコ生版 v0.1.1963・パネルを開かなくても数字が出る)。パネルが受け取るのと同じ形のスナップショットを、
 *   配信のまとめ(yt_stream_summaries)から作る(記録件数はまとめの itemCount)。15秒に1回まで(venueStatCardsSelf.js)。
 */
async function statCardsSource() {
  const vid = mountedVid;
  if (!vid) return null;
  // v0.1.2263: 再生数は動画のカード(横の欄と同じ正本)から。同じ1回の読みで一緒に取る(通常動画で帯に「再生」が出なかった)
  //   YouTube もほかのサービスの録画・動画も、同じ読み口(videoCardWrapForKey)で鍵の合うカードだけ使う
  const deletedKey = ytChatDeletedHintKey(vid);
  const bag = await chrome.storage.local.get(['yt_stream_summaries', deletedKey, ...VIDEO_WATCH_CARD_KEYS]);
  const all = (bag && bag.yt_stream_summaries) || {};
  const isLive = all[vid]?.contentKind === 'live' || all[vid]?.isLive === true;
  const wraps = VIDEO_WATCH_CARD_KEYS.map((k) => bag?.[k]);
  const card = isLive ? videoCardWrapForKey(wraps, vid) : await readVideoCardOf(wraps, vid, chrome.runtime);
  // 録画・動画のページはまとめが無い(記録していない)ことが多い。動画のカードがあれば、それだけで帯を作る(再生・コメント)
  // 録画の鍵は、カードがまだ無くても動画(冷開きで会場がライブの 0 人のまま止まらない)。読み直しは会場の既存の見回り
  let sum = venueVideoSummarySeed(vid, all, card);
  if (!sum) return null;
  sum = ytSummaryWithoutDeleted(sum, bag?.[deletedKey]);
  if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
    const rootEl = document.documentElement;
    const kindVid = String(rootEl?.getAttribute('data-nl-yt-kind-video-id') || '');
    const kindOk = !kindVid || kindVid === vid;
    if (sum.slotLikeCount == null && kindOk) {
      const rawLike = String(rootEl?.getAttribute('data-nl-yt-like-count') || '');
      if (/^\d+$/.test(rawLike)) sum = { ...sum, slotLikeCount: Number(rawLike) };
    }
    if (sum.slotHypeCount == null && kindOk) {
      const rawHype = String(rootEl?.getAttribute('data-nl-yt-hype-points') || '');
      const domHype = /^\d+$/.test(rawHype) ? Number(rawHype) : (sum.contentKind === 'video' ? hypePointsFromDom(document) : null);
      if (domHype != null) sum = { ...sum, slotHypeCount: domHype };
    }
    if (sum.slotHypeRank == null) {
      const rank = hypeRankFromRootAttr(rootEl, vid);
      if (rank != null) sum = { ...sum, slotHypeRank: rank };
    }
    if (sum.relatedLiveCount == null) {
      const relLive = countYtRelatedLiveVideos(ytRelatedVideosFromDom(document));
      if (relLive > 0) sum = { ...sum, relatedLiveCount: relLive };
    }
  }
  return { snapshot: ytSummaryToNicoSnapshot(sum, vid, '', all, card) };
}
/**
 * v0.1.2270(TNKC-50): 会場モードの動画の席+吹き出しの材料。横の欄と同じ動画のカードのボード(新しい取得なし・保存済みを読むだけ)。
 *   会場は種類が 'video' のときだけ呼ぶ(ライブは呼ばれない)。鍵の合うカードが無ければ null。
 */
async function videoBoardSource() {
  const vid = mountedVid;
  if (!vid) return null;
  const bag = await chrome.storage.local.get([...VIDEO_WATCH_CARD_KEYS]);
  const wrap = await readVideoCardOf(VIDEO_WATCH_CARD_KEYS.map((k) => bag?.[k]), vid, chrome.runtime);
  // v0.1.2329: 81 人目からは記録の箱にある(横の欄と同じ箱から戻す・80 人で止めない)
  return hydrateVideoBoard(wrap, videoBoardFromWatchCard);
}
const hydrateVideoBoard = createVideoBoardArchiveHydrator({ readArchive: readVideoArchiveViaRuntime(chrome), countArchive: countVideoArchiveViaRuntime(chrome) });
/** 視聴キーが一瞬でも取れなくなった時刻。取れていれば 0 */
let watchKeyMissingSince = 0;
/** 視聴ページ以外(ホーム・検索など)へ移ったら、会場の根を隠す。
 *   サイドパネルで幅が狭くなり配信ページが組み直されてキーが一瞬空になっても、
 *   すぐには閉じない(少し待って、本当に視聴ページでなくなってから閉じる)。 */
function setRootShown(/** @type {boolean} */ shown) {
  const root = /** @type {HTMLElement|null} */ (document.getElementById('nlsb-venue-root'));
  if (!root) return;
  const now = Date.now();
  if (shown) watchKeyMissingSince = 0;
  else if (!watchKeyMissingSince) watchKeyMissingSince = now;
  const missingMs = shown ? 0 : now - watchKeyMissingSince;
  const act = venueRootVisibilityAction({
    shown,
    venueOpen: document.documentElement.classList.contains('nlsb-venue-open'),
    missingMs,
  });
  if (act.closeVenue) {
    root.querySelector('.nlsb-close-btn')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
  root.style.display = act.hideRoot ? 'none' : '';
}
/** 0.1.1948: このページが「最後に見た配信」を記録する(ニコ生版 rememberWatchPageUrl と同じ決まり・pfLastStreamUrl.js) */
const lastStreamRemember =
  window.top === window ? installLastStreamUrlRemember({ getKey: (url) => streamKeyForWatchUrl(url), isAlive: () => isExtensionContextAlive() }) : null;
const VIDEO_WATCH_CARD_ID = 'nlsb-video-watch-card';
const BEHAVIOR_BOARD_ID = 'nlsb-viewer-behavior-board';

function paintViewerBehaviorBoard() {
  // ページのコメント欄や映像の上には浮かせない。横の欄と会場の自分の欄だけに出す。
  try { document.getElementById(BEHAVIOR_BOARD_ID)?.remove(); } catch { /* 会場の数字は出す */ }
}


function paintVideoWatchCard() {
  // ページのコメント欄や映像の上には浮かせない。横の欄にだけ出す。
  try { document.getElementById(VIDEO_WATCH_CARD_ID)?.remove(); } catch { /* 会場は出す */ }
}



/**
 * v0.1.2263: 0.1.2245〜2262 は通常動画で会場モードを隠していた(隠す印 data-nl-video-hidden)。
 *   いまは動画でも会場を出す(りんく 11-27「会場モードでもコメント確認できるようにしたい」)。
 *   会場は記録の読み口(ytNicoShim の fetchStreamRows → background の YT_GET_STREAM_COMMENTS)で、
 *   記録の無い動画は動画のカードの行(横の欄のサムネイルと同じページのコメント)を読む。ライブの会場は変えない。
 *   前の版が付けた隠す印が残っていたら外す。
 */
function unhideVenueModeFromOldVideoRule() {
  const root = document.getElementById('nlsb-venue-root');
  if (!root || root.getAttribute('data-nl-video-hidden') !== '1') return;
  root.hidden = false;
  root.removeAttribute('data-nl-video-hidden');
}

/** いま配信中の視聴ページか(公式の印。古い動画の印は使わない)。動画・アーカイブでは false */
function isCurrentWatchLiveNow() {
  const root = document.documentElement;
  const vid = currentVideoId();
  const kindVid = String(root?.getAttribute('data-nl-yt-kind-video-id') || '');
  if (kindVid && vid && kindVid !== vid) return false;
  if (root?.getAttribute('data-nl-yt-is-live') === '1') return true;
  if (root?.getAttribute('data-nl-yt-content-kind') === 'live' && (!kindVid || kindVid === vid)) return true;
  return false;
}
/**
 * 2026-12-19: 動画・録画のページなら、送り先はチャット欄でなくその動画のコメント欄(videoCommentPost.js)。
 *   YouTube は /watch?v= がライブと動画で同じ形なので、ライブ中ならチャット欄(従来どおり)。
 * @returns {import('../../src/lib/videoWatch/videoIdentity.js').VideoIdentity | null}
 */
function videoCommentTarget() {
  const id = videoIdentityFromUrl(watchPageUrl());
  if (!id) return null;
  if (id.service === 'youtube' && isCurrentWatchLiveNow()) return null;
  return id;
}
/** 会場に入力欄を出すか(公式にコメント欄が無い録画では出さない) */
function venueCanPostHere() {
  const id = videoCommentTarget();
  return !id || canPostVideoComment(id.service);
}
/** @param {string} text */
function postFromVenue(text) {
  const id = videoCommentTarget();
  if (id) return postVideoComment(document, id.service, text);
  // Instagram の一覧など投稿の番号が無い住所では、前に開いていた投稿へ送らず断る
  if (PAGE_PLATFORM?.id === 'instagram') return postVideoComment(document, 'instagram', text);
  return chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: mountedVid, text });
}
// 横の欄の「コメント送信」も、動画を開いているタブではこのページの動画のコメント欄へ書く(background の relayToChatFrame が先に聞く)
try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'NL_POST_VIDEO_COMMENT') return undefined;
    const id = videoCommentTarget();
    if (!id || id.key !== String(msg.videoKey || '')) {
      sendResponse({ ok: false, reason: 'not-video' });
      return false;
    }
    postVideoComment(document, id.service, String(msg.text || ''))
      .then((r) => sendResponse(r))
      .catch((err) => sendResponse({ ok: false, reason: String(err).slice(0, 80) }));
    return true;
  });
} catch {
  /* 拡張が切れていれば会場の欄だけ使う */
}
/** スーパーチャットボタンはライブ中だけ出す。動画・リプレイでは公式の Super Thanks を開く口が無いので出さない(venueBar は触らない) */
function syncVenueGiftButton() {
  const btn = document.querySelector('#nlsb-venue-root .nlsb-gift-open');
  if (!(btn instanceof HTMLElement)) return;
  const hide = !isCurrentWatchLiveNow();
  if (btn.hidden !== hide) btn.hidden = hide; // v0.1.2308: 同じなら書かない
}

/**
 * 横の欄の設定「視聴ページに『会場モード』ボタンを出す」(既定 ON)。ニコ生版(content-entry.js の readVenueButtonVisible)と同じく
 *   ページを開いたときに1回読み、OFF なら会場のボタンを出さない(反映は視聴ページの再読み込みのあと)。
 *   キーは仕切り(ytMergedIsolation)を通るので、横の欄(yt-sidepanel.html)が書いた値をそのまま読む。
 *   ニコニコ動画のページの横の欄はニコ生版の画面(仕切りの外)なので、ここでは読まない(従来どおり出す)。
 *   待つ上限と、読めなかったときの決まりは venueButtonSetting.js。遅れて OFF と分かったら次の見回りで隠す。
 */
let venueButtonAllowed = true;
async function readVenueButtonAllowed() {
  if (IS_NICO_VIDEO_PAGE) return;
  venueButtonAllowed = await readVenueButtonSetting(
    async () => (await chrome.storage.local.get(KEY_VENUE_BUTTON_VISIBLE))?.[KEY_VENUE_BUTTON_VISIBLE],
    () => { venueButtonAllowed = false; },
  );
}

function sync() {
  // Twitch/Kick: 既存の見回りで入力欄の位置を取り直し、スタンプ案内が出ていても被らない高さにする（新しい Observer は足さない）
  applyVenueToggleClearance(document, PAGE_PLATFORM?.id);
  const vid = currentVideoId();
  if (vid) lastStreamRemember?.remember(false); // URL が変わったときだけ書く(同じ URL は書き直さない)
  if (!vid) {
    setRootShown(false);
    paintVideoWatchCard('');
    paintViewerBehaviorBoard('');
    return;
  }
  // 会場のボタンを出さない設定でも、横の欄の材料(動画のカード)は今の動画に合わせる
  if (vid !== shownVid) {
    shownVid = vid;
    document.dispatchEvent(new CustomEvent(WATCH_VIDEO_CHANGED_EVENT));
  }
  setRootShown(venueButtonAllowed);
  paintVideoWatchCard(vid);
  paintViewerBehaviorBoard(vid);
  // 設定で会場のボタンを出さないときは、カード・行動ボード(横の欄の材料)だけ描いて会場は作らない
  if (!venueButtonAllowed) return;
  unhideVenueModeFromOldVideoRule();
  if (vid !== mountedVid) {
  __ytSetVenueLiveId(pseudoLvForVideoId(vid));
  mountedVid = vid;
  ensureBaseFontSize();
  }
  // 会場から発言(ニコ生版 v0.1.1867 と同じ入力欄)。送り方はサイドパネルの「コメント送信」と同じ YT_SEND_COMMENT。
  // 根が SPA で消えても、同じ配信なら載せ直す（vid 変更の中だけだと戻らない）。
  if (!document.getElementById('nlsb-venue-root') && IS_TWITCH_PAGE)
    // Twitch/Kick: 公式のギフト(Bits/Kicks)の窓を開く口はまだ無いので、ギフトのボタンは出さない(押しても何も起きないボタンを置かない)
    mountVenueBarButton({
      getStatCardsSource: statCardsSource,
      getVideoBoard: videoBoardSource,
      readEventBoards: readPlatformEventBoards,
      ...(twVodFeed ? { videoCommentFeed: twVodFeed } : {}),
      statPlatform: STAT_PLATFORM,
      isLivePage: isCurrentWatchLiveNow,
      // 動画・録画は動画のコメント欄へ書く。公式にコメント欄が無い録画(Twitch・Kick・ツイキャス等)は入力欄を出さない(押しても送れない欄を置かない)
      //   同じタブで録画とライブを行き来しても会場は作り直さないので、会場の見回りがそのたびに聞き直す
      postComment: postFromVenue,
      canPostComment: venueCanPostHere,
      postReasonText: (reason) => ytCommentSendReasonText(reason, '', STAT_PLATFORM),
    });
  if (!document.getElementById('nlsb-venue-root'))
    mountVenueBarButton({
      getStatCardsSource: statCardsSource,
      getVideoBoard: videoBoardSource,
      readEventBoards: readPlatformEventBoards,
      ...(ytCommentFeed ? { videoCommentFeed: ytCommentFeed } : {}),
      statPlatform: STAT_PLATFORM,
      isLivePage: isCurrentWatchLiveNow,
      postComment: postFromVenue,
      postReasonText: ytCommentSendReasonText,
      // 0.1.113: 💲 スーパーチャットの窓を開く(ニコ生版 v0.1.1870 のギフトと同じ。支払いは YouTube 本体で利用者がする)。
      openGift: () => chrome.runtime.sendMessage({ type: 'YT_OPEN_SUPERCHAT', videoId: mountedVid }),
      giftLabel: '💲 スーパーチャット',
      // 0.1.114: ボタンに出す短い理由(未ログインはボタンが無いので「見つかりません」でなくログインの案内)。
      // 0.1.115: 押したのに画面が開かなかったら会場を戻し、押したボタンの名前を出す(りんく実機「会場がとじるだけ」)。
      giftReasonText: (reason) => {
        const r = String(reason || '');
        if (r.startsWith('no-superchat-panel')) return '開けませんでした'; // 0.1.116 押したボタン名は記録(yt_diag_superchat)にだけ残す(帯の幅が伸びるので)
        return (
          {
            'not-signed-in': 'ログインすると使えます',
            'no-tab': 'チャット欄が見つかりません',
            'no-chat-frame': 'チャット欄が見つかりません',
            'no-superchat-button': 'この配信ではボタンがありません',
          }[r] || ''
        );
      },
    });
  // 映像列などへ移っていたら html 直下へ戻す（既存の見回りから。新しい監視は足さない）。
  reattachVenueOverlayHost(document.getElementById('nlsb-venue-root'), document);
  syncVenueGiftButton();
}

// 会場の画像はネットワークを通さず blob: で読む(ytLocalAssetUrls.js・YouTube のページの見張りがエラー一覧に積もるため)。
//   キャラの絵と案内の顔は先に読んでから会場を出す(最長2.5秒・読めた分から効く)。
ytInstallLocalAssetUrls();
const PREFETCH = [
  ...listCharaLiveImagePaths(),
  // 会場の数字の帯の3キャラの顔(会場を作った瞬間に読む・2026-11-12 実配信で chrome-extension:// のまま読まれ Unsafe で弾かれていた)
  ...Object.values(VENUE_STAT_STRIP_FACE_PATHS),
  'images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.png',
  'images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.png',
  'images/yukkuri-charactore-english/tanunee/tanuki-yukkuri-half-eyes-mouth-closed.png',
  'images/toumeilink.png',
];

// YouTube はページを読み直さずに動画を移る。共通スケジューラで監視し、裏タブでは 10 秒に間引く。
void Promise.all([ytPrefetchLocalAssets(PREFETCH), readVenueButtonAllowed()]).then(() => {
  const venueSyncSched = createPageWatchScheduler({
    baseTickMs: 1000,
    getUrl: watchPageUrl,
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => isExtensionContextAlive(),
  });
  venueSyncSched.register({
    id: 'venue-inline-sync',
    intervalMs: 1000,
    hiddenMode: 'throttle',
    hiddenIntervalMs: 10_000,
    runOnUrlChange: true,
    run: () => sync(),
  });
  venueSyncSched.start({ runImmediately: true });
  try {
    document.addEventListener('visibilitychange', () => {
      if (!isVenuePageHidden(document)) venueSyncSched.kick();
    });
    window.addEventListener('pagehide', () => venueSyncSched.stop());
    window.addEventListener('pageshow', (ev) => {
      if (ev?.persisted) {
        venueSyncSched.start();
        venueSyncSched.kick();
      }
    });
  } catch { /* 古い DOM でも継続 */ }
  // 仮キーで開いた会場を、同じ部屋の本物の配信キーが来た瞬間に切り替える
  //   (1秒待ちだと、その間の新着が会場の liveId と合わず読み上げに入らない)。
  try {
    document.addEventListener('nlsb-watch-key-ready', () => {
      try { sync(); } catch { /* 次の定期確認で切り替える */ }
    });
  } catch { /* 古い DOM でも会場は出す */ }
  // ギフト・広告・順位の効果音も blob: にしておく(会場を出した後に裏で1本ずつ)。
  //   chrome-extension:// の mp3 をページの中で直接読むと YouTube の見張りに弾かれ、最初の1回が鳴らなかった。
  void ytPrefetchLocalAssetsInOrder(listBundledEffectSoundPaths());
});

if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const vid = currentVideoId();
    if (VIDEO_WATCH_CARD_KEYS.some((k) => changes?.[k])) {
      paintVideoWatchCard(vid);
      // 再生チャットが増えたら、5秒待ちせず会場の席を取り直す
      try { document.dispatchEvent(new CustomEvent('nlsb-video-board-changed')); } catch { /* 古い DOM でも継続 */ }
    }
    if (changes?.[KEY_VIEWER_BEHAVIOR_BOARD]) paintViewerBehaviorBoard(vid);
  });
} catch {
  /* 監視できなくても sync で塗る */
}

// 計器(2026-11-04): 会場の画像の読み込み失敗を記録する。りんくの拡張のエラー一覧に「Unsafe attempt to load URL … from frame」が
//   YouTube 版だけ出る(ニコ生版には出ない)。画面の画像は出ているので、どの画像が・いつ・どんな状態で失敗しているかを数える。
//   保存先 yt_diag_img_errors(最新40件)。見た目は変えない。
(() => {
  /** @type {any[]} */
  let buf = [];
  let total = 0;
  let timer = 0;
  const flush = () => {
    timer = 0;
    try {
      if (!isExtensionContextAlive()) return;
      void chrome.storage.local.set({ yt_diag_img_errors: { at: Date.now(), total, items: buf.slice(-40) } }).catch(() => {});
    } catch {
      /* 計器は本体を止めない */
    }
  };
  document.addEventListener(
    'error',
    (ev) => {
      const el = /** @type {any} */ (ev.target);
      if (!(el instanceof HTMLImageElement)) return;
      const root = document.getElementById('nlsb-venue-root');
      if (!root || !root.contains(el)) return;
      total += 1;
      let dom = '';
      try {
        dom = String(document.domain);
      } catch {
        dom = '?';
      }
      buf.push({
        at: Date.now(),
        src: String(el.getAttribute('src') || '').slice(0, 160),
        cur: String(el.currentSrc || '').slice(0, 160),
        cls: String(el.className || '').slice(0, 60),
        parentCls: String(el.parentElement?.className || '').slice(0, 60),
        connected: el.isConnected,
        ownerIsDoc: el.ownerDocument === document,
        ready: document.readyState,
        vis: document.visibilityState,
        dom,
        href: String(location.href).slice(0, 80),
        open: document.documentElement.classList.contains('nlsb-venue-open'),
      });
      if (buf.length > 80) buf = buf.slice(-40);
      if (!timer) timer = window.setTimeout(flush, 2000);
    },
    true,
  );
})();

// 混んだら大事なものだけ読む(2026-11-04 りんく決定)。ニコ生版の会場の読み上げ(VoicePlayer)はそのままで、
//   YouTube 版の中だけ、列に入れる手前で選ぶ: 読み上げの待ちが2件以上なら、スパチャ・メンバー・ギフト・配信者/モデレーター・
//   その配信で初めてのコメント以外は読まない(吹き出しは出る)。大事なものは古くなっても飛ばさない(ニコ生のギフトと同じ扱い)。
//   計器: diag.ytCrowdSkipTotal(読まずに吹き出しだけにした数)・diag.ytImportantTotal(大事なものとして列に入れた数)。
(() => {
  const proto = /** @type {any} */ (VoicePlayer.prototype);
  if (proto.__ytCrowdWrapped) return;
  proto.__ytCrowdWrapped = true;
  const realEnqueue = proto.enqueue;
  let lastCrowdDiagAt = 0;
  // 2026-11-05 りんく選択「混んでいるとき少し早口にする」: 上の絞り込みで待ちが2件ほどに保たれるので、ニコ生版の
  //   「待ちが増えたら早口」(computeVoiceCongestion)が上の段まで届かない。直近の混み具合(読みに来たコメントのうち
  //   待ち2件以上だった割合)で早口を足す。早口に合わせて長い文の上限もニコ生版の仕組みで短くなる(capVoiceMaxCharsByBoost)。
  //   上げるだけ(ニコ生版の早口より遅くしない)・15秒混まなければ元に戻る。
  let crowdEma = 0;
  /** @type {any} */
  let ytLastPlayer = null;
  // 会議(2026-11-05): 読む前に押し出されて消えた吹き出しの声が、あとから鳴るとずれて聞こえる。消えた吹き出しの声は列から外す。
  //   会場(venueBar.js)の removeBubble からビルド時の書き換えで呼ぶ(scripts/build-youtube-ext.mjs)。いま鳴っている先頭は触らない。
  /** @type {any} */ (globalThis).__ytDropVoiceKey = (/** @type {string} */ key) => {
    const p = ytLastPlayer;
    if (!p || !key || !Array.isArray(p.queue)) return;
    const idx = p.queue.findIndex((q, i) => q && q.ytKey === String(key) && !(i === 0 && p.playing));
    if (idx < 0) return;
    const [item] = p.queue.splice(idx, 1);
    try {
      p.prefetches?.delete?.(item);
    } catch {
      /* no-op */
    }
    p.diag.ytBubbleGoneDrop = (Number(p.diag.ytBubbleGoneDrop) || 0) + 1;
    try {
      p._notifyDropped?.(item);
    } catch {
      /* no-op */
    }
  };
  let lastCrowdedAt = 0;
  const realResolveBoost = proto._resolveEffectiveSpeedBoost;
  if (typeof realResolveBoost === 'function') {
    proto._resolveEffectiveSpeedBoost = function (/** @type {number} */ congestionBoost) {
      const base = realResolveBoost.call(this, congestionBoost);
      const extra = ytCrowdSpeedBoost(crowdEma, Date.now() - lastCrowdedAt);
      const d = /** @type {any} */ (this.diag);
      d.ytCrowdBoost = extra;
      if (extra > base) d.ytCrowdBoostTotal = (Number(d.ytCrowdBoostTotal) || 0) + 1;
      return Math.max(base, extra);
    };
  }
  // 2026-11-12 りんく「最新を読まず過去の発言を何回も読む」: 一時プロファイルでは再現しないので、普段の状態で
  //   「同じコメントをもう一度読んだ」「古いコメントを読んだ」を残す(観測のみ・yt_diag_voice_reads・ytVoiceReadLog.js)。
  const readLog = createYtVoiceReadLog();
  let readLogTimer = 0;
  const saveReadLogSoon = () => {
    if (readLogTimer) return;
    readLogTimer = window.setTimeout(() => {
      readLogTimer = 0;
      try {
        if (isExtensionContextAlive()) void chrome.storage.local.set({ yt_diag_voice_reads: { ...readLog.snapshot(), videoId: mountedVid } }).catch(() => {});
      } catch {
        /* 計器は読み上げを止めない */
      }
    }, 3000);
  };
  proto.enqueue = function (/** @type {any[]} */ items) {
    if (!Array.isArray(items)) return realEnqueue.call(this, items);
    /** @type {any[]} */
    const keep = [];
    /** @type {any[]} */
    const importantItems = [];
    for (const it of items) {
      if (!it || it.kind !== 'comment') {
        keep.push(it);
        continue;
      }
      // 2026-12-05 聞き分け: 席のパネルで「先に読む」にした人も大事なもの(混んでいても読む・VoicePlayer.personModeOf)。
      const favorite = typeof this.personModeOf === 'function' && this.personModeOf(it) === 'first';
      const reason = ytImportantVoiceReasonOfKey(it.key) || (favorite ? 'favorite' : '');
      const important = reason !== '';
      const queueLength = (Array.isArray(this.queue) ? this.queue.length : 0) + keep.length;
      // 計器(0.1.90): 読み上げに来たコメントの数・混んでいた回数・大事な理由ごとの数(絞り込みが効いているかを見る)
      const d = /** @type {any} */ (this.diag);
      d.ytCommentTotal = (Number(d.ytCommentTotal) || 0) + 1;
      const crowdedNow = queueLength >= YT_VOICE_CROWD_QUEUE;
      if (crowdedNow) {
        d.ytCrowdedTotal = (Number(d.ytCrowdedTotal) || 0) + 1;
        lastCrowdedAt = Date.now();
      }
      crowdEma = crowdEma * 0.9 + (crowdedNow ? 0.1 : 0);
      if (important) {
        d.ytReason = d.ytReason || {};
        d.ytReason[reason] = (Number(d.ytReason[reason]) || 0) + 1;
      }
      const skip = !ytShouldVoiceWhenCrowded({ important, queueLength });
      try {
        readLog.noteQueued({ key: it.key, text: it.text, receivedAt: it.receivedAt, skipped: skip });
        if (!skip) {
          const realStart = it.onAudioStart;
          const player = this;
          it.onAudioStart = (/** @type {any[]} */ ...a) => {
            try {
              // どちらの声で鳴ったか(VOICEVOX が遅い PC では PC の声に切り替わる・voiceLightFallback.js)
              const light = !!(/** @type {any} */ (player).diag?.lightVoiceActive);
              readLog.notePlayed({ key: it.key, text: it.text, receivedAt: it.receivedAt, voice: light ? 'light' : 'voicevox' });
              saveReadLogSoon();
            } catch {
              /* 計器は読み上げを止めない */
            }
            return typeof realStart === 'function' ? realStart.apply(it, a) : undefined;
          };
        }
        saveReadLogSoon();
      } catch {
        /* 計器は読み上げを止めない */
      }
      if (skip) {
        this.diag.ytCrowdSkipTotal = (Number(this.diag.ytCrowdSkipTotal) || 0) + 1;
        try {
          it.onDropped?.();
        } catch {
          /* 吹き出しの後始末の失敗で読み上げを止めない */
        }
        continue;
      }
      if (important) {
        this.diag.ytImportantTotal = (Number(this.diag.ytImportantTotal) || 0) + 1;
        importantItems.push(it);
      }
      keep.push(it);
    }
    const r = realEnqueue.call(this, keep);
    // 吹き出しが消えたらその声も読まない(下の __ytDropVoiceKey)ために、列の項目にコメントのキーを付ける
    ytLastPlayer = this;
    for (const it of keep) {
      if (!it || !it.key || typeof it.onDropped !== 'function') continue;
      for (const q of Array.isArray(this.queue) ? this.queue : []) if (q && q.onDropped === it.onDropped) q.ytKey = String(it.key);
    }
    // 計器は別のキーに書く(ニコ生版の読み上げ計器の保存は決まった項目だけを写すので、ここで足した数は残らない)
    const now = Date.now();
    if (now - lastCrowdDiagAt > 3000) {
      lastCrowdDiagAt = now;
      try {
        if (isExtensionContextAlive()) {
          void chrome.storage.local.set({
            yt_diag_voice_crowd: { at: now, crowdSkipTotal: Number(this.diag.ytCrowdSkipTotal) || 0, importantTotal: Number(this.diag.ytImportantTotal) || 0, queueNow: Array.isArray(this.queue) ? this.queue.length : 0, commentTotal: Number(/** @type {any} */ (this.diag).ytCommentTotal) || 0, crowdedTotal: Number(/** @type {any} */ (this.diag).ytCrowdedTotal) || 0, crowdEma: Math.round(crowdEma * 100) / 100, crowdBoost: Number(/** @type {any} */ (this.diag).ytCrowdBoost) || 0, crowdBoostTotal: Number(/** @type {any} */ (this.diag).ytCrowdBoostTotal) || 0, bubbleGoneDrop: Number(/** @type {any} */ (this.diag).ytBubbleGoneDrop) || 0, reasons: { .../** @type {any} */ (this.diag).ytReason } },
          }).catch(() => {});
        }
      } catch {
        /* 計器は読み上げを止めない */
      }
    }
    // 大事なものは古くなっても飛ばさない(列の中の印をギフトと同じ high にする)
    if (importantItems.length && Array.isArray(this.queue)) {
      const drops = new Set(importantItems.map((x) => x.onDropped).filter(Boolean));
      for (const q of this.queue) if (q && drops.has(q.onDropped)) q.priority = 'high';
    }
    return r;
  };
})();
