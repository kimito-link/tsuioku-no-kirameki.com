/**
 * Twitch VOD・Kick VOD・ツイキャス録画・ABEMA エピソード・TikTok 通常動画向けの小さい入口。
 * ライブ配信の記録エンジンは載せない。新しい Observer・タイマーは使わない。
 * 会場モードは隠し、同時視聴は出さない。コメントはページに既にある DOM だけを読む。
 * v0.1.2331: ツイキャス録画は公式のコメント欄が数件しか描かないので、ページ自身の一覧(userajax c=list)を tcVodCommentWalk.js が最後まで読み足す。
 * v0.1.2366: ふわっちの配信履歴は開いた直後にコメントを 1 回だけ公開の API から読む(wwArchiveSeed.js)。
 * v0.1.2365: Twitch 録画は開いた直後にコメントの最初の 1 ページを 1 回だけ読む(twVodCommentSeed.js・再生チャットを待たない)。
 * v0.1.2375: 「下まで送ったら続きを読む」を Twitch だけでなく Kick 録画(kkVodCommentSeed.js)・ツイキャス録画(tcVodCommentWalk.js)にも。
 *   サービスごとの読み手(more / feedState)を vodFeedReaders 1 つで振り分ける。
 * v0.1.2302: Twitch 録画で未キャッシュの顔だけ、ライブと同じ公開の顔取得（twUsersIconLookup.js）を
 *   既存の走査に乗せる。入口自身に fetch / タイマー / Observer は書かない。
 */
import { isRecordingConsentPending } from './recordingConsentGate.js';
import { createEmoteSaver } from './pfEmoteStore.js';
import { KEY_VOD_VIDEO_WATCH_CARD } from '../lib/storageKeys.js';
import {
  rememberInfluenceCounts,
  scheduleWwArchiveCommenterFollowers,
  scheduleMxMovieCommenterFollowers,
  scheduleKkVodCommenterFollowers,
  scheduleTcCommenterSupporters,
  scheduleTtCommenterFollowers,
} from './influenceCacheClient.js';
import { isMixchMoviePageKey, isVodVideoWatchUrl, vodWatchPageFromUrl, venueVideoPageFromUrl } from '../lib/videoWatch/vodWatchUrl.js';
import { readVodWatchDom, countTwitchVodPageSignals } from '../lib/videoWatch/vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel, vodCommentsInPageOrder } from '../lib/videoWatch/videoWatchCard.js';
import { videoIdentityFromUrl } from '../lib/videoWatch/videoIdentity.js';
import { vodLiveIconsKeyForPlatform, fillVodAvatarsFromLiveIcons } from '../lib/videoWatch/twVodLiveIcons.js';
import { createTwVodIconLookup, TW_LIVE_ICONS_KEY, postTwGql } from '../lib/twitch/twUsersIconLookup.js';
import { createTwVodCommentSeed } from '../lib/twitch/twVodCommentSeed.js';
import { createWwArchiveCommentSeed } from '../lib/whowatch/wwArchiveSeed.js';
import { videoCommentRowsForStore } from '../lib/videoWatch/videoCommentRows.js';
import { videoRecordedCommentId } from '../lib/videoWatch/videoRecordedCard.js';
import { createTcVodCommentWalk, TC_VOD_INITIAL_PAGES } from '../lib/twitcasting/tcVodCommentWalk.js';
import { isTtFeedUrl } from '../lib/tiktok/ttFeedVideo.js';
import { igMediaIdFromShortcode, igShortcodeFromUrl } from '../lib/instagram/igParse.js';
import { createIgPostFeed } from './igPostFeed.js';
import { createMxMovieCommentFeed } from '../lib/mixch/mxMovieCommentFeed.js';
import { createTtVodCommentFeed } from '../lib/tiktok/ttVodCommentFeed.js';
import { followerSampleFromKickChannel } from '../lib/platform/followerCountSample.js';
import { createKkVodCommentSeed, parseKickChannelVideo, kickChannelVideosUrl, kickVodFetchJson, kickPageJson } from '../lib/kick/kkVodCommentSeed.js';
import { kickChannelApiUrl, parseKickChannel } from '../lib/kick/kickApi.js';
import { publishVodFeedState, onVodFeedRequest } from '../lib/videoWatch/vodVenueCommentFeed.js';
import { createVodAutoFeedGuard } from '../lib/videoWatch/vodAutoFeed.js';
import { watchPageUrl, WATCH_VIDEO_CHANGED_EVENT } from './watchPageUrl.js';

/** 横の欄(viewerBehaviorBoardPaint.js)が既存の見回りで送る「読み直して」の合図 */
const VIDEO_WATCH_REREAD_MESSAGE = 'NLS_VIDEO_WATCH_REREAD';

/** @param {boolean} hide */
function hideVenueModeForVideoPage(hide) {
  try {
    const root = document.getElementById('nlsb-venue-root');
    if (!root) return;
    if (hide) {
      root.hidden = true;
      root.setAttribute('data-nl-video-hidden', '1');
      try { document.documentElement.classList.remove('nlsb-venue-open'); } catch { /* 会場を閉じるだけ */ }
    } else if (root.getAttribute('data-nl-video-hidden') === '1') {
      root.hidden = false;
      root.removeAttribute('data-nl-video-hidden');
    }
  } catch {
    /* 会場が無くても視聴は続く */
  }
}

let lastSig = '';
/** v0.1.2253: ライブの Twitch で覚えた顔(login → URL)。Twitch のページでだけ1回読み、変わったら差し替える
 *  v0.1.2260: Kick も同じ形(slug → URL・yt_kk_icons)。このページのサービスの分だけ読む */
/** @type {Record<string, unknown> | null} */
let liveIcons = null;
/** このページのサービスの「ライブで覚えた顔」の鍵(Twitch・Kick のページだけ。ほかは '') */
const LIVE_ICONS_KEY = (() => {
  const host = String(location.hostname || '');
  if (/(^|\.)twitch\.tv$/.test(host)) return vodLiveIconsKeyForPlatform('twitch');
  if (/(^|\.)kick\.com$/.test(host)) return vodLiveIconsKeyForPlatform('kick');
  return '';
})();

const twVodIconLookup = createTwVodIconLookup({
  onFollowers: (followers) => {
    const pairs = [];
    for (const row of followers.values()) {
      if (row.id) pairs.push({ key: `tw:${row.id}`, count: row.count });
      if (row.login) pairs.push({ key: `tw:@${row.login}`, count: row.count });
    }
    if (pairs.length) void rememberInfluenceCounts(pairs);
  },
  getStore: async () => {
    try {
      const bag = await chrome.storage.local.get(TW_LIVE_ICONS_KEY);
      const v = bag?.[TW_LIVE_ICONS_KEY];
      return v && typeof v === 'object' ? v : liveIcons;
    } catch {
      return liveIcons;
    }
  },
  setStore: async (merged) => {
    try { if (!(await isRecordingConsentPending())) await chrome.storage.local.set({ [TW_LIVE_ICONS_KEY]: merged }); } catch { /* 次の走査で再挑戦 */ }
  },
  onApplied: (merged) => {
    liveIcons = merged;
    if (isVodVideoWatchUrl(watchPageUrl())) refresh();
  },
});

/**
 * v0.1.2365: Twitch 録画は、開いた直後にコメントの最初の 1 ページを 1 回だけ読む(再生チャットが描かれるのを待たない)。
 *   読めたら refresh で会場・横の欄の記録を書き直す。タイマー・Observer は使わない(twVodCommentSeed.js)。
 */
const twVodSeed = createTwVodCommentSeed({
  gql: (body) => postTwGql(body),
  onLoaded: () => { if (isVodVideoWatchUrl(watchPageUrl())) refresh(); },
  onState: () => publishTwFeedState(),
});

/** v0.1.2369: いまの録画の「続きを読む」状態を会場へ知らせる(属性とイベントだけ)。v0.1.2375: Kick・ツイキャスも */
function publishTwFeedState() {
  // 2026-12-05: 読み込み(ensure)が終わる前にページ(試験の環境)が片づくと location が無い=何もしない(未処理の失敗を出さない)。
  if (typeof location === 'undefined' || typeof document === 'undefined') return;
  const page = vodWatchPageFromUrl(watchPageUrl());
  const reader = feedReaderOf(page);
  if (!page || !reader) return;
  publishVodFeedState(document, page.videoId, feedStateOf(page, reader));
}

/**
 * 会場と横の欄が、人が押さなくても続きを頼んでよいか(auto)まで入れた状態。
 * 人が「止める」を押した動画と、次々に送る画面(TikTok のおすすめ)では頼まない。
 * @param {any} page @param {any} reader
 */
function feedStateOf(page, reader) {
  const st = reader.feedState(page);
  return vodAutoFeed.isStopped(page.videoId) || isTtFeedUrl(location.href) ? { ...st, auto: false } : st;
}

/** v0.1.2369: 会場・横の欄を下まで送ったときの続きの読み込み。'all' は終わり・止めるまで 1 回分ずつ(1 本につき 1 走) */
const vodAutoFeed = createVodAutoFeedGuard();
let twMoreAll = false;
async function twVodReadMore(/** @type {'more' | 'all' | 'stop' | 'auto'} */ mode) {
  const page = vodWatchPageFromUrl(watchPageUrl());
  const reader = feedReaderOf(page);
  if (!page || !reader) return;
  if (mode === 'stop') { twMoreAll = false; vodAutoFeed.onUserStop(page.videoId); publishTwFeedState(); return; }
  if (mode === 'auto') {
    if (!vodAutoFeed.shouldAutoStep({ videoId: page.videoId, readerState: feedStateOf(page, reader) })) return;
    mode = 'more';
  }
  vodAutoFeed.onUserResume(page.videoId);
  if (mode === 'more') { await reader.more(page); publishTwFeedState(); refresh(); return; }
  if (twMoreAll) return;
  twMoreAll = true;
  for (let i = 0; i < 80 && twMoreAll; i += 1) {
    if (!(await reader.more(page))) break;
  }
  twMoreAll = false;
  publishTwFeedState();
  refresh();
}
onVodFeedRequest(document, (mode) => {
  if (mode !== 'influence') void twVodReadMore(mode);
  else igFeed?.readInfluence(igMediaIdFromShortcode(igShortcodeFromUrl(location.href)));
});

/**
 * v0.1.2366: ふわっちの配信履歴(/archives/<番号>)のコメント。ライブと同じ公開の API から読む。
 *   ページから直接読む(ライブの入口と同じ・資格情報なし)。タイマー・Observer は使わない。
 */
const wwArchiveSeed = createWwArchiveCommentSeed({ onProgress: () => refresh(), onState: () => publishTwFeedState() });

/** URL の ?t=1h2m3s(再生位置) を秒に。無ければ 0 @param {string} href */
function twitchVodStartSec(href) {
  try {
    const t = String(new URL(href).searchParams.get('t') || '').trim();
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m || !t) return 0;
    return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
  } catch {
    return 0;
  }
}

/** v0.1.2331: ツイキャス録画は、ページ自身のコメント一覧を読み足す(読めるたびに refresh で記録を書き直す)
 *  v0.1.2375: 開いたときは最初の 2 ページだけ。続きは下まで送ったとき(Twitch 録画と同じ) */
const tcVodWalk = createTcVodCommentWalk({ onProgress: () => refresh(), onState: () => publishTwFeedState(), initialPages: TC_VOD_INITIAL_PAGES });

/**
 * v0.1.2375: Kick 録画のコメント(5 秒の窓ずつ・kkVodCommentSeed.js)。チャンネルの id は api/v2/channels(ライブの入口と同じ)、
 *   録画の開始時刻・長さはチャンネルの録画一覧(web.kick.com/api/v1/channels/<id>/videos)の同じ id の 1 件から。
 *   (kick.com/api/v1/video/<uuid> は GET が 405・2026-12-04 実測)。コメントの口の候補はチャンネルの id → chatroom の id の順。
 */
/** v0.1.2375: TikTok の動画のコメント(一覧の口・最初の 1 ページ+続きを読むとき) */
const ttVodFeed = createTtVodCommentFeed({ onProgress: () => refresh(), onState: () => publishTwFeedState() });
/** ミクチャの動画(/m/<番号>)のコメント。配信アーカイブのページにはコメント欄が無い */
const mxMovieFeed = createMxMovieCommentFeed({ onProgress: () => refresh(), onState: () => publishTwFeedState() });
const kkEmoteSaver = createEmoteSaver('yt_kk_emotes');
const kkVodSeed = createKkVodCommentSeed({
  resolve: async (videoId, channelSlug) => {
    const url = kickChannelApiUrl(channelSlug);
    const chJson = url ? await kickPageJson(url).catch(/** @returns {null} */ () => null) : null;
    const ch = parseKickChannel(chJson);
    if (!ch || !/^\d{1,20}$/.test(ch.channelId)) return null;
    const v = parseKickChannelVideo(await kickVodFetchJson(kickChannelVideosUrl(ch.channelId), { 'x-app-platform': 'web' }), videoId);
    if (!v) return null;
    return { startMs: v.startMs, durationSec: v.durationSec, chatIds: [ch.channelId, ch.chatroomId].filter(Boolean), counts: { views: v.views ?? null, followers: followerSampleFromKickChannel(chJson)?.count ?? null } };
  },
  onLoaded: () => { if (isVodVideoWatchUrl(watchPageUrl())) refresh(); },
  onState: () => publishTwFeedState(),
  // ライブと同じ置き場に絵文字の画像を覚える(会場・横の欄が本文の名前を画像にする)
  onEmotes: (emotes) => { void isRecordingConsentPending().then((pending) => { if (!pending) kkEmoteSaver.takeFrom([{ emotes }]); }, () => {}); },
});

/** Instagram の投稿・リール。ページが受け取ったコメントをためる(igPostFeed.js・Instagram のページでだけ聞く) */
const igFeed = /(^|\.)instagram\.com$/.test(location.hostname) ? createIgPostFeed({ onChange: () => { publishTwFeedState(); refresh(); } }) : null;

/**
 * v0.1.2375: 「続きを読む」の読み手をサービスごとに 1 つ(more は新しい行が足されたら true)。ここに無いサービスは続きを読まない。
 * @type {Record<string, { more: (page: { videoId: string, ownerId: string }) => Promise<boolean>, feedState: (page: { videoId: string, ownerId: string }) => { loaded?: number, loading?: boolean, hasMore?: boolean, done?: boolean, full?: boolean, error?: string, auto?: boolean, unreadReplies?: number } }>}
 */
const vodFeedReaders = {
  twitch: { more: (p) => twVodSeed.more(p.videoId), feedState: (p) => twVodSeed.feedState(p.videoId) },
  kick: { more: (p) => kkVodSeed.more(p.videoId), feedState: (p) => kkVodSeed.feedState(p.videoId) },
  twitcasting: { more: (p) => tcVodWalk.more(p.ownerId, p.videoId), feedState: (p) => tcVodWalk.feedState(p.ownerId, p.videoId) },
  tiktok: { more: (p) => ttVodFeed.more(p.videoId), feedState: (p) => ttVodFeed.feedState(p.videoId) },
  whowatch: { more: (p) => wwArchiveSeed.more(p.videoId), feedState: (p) => wwArchiveSeed.feedState(p.videoId) },
  mixch: { more: (p) => mxMovieFeed.more(p.videoId), feedState: (p) => mxMovieFeed.feedState(p.videoId) },
  ...(igFeed ? { instagram: { more: (p) => igFeed.more(igMediaIdFromShortcode(p.videoId)), feedState: (p) => igFeed.feedState(igMediaIdFromShortcode(p.videoId)) } } : {}),
};

/** このページのコメントの読み手(無いページは null) @param {ReturnType<typeof vodWatchPageFromUrl>} page */
function feedReaderOf(page) {
  if (!page || (page.platform === 'mixch' && !isMixchMoviePageKey(page.pageKey))) return null;
  return vodFeedReaders[page.platform] || null;
}

/** この文書を読み込んだときの URL。ページの中で録画へ移ると、ページの頭の題や説明は前のページのまま残ることがある */
const LOADED_HREF = location.href;

function refresh() {
  const href = watchPageUrl();
  const page = vodWatchPageFromUrl(href);
  if (!page) {
    hideVenueModeForVideoPage(false);
    lastSig = '';
    return;
  }
  // v0.1.2263(りんく 11-28「会場モードは全部のサービスで」): Twitch・Kick・ツイキャス・TikTok の録画・動画は会場を出す
  //   (YouTube の動画と同じ会場・コメントはこのカードの行)。ABEMA の見逃しは今まで通り隠す
  hideVenueModeForVideoPage(!venueVideoPageFromUrl(href));
  // 横の欄と同じ関数で作った身元の鍵で書く(書く鍵と探す鍵を 1 つにする・v0.1.2241)
  const identity = videoIdentityFromUrl(href);
  const key = identity ? identity.key : page.pageKey;
  const isTcMovie = page.platform === 'twitcasting' && !!page.ownerId;
  if (isTcMovie) void tcVodWalk.ensure(page.ownerId, page.videoId)?.then(publishTwFeedState); // 1録画につき1回だけ(最初の 2 ページ)・続きは下まで送ったとき
  const isTwVod = page.platform === 'twitch';
  if (isTwVod) void twVodSeed.ensure(page.videoId, twitchVodStartSec(href)).then(publishTwFeedState); // 1録画につき1回(失敗のあと1回だけ読み直す)
  const isKkVod = page.platform === 'kick';
  if (isKkVod) void kkVodSeed.ensure(page.videoId, page.ownerId).then(publishTwFeedState); // 1録画につき1回(最初の 2 分ぶん)・続きは下まで送ったとき
  const isTtVideo = page.platform === 'tiktok';
  if (isTtVideo) void ttVodFeed.ensure(page.videoId).then(publishTwFeedState); // 1動画につき1回(最初の 1 ページ)・続きは下まで送ったとき
  const isWwArchive = page.platform === 'whowatch';
  if (isWwArchive) void wwArchiveSeed.ensure(page.videoId).then(publishTwFeedState); // 1録画につき1回(最初の 1 ページ)・続きは下まで送ったとき
  const isMxMovie = isMixchMoviePageKey(page.pageKey);
  if (isMxMovie) void mxMovieFeed.ensure(page.videoId).then(publishTwFeedState); // 1動画につき1回(最初の 1 ページ)・続きは下まで送ったとき
  const read = readVodWatchDom(document, { ...page, loadedHref: LOADED_HREF }, isTcMovie ? { tcRows: tcVodWalk.rows(page.ownerId, page.videoId) } : isTwVod ? { twSeedRows: twVodSeed.rows(page.videoId), counts: twVodSeed.counts(page.videoId) } : isWwArchive ? { wwSeedRows: wwArchiveSeed.rows(page.videoId), pageInfo: wwArchiveSeed.info(page.videoId), commentTotal: wwArchiveSeed.total(page.videoId) } : isKkVod ? { kkSeedRows: kkVodSeed.rows(page.videoId), counts: kkVodSeed.counts(page.videoId) } : isTtVideo ? { ttSeedRows: ttVodFeed.rows(page.videoId) } : isMxMovie ? { mxRows: mxMovieFeed.rows(page.videoId), pageInfo: mxMovieFeed.info(page.videoId), commentTotal: mxMovieFeed.total(page.videoId) } : igFeed ? { igRows: igFeed.rows(igMediaIdFromShortcode(page.videoId)), igPost: igFeed.post(page.videoId) } : undefined);
  // 2026-12-17/18: 録画・動画ページでも、コメントした人のフォロワー数・サポーター数を公開情報から控える
  if (isWwArchive) scheduleWwArchiveCommenterFollowers(read.authors);
  if (isMxMovie) scheduleMxMovieCommenterFollowers(read.authors);
  if (isKkVod) scheduleKkVodCommenterFollowers(read.authors);
  if (isTcMovie) scheduleTcCommenterSupporters(read.authors);
  if (isTtVideo) scheduleTtCommenterFollowers(read.authors);
  const tw = fillVodAvatarsFromLiveIcons(page.platform, read.authors, liveIcons);
  if (tw) read.authors = tw.authors;
  // キャッシュを読んだあと、未取得の login だけを既存の走査に乗せて一度まとめて取る（新しいタイマーは無い）
  if (page.platform === 'twitch' && liveIcons) {
    twVodIconLookup.setIcons(liveIcons);
    void twVodIconLookup.request(read.authors);
  }
  const ownerIconFromLive = liveIcons && page.ownerId && typeof liveIcons[String(page.ownerId).toLowerCase()] === 'string'
    ? String(liveIcons[String(page.ownerId).toLowerCase()])
    : '';
  const card = buildVodVideoWatchCardModel({
    platform: page.platform,
    videoId: page.videoId,
    pageKey: key,
    title: read.title,
    viewCount: read.viewCount,
    ownerId: page.ownerId || read.ownerId || '',
    ownerName: read.ownerName,
    ownerIconUrl: /** @type {any} */ (read).ownerIconUrl || ownerIconFromLive,
    broadcasterCount: /** @type {any} */ (read).broadcasterCount,
    description: /** @type {any} */ (read).description || '',
    videoAuthors: read.authors,
    facts: read.facts,
    pageSignals: read.pageSignals,
    ...(read.access ? { access: read.access } : {}),
    ...(read.emptyHint ? { emptyHint: read.emptyHint } : {}),
    nowMs: Date.now(),
  });
  // 2026-12-07(りんく「全部プラットフォームがいいです」): 続きを読む読み手があるサービスは、読み込みの状態をカードに載せる
  //   (横の欄の「読み込み中 / 最後まで読み込み済み」・ニコ動・YouTube と同じ commentFeed の形)
  const feedReader = feedReaderOf(page);
  const feedNow = feedReader ? feedStateOf(page, feedReader) : null;
  if (card && feedNow) Object.assign(card, { commentFeed: feedNow }, feedNow.unreadReplies ? { unreadReplies: feedNow.unreadReplies } : {});
  // v0.1.2263: 読めた本文の数と先頭の人も見る(本文が後から描かれたときにカードを書き直す)
  const textN = read.authors.reduce((n, a) => n + (Array.isArray(/** @type {any} */ (a).comments) ? /** @type {any} */ (a).comments.length : 0), 0);
  const ps = read.pageSignals;
  const observed = videoCommentRowsForStore(vodCommentsInPageOrder(read.authors), { videoId: key, platform: page.platform, cap: Number.MAX_SAFE_INTEGER }).map(r => ({ ...r, id: videoRecordedCommentId({ author: r.channelId, time: r.replayTimeText, text: r.text, officialId: r.id }), ...(r.parentId ? { parentId: videoRecordedCommentId({ officialId: r.parentId }) } : {}) }));
  const sig = `${feedNow ? JSON.stringify(feedNow) : ''}:${observed.map(r => r.id).join(',')}:${ps ? `${ps.faces}/${ps.texts}/${ps.replies}:` : ''}${key}:${card ? (card.videoAuthorCount || 0) : 0}:${card?.title || ''}:${card?.viewCountText || ''}:${JSON.stringify(read.facts || '')}:${tw ? tw.filled : 0}:${textN}:${read.authors[0]?.id || ''}`;
  if (sig === lastSig) return;
  lastSig = sig;
  const pageSignals = page.platform === 'twitch' ? countTwitchVodPageSignals(document) : read.pageSignals;
  try {
    void chrome.runtime.sendMessage({ type: 'YT_STORE_VIDEO_WATCH_CARD', wrap: { videoId: key, at: Date.now(), card, ...(pageSignals ? { pageSignals } : {}) }, rows: observed }).then(res => { if (!res?.ok && lastSig === sig) lastSig = ''; }, () => { if (lastSig === sig) lastSig = ''; });
  } catch {
    if (lastSig === sig) lastSig = '';
    /* 保存失敗では既存カードを残し、次の走査で再試行する */
  }
}

/*
 * v0.1.2244: 入口はサービスのどのページにも載る(manifest の matches をサービス全体に広げた)。
 *   Twitch・Kick・TikTok などはサイトの中のリンクで録画へ移っても文書を読み直さない(SPA)ので、録画の URL のときだけ載せる形では
 *   入口がいないまま横の欄の「読み直して」が空振りしていた。ライブ・トップのページでは refresh() が URL を見て何もしない
 *   (会場を隠すのは録画の URL のときだけ・ライブへ戻れば自分が隠した会場だけ戻す)。
 */
{
  if (isVodVideoWatchUrl(watchPageUrl())) hideVenueModeForVideoPage(!venueVideoPageFromUrl(watchPageUrl()));
  refresh();
  if (LIVE_ICONS_KEY) {
    try {
      // v0.1.2253: ライブの Twitch で覚えた顔を1回読む。読めたら録画の顔に使う
      // v0.1.2260: Kick のページでは、ライブの Kick で覚えた顔(yt_kk_icons)を同じように読む
      // v0.1.2302: Twitch は読めたあと、未キャッシュの顔だけライブと同じ公開取得に回す
      void Promise.resolve(chrome.storage.local.get(LIVE_ICONS_KEY)).then((bag) => {
        const v = bag?.[LIVE_ICONS_KEY];
        liveIcons = v && typeof v === 'object' ? /** @type {Record<string, unknown>} */ (v) : {};
        twVodIconLookup.setIcons(liveIcons);
        if (isVodVideoWatchUrl(watchPageUrl())) refresh();
      }, () => { /* 読めなければ今までどおり */ });
    } catch { /* 同上 */ }
  }
  try {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (isTtFeedUrl(location.href)) lastSig = ''; // 横の欄は最後に書いたタブの動画を見せるので、前面に戻ったら書き直す
      refresh();
    });
  } catch { /* 初回だけで足りる */ }
  try {
    document.addEventListener('click', () => refresh(), { passive: true });
  } catch { /* 同上 */ }
  document.addEventListener(WATCH_VIDEO_CHANGED_EVENT, () => refresh());
  try {
    window.addEventListener('pageshow', () => refresh());
  } catch { /* 同上 */ }
  try {
    // 横の欄が開いている間だけ届く(既存の見回りに乗る)。録画チャットのように後から描かれるコメントを拾う。
    //   DOM を読むだけで、変化が無ければ書かない(上の sig)。新しいタイマー・Observer は使わない。
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== VIDEO_WATCH_REREAD_MESSAGE) return;
      if (msg.more === true) {
        void twVodReadMore('more'); // v0.1.2369: 横の欄を下まで送った(Twitch 録画のコメントの続き)。v0.1.2375: Kick・ツイキャスも同じ振り分けで
      } else if (msg.autoMore === true && !twMoreAll) {
        const page = vodWatchPageFromUrl(watchPageUrl());
        const reader = feedReaderOf(page);
        if (page && reader && vodAutoFeed.shouldAutoStep({ videoId: page.videoId, readerState: feedStateOf(page, reader) })) {
          void reader.more(page).then(() => { publishTwFeedState(); refresh(); }); // 状態(読み込み済みなど)もカードに書き直す
        }
      }
      refresh();
    });
  } catch {
    /* 合図が無くてもクリック・可視復帰で読む */
  }
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && LIVE_ICONS_KEY && changes?.[LIVE_ICONS_KEY] && liveIcons) {
        const v = changes[LIVE_ICONS_KEY].newValue;
        liveIcons = v && typeof v === 'object' ? /** @type {Record<string, unknown>} */ (v) : null;
        twVodIconLookup.setIcons(liveIcons);
        if (isVodVideoWatchUrl(watchPageUrl())) refresh();
      }
      if (area !== 'local' || !changes?.[KEY_VOD_VIDEO_WATCH_CARD]) return;
      const href = watchPageUrl();
      // 別のタブの録画カードが書かれても、このページがライブなら会場は隠さない。
      // v0.1.2263 以降、Twitch・Kick・ツイキャス・TikTok の録画は会場を出すので、書いたカードで隠さない。
      // ABEMA の見逃しだけ、今までどおり隠す。
      if (!isVodVideoWatchUrl(href)) return;
      hideVenueModeForVideoPage(!venueVideoPageFromUrl(href));
    });
  } catch {
    /* 監視できなくても初回で隠す */
  }
}
