/**
 * マーケ分析レポートの別タブ化(marketing-export.html)のエントリ。
 *
 * ───────────────────────────────────────────────────────────────────────────
 * 2026-07-17(marketing-export-tab-DESIGN.md・PR1): popup内で同期的に数分固まって見えた
 *   マーケ分析の集計・HTML組み立て・ダウンロードを、この新規タブへ完全に追い出す。
 *   popupは chrome.tabs.create でこのタブを開いたら即座に解放される(要望の核心)。
 *
 * 既存の popup-entry.js:19688-20022(devMonitorExportMarketingBtn ハンドラ)と
 *   呼び出す関数(aggregateMarketingReport/buildMarketingDashboardHtml等)・引数は
 *   一切変えない。変えるのは「データの出所」だけ(popup専用メモリ watchMetaCache.snapshot
 *   → chrome.storage.local の nls_watch_snapshot_<lv> から読み直す)。
 *
 * popup-entry.js固有(ローカル関数)だった以下はこのファイルへコピー移植した
 *   (いずれも ../lib/* の既存export関数を組み合わせた薄いラッパーで、実質的な重複ロジックは
 *   生まれない): withTimeout, resolveCommentsForHtmlExport(STORY_SOURCE_STATEフォールバックは
 *   popup専用概念のため削除しstorage-only化), readAllCommentsForLive/
 *   readAllCommentsFromCommentDb, readOfficialEventDomBundleFromStorage,
 *   resolveBroadcasterProfileModel/mergeBroadcasterProfileRaw, getCachedAnonymousIdenticonDataUrl,
 *   downloadBlobViaChromeDownloads, yieldToBrowserPaint, buildHtmlReportDeps。
 *
 * popup専用フォールバックDL(isExtensionContextInvalidatedError時にSTORY_SOURCE_STATE.entries
 *   から出す経路)は新規タブに存在しない概念のため移植しない。context切れ時は
 *   「タブを閉じて開き直してください」という案内にする。
 * ───────────────────────────────────────────────────────────────────────────
 */

// v0.1.1580: 拡張プロセスの忙しさ台帳(文書別・ページを開かなくても犯人を名指しする)。import するだけで起動。
import '../lib/extDocBusyCensusBoot.js';
// 匿名の「匿名N」番号の台帳(放送ごと・登場順)を開いたときに1回だけ読む(配信後のレポートなので変化は受け取らない=onChanged を足さない)。
import { startAnonNumberClient } from './anonNumberClient.js';
void startAnonNumberClient();
// 人ごとの赤・青(応援者の章)は横の欄の設定「軽い辛口・いじりもネガティブに数える」に合わせる。
chrome.storage.local.get(KEY_MOOD_LIGHT_NEGATIVE).then(applyStoredMoodPrefs, () => {});
import { aggregateMarketingReport } from '../lib/marketingAggregate.js';
import { applyStoredMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE } from '../lib/moodPrefs.js';
import { loadEmotionColorOverridesOnce } from './emotionColorOverrideLoad.js';
loadEmotionColorOverridesOnce();
import { buildMarketingDashboardHtmlAsync, yieldBetweenMarketingSteps } from '../lib/marketingChartsHtml.js';
import { hasFollowTasteConsent, paintFollowTaste } from './followTasteConsent.js';
import { buildMediaKitDocument } from '../lib/mediaKitExport.js';
import { hasBroadcasterKey, listPastSameBroadcasterLiveIds, PAST_SAME_BROADCASTER_SCAN_LIMIT, readEarlierBroadcasts, sortProgramsNewestFirst } from '../lib/pastSameBroadcasterLiveIds.js';
import { startedAtOfComments } from '../lib/atmosphereBalance.js';
import { CHEERS_COMPARE_PAST_MAX } from '../lib/marketingCheers.js';
import {
  attachCommenterFollowToReport,
  buildHtmlReportDocument,
  buildYukkuriImageDataUrlMap
} from './popup/report/htmlReportDocument.js';
import {
  giftUsersStorageKey,
  eventDomStorageKey,
  giftSubAppHistoryStorageKey,
  watchSnapshotStorageKey,
  broadcasterProfileStorageKey,
  KEY_ANONYMOUS_IDENTICON_ENABLED,
  KEY_MARKETING_EXPORT_MASK_LABELS,
  KEY_NICO_VIDEO_WATCH_CARD,
  KEY_VOD_VIDEO_WATCH_CARD,
  KEY_YT_VIDEO_WATCH_CARD,
  normalizeMarketingExportMaskLabels
} from '../lib/storageKeys.js';
import { giftHistoryThrowsStorageKey } from '../lib/kokenGiftHistoryApi.js';
import { setGiftRankingStorageIfConsented } from './consentGiftRankingWrite.js';
import { broadcasterUserIdForRows } from '../lib/excludeBroadcasterFromCommentEntries.js';
import { adObservationStorageKey } from '../lib/adObservationLog.js';
import { speechStorageKey } from '../lib/platform/speechTranscript.js';
import { STREAM_PLATFORMS } from '../lib/platform/streamPlatform.js';
import {
  buildGiftSubAppPayloadFromKokenJson,
  mergeGiftSubAppHistoryPayload,
  normalizeKokenGiftHistoryResponse
} from '../lib/kokenGiftHistoryApi.js';
import { fetchKokenGiftHistoryViaExtension } from '../lib/kokenGiftHistoryFetchClient.js';
import { HTML_REPORT_HEAVY_COMMENT_THRESHOLD } from '../lib/reportCommentsTableSection.js';
import { BROADCAST_SUMMARY_MAX_PER_LIVE, openBroadcastSessionSummaryDb, listBroadcastSessionSummaryForLive } from '../lib/broadcastSessionSummaryDb.js';
import { latestBroadcastSessionRows, splitPastBroadcastPrograms } from '../lib/broadcastSessionRows.js';
import { listRecentUniqueBroadcastLiveIds, sortLiveIdsByFirstSeen } from '../lib/recentBroadcastLiveIds.js';
import { hiddenChaptersFor, marketingViewFor, platformIdFromExportRows, reportPageKindOf } from '../lib/platform/marketingPlatformPlan.js';
import { isVideoReportKind } from '../lib/platform/marketingVideoChapter.js';
import { isMarketingExportProgramId, isNicoVideoMarketingId } from '../lib/niconico/nicoVideoMarketingSource.js';
import { isBroadcastId } from '../lib/broadcastUrl.js';
import { alignVideoReportWithCard, videoCardKey, videoCardExportComments, videoCardExportSnapshot, videoCardForMarketingId } from '../lib/videoWatch/videoCardMarketingSource.js';
import { instagrammerCompareData } from '../lib/instagrammerCompare.js';
import { listSavedVideoCards, loadInstagrammerProfileForExport, videoCardForExport } from './instagrammerSavedCards.js';
import { ytLvMetaForLv } from '../lib/youtube/ytLvKeyBridge.js';
import { eventScoreRankingStorageKey } from '../lib/eventScoreRankingRelay.js';
import { buildEventRankingReportModel } from '../lib/eventRankingReportModel.js';
import { normalizeBroadcasterProfileModel } from '../lib/broadcasterProfileCard.js';
import { NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, normalizeNicoUserProfileResponse } from '../lib/nicoUserProfileApi.js';
import { buildMarketingReportDownloadFilename } from '../lib/exportDownloadFilename.js';
import { createExportStageProfiler, logExportStageProfileIfEnabled } from '../lib/exportStageProfiler.js';
import { playReportCompleteVoiceSequence } from '../lib/reportCompleteVoice.js';
import { marketingExportErrorText } from '../lib/marketingExportErrorText.js';
import { triggerAnchorBlobDownload } from '../lib/blobDownload.js';
import { createObjectUrlRevokeQueue } from '../lib/objectUrlRevokeQueue.js';
import { pickCommentsForExport } from '../lib/pickCommentsForExport.js';
import { SUPPORTER_PAGE_URL, checkMarketingAccess, saveSupporterCode, startSupporterTrial } from '../lib/supporterAccess.js';
import { supporterLockPitch, supporterStatusNotice } from '../lib/supporterUpsell.js';
import { isCommentDbAvailable, openCommentDb, countCommentsForLive, readAllCommentsForLive as readAllCommentsFromDb } from '../lib/commentDb.js';
import { readStorageBagWithRetry, normalizeUserCommentProfileMap } from '../lib/userCommentProfileCache.js';
import { isAnonymousStyleNicoUserId } from '../lib/supportGrowthTileSrc.js';
import { anonymousIdenticonDataUrl, identiconKeysByUrl } from '../lib/anonymousIdenticon.js';
import { noteFaceName } from '../lib/letterFace.js';
import { createSmallFaceClient, swapFacesInHtml } from '../lib/smallFace.js';
import { exportWaitLinesForKind, resolveHtmlReportBuildTimeoutMs } from '../lib/exportWaitNarration.js';
import { EXPORT_COMMENT_READ_TIMEOUT_MS, readCommentsForExport } from '../lib/readAllCommentsForLive.js';
import { isYtPseudoLvShape } from '../lib/youtube/ytPseudoLv.js';
import { personFaceKey } from '../lib/personFaceKey.js';
import { alignGiftSenderIds, readStoredExportComments, exportCommentsFromStoredRows } from '../lib/youtube/exportStoredComments.js';
import { yieldToBrowserPaint as waitForPaint } from '../lib/yieldToBrowserPaint.js';
import { videoArchiveKey, mergeArchivedExportComments } from '../lib/videoWatch/videoCommentArchive.js';
import { mergeYtThreadsOntoComments } from '../lib/youtube/ytVideoCommentThreadSnapshot.js';
import { youtubeTabMatchesVideo } from '../lib/youtube/youtubeExportTabMatch.js';
import { MARKETING_EXPORT_STATE_PARAM, marketingExportTabTitle, withMarketingExportState } from '../lib/marketingExportTabState.js';
import { FOLLOWER_AT_UNKNOWN } from '../lib/platform/followerCountSample.js';
import { followerEndedAtForExport, followerSamplesStorageKey, readStoredFollowerSamples } from '../lib/platform/followerSampleStore.js';
import { PROFILE_CACHE_KEYS, profileRawFromBag } from '../lib/profileCacheRaw.js';
import { INFLUENCE_CACHE_KEYS, influenceMapFromBag } from '../lib/influentialViewer.js';
import { giftEventsArchiveKey, readFullStoredGiftEvents } from '../lib/giftEventsArchive.js';
import { giftUsersArchiveKey, readFullStoredGiftUsers } from '../lib/giftUsersArchive.js';

/**
 * @typedef {{
 *   broadcasterUserId?: string,
 *   broadcasterName?: string,
 *   broadcasterIconUrl?: string,
 *   broadcastTitle?: string,
 *   title?: string,
 *   noopenerLinks?: Array<{ text?: string, href?: string }>,
 *   streamAgeMin?: number,
 *   startAtMs?: number,
 *   programStartAtMs?: number,
 *   vposBaseAtMs?: number | null,
 *   officialAdPointsNdgr?: number | null,
 *   platform?: string,
 *   slotViewCount?: number,
 *   thumbnailUrl?: string,
 *   broadcasterPageUrl?: string,
 *   videoId?: string,
 *   platformFacts?: { viewCount?: number, commentCount?: number, official?: Record<string, unknown>, contentKind?: string, isLive?: boolean, videoId?: string }
 * }} WatchMetaSnapshot
 */

// ── stage 1: URL からの liveId 取得(live-view-entry.js の liveIdFromUrl と同型) ──

function liveIdFromUrl() {
  try {
    const lv = String(new URLSearchParams(location.search).get('lv') || '')
      .trim()
      .toLowerCase();
    return isMarketingExportProgramId(lv) ? lv : ''; // チャンネル放送(ch…)も開く
  } catch {
    return '';
  }
}

// ── stage 2: popup専用ヘルパーの移植(いずれも薄いラッパー) ──

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} timeoutCode
 * @returns {Promise<T>}
 */
async function withTimeout(promise, ms, timeoutCode = 'timeout') {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutCode)), ms);
      })
    ]);
  } finally {
    if (timer != null) clearTimeout(timer);
  }
}

/**
 * 描画の隙を与えて待つ。別のタブを見ている間、Chrome はこのタブの rAF を止めタイマーも1秒に1回へ落とすので、
 *   隠れているときは描画を待たずに手だけ返す(前は rAF だけを待ち、別のタブへ移ると書き出しがそこで止まった)。
 * @returns {Promise<void>}
 */
function yieldToBrowserPaint() {
  return document.hidden ? yieldBetweenMarketingSteps() : waitForPaint();
}

/** @param {string} lv @returns {Promise<import('../lib/commentRecord.js').StoredComment[]|null>} */
async function readAllCommentsFromCommentDb(lv) {
  if (!isCommentDbAvailable()) return null;
  let db = null;
  try {
    db = await openCommentDb();
    const cnt = await countCommentsForLive(db, lv);
    if (cnt <= 0) return null;
    return await readAllCommentsFromDb(db, lv);
  } catch {
    return null;
  } finally {
    try {
      if (db) db.close();
    } catch {
      /* no-op */
    }
  }
}

/**
 * @param {string} lv
 * @returns {Promise<import('../lib/commentRecord.js').StoredComment[]>}
 */
async function readAllCommentsForLive(lv) {
  return /** @type {import('../lib/commentRecord.js').StoredComment[]} */ (
    await readCommentsForExport(lv, {
      readAllFromCommentDb: readAllCommentsFromCommentDb,
      getMany: (keys) =>
        readStorageBagWithRetry(() => chrome.storage.local.get(keys), {
          attempts: 2,
          delaysMs: [0, 200],
          perAttemptTimeoutMs: EXPORT_COMMENT_READ_TIMEOUT_MS
        }),
      nowMs: Date.now()
    })
  );
}

/**
 * popup版と異なり STORY_SOURCE_STATE(popup専用メモリ)フォールバックは無い。
 * storage全件が正本(pickCommentsForExport の fullArr.length>0 優先条件により、
 * memEntries=[] を渡しても full が非空なら full がそのまま採用される=挙動不変)。
 * @param {string} liveId
 * @returns {Promise<import('../lib/commentRecord.js').StoredComment[]>}
 */
async function resolveCommentsForHtmlExport(liveId) {
  const full = await readAllCommentsForLive(liveId);
  return /** @type {import('../lib/commentRecord.js').StoredComment[]} */ (
    pickCommentsForExport(full, [], false, liveId) // ch… は最新の番組のコメントだけ(先週の番組を混ぜない)
  );
}

/** @param {string} liveId @param {{ failed: boolean }} [status] @returns {Promise<import('../lib/officialEventDomBundle.js').OfficialEventDomBundle|null>} */
async function readOfficialEventDomBundleFromStorage(liveId, status) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return null;
  try {
    const key = eventDomStorageKey(lid);
    const adKey = `nls_nicoad_ranking_${lid}`;
    const adApiKey = `nls_nicoad_api_ranking_${lid}`;
    const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get([key, adKey, adApiKey]));
    const v = bag?.[key];
    let bundle =
      v && typeof v === 'object' && !Array.isArray(v)
        ? /** @type {import('../lib/officialEventDomBundle.js').OfficialEventDomBundle} */ (v)
        : null;
    const adApiVal = bag?.[adApiKey];
    const apiRows =
      adApiVal &&
      typeof adApiVal === 'object' &&
      String(adApiVal.liveId || '').trim().toLowerCase() === lid &&
      Array.isArray(adApiVal.rows) &&
      adApiVal.rows.length > 0
        ? adApiVal.rows
        : null;
    const adVal = bag?.[adKey];
    const scrapeRows =
      adVal && typeof adVal === 'object' && Array.isArray(adVal.ranking) && adVal.ranking.length > 0
        ? adVal.ranking
        : null;
    const adRows = apiRows || scrapeRows;
    if (adRows && bundle) {
      bundle = { ...bundle, adContributionRanking: adRows };
    } else if (adRows && !bundle) {
      bundle = /** @type {any} */ ({ adContributionRanking: adRows });
    }
    return bundle;
  } catch {
    if (status) status.failed = true;
    return null;
  }
}

/** @param {unknown} snapshot @param {unknown} stored @returns {any} */
function mergeBroadcasterProfileRaw(snapshot, stored) {
  const snap = snapshot && typeof snapshot === 'object' ? /** @type {any} */ (snapshot) : {};
  const st = stored && typeof stored === 'object' ? /** @type {any} */ (stored) : {};
  return {
    broadcasterUserId: st.broadcasterUserId || snap.broadcasterUserId || '',
    broadcasterName: st.broadcasterName || snap.broadcasterName || '',
    broadcasterIconUrl: st.broadcasterIconUrl || snap.broadcasterIconUrl || '',
    ...st
  };
}

/**
 * v0.1.1670: 配信者の公式プロフィール(ユーザーページと同じ情報)をその場で取る。失敗・タイムアウトは null(取れた分だけで描く)。
 *   force: true = SW の10分間引きを飛ばす(レポートは最新を載せる)。nvapi は X-Frontend-Id が無いと400になるので SW 側で付ける。
 * @param {string} uid
 */
function fetchBroadcasterProfileFresh(uid) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 6000);
    try {
      chrome.runtime.sendMessage({ type: NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, uid, force: true }, (r) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError || !r || r.ok !== true || r.json == null) return resolve(null);
        try {
          resolve(normalizeNicoUserProfileResponse(r.json));
        } catch {
          resolve(null);
        }
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * レポートの各部分を読む・取りに行く対象かを、ここで1か所だけ決める。
 * 読み込み・取得の前と、完了画面の知らせの判定は、この結果を使う。
 * @param {unknown} liveId
 * @param {{ snapshot?: WatchMetaSnapshot|null, isVideo?: boolean }} [ctx]
 */
function reportPartsFor(liveId, ctx = {}) {
  const lid = String(liveId || '').trim().toLowerCase();
  const snapshot = /** @type {any} */ (ctx.snapshot);
  const isVideo = Boolean(ctx.isVideo);
  // ニコ生の番組(lv・チャンネル放送 ch)。YouTube・Twitch などの疑似 lv は含めない。
  const nicoBroadcast = isBroadcastId(lid) && !isYtPseudoLvShape(lid);
  // ギフト履歴(koken)とイベント順位は lv の番組だけ。チャンネル放送 ch は受けない。
  const nicoLv = nicoBroadcast && !lid.startsWith('ch');
  const platform = String(snapshot?.platform || snapshot?.platformFacts?.platform || '').trim().toLowerCase();
  // ニコニコ以外の動画・録画は、保存したプロフィールを使わずスナップショットだけで描く。
  const snapshotOnlyProfile = isVideo && String(snapshot?.platform || '') !== 'niconico';
  return {
    officialEvent: nicoBroadcast,
    eventRanking: nicoLv,
    giftHistory: nicoLv,
    storedProfile: Boolean(lid) && !snapshotOnlyProfile,
    // 他サービスの数字 ID は仮の番号。ニコ生の公式プロフィールを引くと、別の人の名前や紹介が載る。
    officialProfile:
      !snapshotOnlyProfile &&
      (nicoBroadcast || isNicoVideoMarketingId(lid)) &&
      (!platform || platform === 'niconico'),
    snapshotOnlyProfile,
    follower: !isVideo
  };
}

/** @param {WatchMetaSnapshot|null} snapshot @param {string} liveId @param {boolean} [isVideoReport] @param {{ failed: boolean }} [status] */
async function resolveBroadcasterProfileModel(snapshot, liveId, isVideoReport = false, status) {
  const lid = String(liveId || '').trim().toLowerCase();
  const parts = reportPartsFor(lid, { snapshot, isVideo: isVideoReport });
  let stored = null;
  let storedReadFailed = false;
  try {
    if (parts.storedProfile) {
      const key = broadcasterProfileStorageKey(lid);
      const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get(key));
      stored = bag?.[key] || null;
    }
  } catch {
    stored = null;
    storedReadFailed = true;
  }
  const raw = mergeBroadcasterProfileRaw(snapshot, stored);
  if (parts.snapshotOnlyProfile) {
    // 動画・録画: 保存したプロフィール(登録者の標本を書くときにできる)の名前・住所を混ぜず、スナップショット(=動画のカードにそろえた値)を使う。
    //   数値 ID は YouTube などの仮の番号なので、ニコ生の公式プロフィールを取りに行かない。
    return normalizeBroadcasterProfileModel({
      // 仮の番号をニコ生のユーザーページへのリンクにしない(ニコ動の動画だけ番号がニコ生の ID)
      broadcasterUserId: /^https:\/\/www\.nicovideo\.jp\//.test(String(snapshot?.broadcasterPageUrl || '')) || /^(sm|so|nm)\d+$/.test(String(snapshot?.platformFacts?.videoId || '')) ? snapshot?.broadcasterUserId || '' : '',
      broadcasterName: snapshot?.broadcasterName || '',
      broadcasterIconUrl: snapshot?.broadcasterIconUrl || '',
      broadcasterPageUrl: snapshot?.broadcasterPageUrl || '',
    });
  }
  // v0.1.1670: 配信者の数値ID があれば、公式プロフィールを取り直して重ねる(名前・アイコン・自己紹介・SNS・経験値・フォロワー等)。
  const uid = String(raw.broadcasterUserId || '').trim();
  let fetchedProfile = false;
  let fetchAttempted = false;
  if (parts.officialProfile && /^\d{1,18}$/.test(uid)) {
    fetchAttempted = true;
    const api = await fetchBroadcasterProfileFresh(uid);
    fetchedProfile = Boolean(api);
    if (api) {
      if (api.nickname) raw.nickname = api.nickname;
      if (api.avatarUrl) raw.avatarUrl = api.avatarUrl;
      if (api.level != null) raw.level = api.level;
      if (api.isPremium != null) raw.isPremium = api.isPremium;
      if (api.followeeCount != null) raw.followeeCount = api.followeeCount;
      if (api.followerCount != null) raw.followerCount = api.followerCount;
      if (api.description) raw.description = api.description;
      if (api.sns) raw.sns = api.sns;
      if (api.levelExp) raw.levelExp = api.levelExp;
    }
  }
  // 取得で補えたときは知らせない。保存側を読めなかった、または取得を試みて失敗し、補えなかったときだけ印を返す
  if (status) status.failed = !fetchedProfile && (storedReadFailed || fetchAttempted);
  return normalizeBroadcasterProfileModel(raw);
}

// 匿名identicon: 起動時にstorageから1回だけ設定値を読む(popupのcreateBooleanSettingController相当は
//   このタブでは不要=常時ONの単純初期化で十分)。
let anonymousIdenticonRuntimeEnabled = true;
const anonymousIdenticonDataUrlCache = new Map();
const ANON_IDENTICON_CACHE_MAX = 256;

/** @param {unknown} userId @returns {string} */
function getCachedAnonymousIdenticonDataUrl(userId) {
  if (!anonymousIdenticonRuntimeEnabled) return '';
  const u = String(userId || '').trim();
  if (!u || !isAnonymousStyleNicoUserId(u)) return '';
  const hit = anonymousIdenticonDataUrlCache.get(u);
  if (hit) return hit;
  const gen = anonymousIdenticonDataUrl(personFaceKey(u));
  if (gen) {
    anonymousIdenticonDataUrlCache.set(u, gen);
    if (anonymousIdenticonDataUrlCache.size > ANON_IDENTICON_CACHE_MAX) {
      const oldestKey = anonymousIdenticonDataUrlCache.keys().next().value;
      if (oldestKey) anonymousIdenticonDataUrlCache.delete(oldestKey);
    }
  }
  return gen;
}


/**
 * 拡張がすでに控えている配信コメントの顔 URL（yt_tw_icons / yt_kk_icons など）。
 * ネットへ取りに行かず、chrome.storage.local の控えだけを読む。
 * @returns {Promise<Record<string, Record<string, string>>>}
 */
async function readLiveIconMap() {
  try {
    const platforms = Object.values(STREAM_PLATFORMS).filter((p) => p && typeof p.lateIconsKey === 'string' && p.lateIconsKey);
    if (!platforms.length) return {};
    const bag = await chrome.storage.local.get(platforms.map((p) => p.lateIconsKey));
    /** @type {Record<string, Record<string, string>>} */
    const out = {};
    for (const p of platforms) {
      const store = bag?.[p.lateIconsKey];
      if (!store || typeof store !== 'object') continue;
      /** @type {Record<string, string>} */
      const dict = {};
      for (const [key, url] of Object.entries(store)) {
        const u = String(url || '').trim();
        const k = String(key || '').trim();
        if (!k || !/^https:\/\//i.test(u) || dict[k]) continue;
        dict[k] = u;
        const lower = k.toLowerCase();
        if (lower !== k && !dict[lower]) dict[lower] = u;
      }
      if (Object.keys(dict).length) out[p.id] = dict;
    }
    return out;
  } catch {
    return {};
  }
}

const exportBlobRevokeQueue = createObjectUrlRevokeQueue({ timeoutMs: 120_000 });

/** @param {Blob} blob @param {string} filename */
async function downloadBlobViaChromeDownloads(blob, filename) {
  const anchorRes = triggerAnchorBlobDownload(blob, filename, document);
  if (anchorRes.ok && anchorRes.blobUrl) {
    exportBlobRevokeQueue.enqueue(anchorRes.blobUrl);
    return;
  }
  const blobUrl = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({
      url: blobUrl,
      filename: anchorRes.safeName || filename,
      saveAs: false,
      conflictAction: 'uniquify'
    });
  } catch {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = anchorRes.safeName || filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  exportBlobRevokeQueue.enqueue(blobUrl);
}

/**
 * @typedef {{ officialEvent: boolean, profile: boolean, follower: boolean }} ReportReadFailures
 */

/**
 * 完了画面で知らせる欠けを、ここで1回だけ決める。元々データが無い・対象外のサービスは知らせない。
 * @param {string[]} recorded 書き出しの途中で記録した失敗
 * @param {ReportReadFailures} failures
 * @param {{ lid: string, snapshot?: WatchMetaSnapshot|null, isVideo: boolean, followerSamples: unknown }} ctx
 * @returns {string[]}
 */
function collectMissingReportParts(recorded, failures, ctx) {
  const parts = reportPartsFor(ctx.lid, { snapshot: ctx.snapshot, isVideo: ctx.isVideo });
  /** @type {Record<string, boolean>} */
  const targets = {
    '公式イベント': parts.officialEvent,
    'イベント順位': parts.eventRanking,
    'ギフト履歴': parts.giftHistory,
    '配信者プロフィール': parts.storedProfile || parts.officialProfile,
    'フォロワーの推移': parts.follower && !(Array.isArray(ctx.followerSamples) && ctx.followerSamples.length)
  };
  const all = [...recorded];
  if (failures.profile) all.push('配信者プロフィール');
  if (failures.officialEvent) all.push('公式イベント');
  if (failures.follower) all.push('フォロワーの推移');
  const out = /** @type {string[]} */ ([]);
  for (const part of all) {
    if (targets[part] === false) continue;
    if (!out.includes(part)) out.push(part);
  }
  return out;
}

/**
 * @param {WatchMetaSnapshot|null} snapshot
 * @param {ReportReadFailures|null} [failures] この書き出しの読み込み失敗。並行読み込みと章の読み込みで同じ入れ物に返す
 * @param {boolean} [isVideoReport]
 */
function buildHtmlReportDeps(snapshot, failures = null, isVideoReport = false) {
  return {
    readOfficialEventDomBundleFromStorage: failures
      ? async (/** @type {string} */ liveId) => {
          if (!reportPartsFor(liveId, { snapshot, isVideo: isVideoReport }).officialEvent) return null;
          const status = { failed: false };
          const bundle = await readOfficialEventDomBundleFromStorage(liveId, status);
          if (status.failed) failures.officialEvent = true;
          return bundle;
        }
      : readOfficialEventDomBundleFromStorage,
    resolveBroadcasterProfileModel: failures
      ? async (/** @type {WatchMetaSnapshot|null} */ snap, /** @type {string} */ liveId) => {
          const status = { failed: false };
          const model = await resolveBroadcasterProfileModel(snap, liveId, isVideoReport, status);
          if (status.failed) failures.profile = true;
          return model;
        }
      : resolveBroadcasterProfileModel,
    withTimeout,
    readAllCommentsForLive,
    yieldToBrowserPaint,
    getCachedAnonymousIdenticonDataUrl,
    watchMetaSnapshot: snapshot,
    inlinePassive: false
  };
}

// ── stage 3: 待機演出(セリフサイクル・進捗) ──

/** @type {ReturnType<typeof setInterval>|null} */
let waitCharCycleTimer = null;
let waitCycleIdx = 0;

/** @param {import('../lib/exportWaitNarration.js').ExportWaitLine} line */
function applyWaitLine(line) {
  if (!line) return;
  for (const who of ['link', 'konta', 'tanunee']) {
    const row = document.querySelector(`.mkt-wait-row[data-who="${who}"]`);
    const textEl = document.querySelector(`[data-wait-text="${who}"]`);
    if (row instanceof HTMLElement) row.classList.toggle('is-speaking', who === line.who);
    if (textEl instanceof HTMLElement && who === line.who) textEl.textContent = line.text;
  }
}

function startWaitCharCycle() {
  stopWaitCharCycle(); // 二重に回さない
  const lines = exportWaitLinesForKind('marketing');
  if (!lines.length) return;
  waitCycleIdx = 0;
  applyWaitLine(lines[0]);
  waitCharCycleTimer = setInterval(() => {
    waitCycleIdx = (waitCycleIdx + 1) % lines.length;
    applyWaitLine(lines[waitCycleIdx]);
  }, 2600);
}

function stopWaitCharCycle() {
  if (waitCharCycleTimer != null) {
    clearInterval(waitCharCycleTimer);
    waitCharCycleTimer = null;
  }
}

/** @param {string} text @param {number} [progressPct] */
function setWaitStageText(text, progressPct) {
  const el = document.getElementById('mktWaitStageText');
  if (el) el.textContent = text;
  if (typeof progressPct === 'number') {
    const fill = document.getElementById('mktWaitProgressFill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, progressPct))}%`;
  }
}

/** 処理を始めるときは「終わった」印を消す(処理中のタブを popup が作り直さないように)。 */
function clearTabFinished() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has(MARKETING_EXPORT_STATE_PARAM)) return;
    u.searchParams.delete(MARKETING_EXPORT_STATE_PARAM);
    history.replaceState(null, '', u.toString());
  } catch {
    /* no-op */
  }
}

/** @param {'done'|'error'} state */
function markTabFinished(state) {
  // v0.1.1858: 終わったことを URL に残す。popup はこれを見て、もう一度押されたら作り直す(前に出すだけにしない)。
  try {
    history.replaceState(null, '', withMarketingExportState(location.href, state));
  } catch {
    /* no-op */
  }
}

/**
 * 終わった画面・止まった画面から、同じ配信のレポートを作り直す。
 * @param {boolean} [readPartOnly] 全部のコメントを読み直さず、読めた分だけで作る
 */
function rebuildReport(readPartOnly = false) {
  for (const id of ['mktDoneStage', 'mktErrorStage']) document.getElementById(id)?.classList.remove('is-visible');
  const wait = document.getElementById('mktWaitStage');
  if (wait) wait.style.display = 'flex';
  clearTabFinished();
  document.title = marketingExportTabTitle('wait');
  // 待っている間のキャラの台詞をもう一度動かす(止めたままだと、やり直しても固まって見える)
  startWaitCharCycle();
  void runExport(liveIdFromUrl(), readPartOnly);
}

/** 終わった画面の文を、このタブだけに覚える(再読み込み・タブの復元で同じ画面を出す) */
const DONE_SESSION_KEY = 'nl_marketing_export_done';

/** @param {string} text @param {boolean} offerFollowTaste @param {boolean} followTasteIncluded @param {boolean} [reopened] 前に作り終えたタブを開き直した */
function showDoneStage(text, offerFollowTaste, followTasteIncluded, reopened = false, showRebuild = false) {
  stopWaitCharCycle();
  markTabFinished('done');
  sessionStorage.setItem(DONE_SESSION_KEY, JSON.stringify({ text, offerFollowTaste, followTasteIncluded }));
  document.title = marketingExportTabTitle('done');
  const wait = document.getElementById('mktWaitStage');
  const done = document.getElementById('mktDoneStage');
  const doneTitle = document.getElementById('mktDoneTitle');
  const doneText = document.getElementById('mktDoneText');
  const rebuildBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById('mktRebuildBtn'));
  if (wait) wait.style.display = 'none';
  if (doneTitle) doneTitle.textContent = reopened ? 'このレポートはダウンロード済みです' : 'ダウンロードを開始しました';
  if (doneText) doneText.textContent = text;
  if (rebuildBtn) {
    rebuildBtn.hidden = !(reopened || showRebuild);
    rebuildBtn.onclick = () => rebuildReport();
  }
  paintSupporterStatusNotice();
  void paintFollowTaste(offerFollowTaste, followTasteIncluded, rebuildReport);
  if (done) done.classList.add('is-visible');
}

/** @param {string} text @param {boolean} [showRetry] @param {boolean} [offerPart] - 「読めた分だけで作る」も選べる */
function showErrorStage(text, showRetry, offerPart) {
  stopWaitCharCycle();
  markTabFinished('error');
  document.title = marketingExportTabTitle('error');
  const wait = document.getElementById('mktWaitStage');
  const err = document.getElementById('mktErrorStage');
  const errText = document.getElementById('mktErrorText');
  if (wait) wait.style.display = 'none';
  if (errText) errText.textContent = text;
  for (const [id, show, readPartOnly] of /** @type {const} */ ([['mktRetryBtn', showRetry, false], ['mktPartBtn', offerPart, true]])) {
    const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById(id));
    if (!btn) continue;
    btn.hidden = !show;
    btn.onclick = () => rebuildReport(readPartOnly);
  }
  if (err) err.classList.add('is-visible');
}

// ── サポーター(有料)の関所(v0.1.1893・課金 第3段) ──
//   SUPPORTER_GATE_ENFORCED=false のあいだは checkMarketingAccess が必ず allowed=true を返す=今の動きと同じ。
//   判定に失敗したら開ける側に倒す(払った人を締め出さない)。
//   v0.1.2176: 開発用の読み込みだけ checkMarketingAccess が reason=dev_build で通す。
//   ストア提出ビルド(NL_STORE_BUILD=1)とストアから入れた版の関所は変わらない。

const SUPPORTER_CODE_MESSAGES = Object.freeze({
  ok: 'ありがとうございます。サポーターとして確認できました。',
  inactive: 'このコードの契約は今は止まっています。申し込み画面から再開できます。',
  unknown: 'このコードは見つかりませんでした。支払い後の画面に出たコードを貼り付けてください。',
  bad_format: 'コードの形が違います。支払い後の画面に出たコードをそのまま貼り付けてください。',
  offline: 'コードを保存しました。サーバーに届かなかったので、つながったときに確認します。',
  offline_open:
    'コードを保存しました。サーバーに届かなかったので、今回はこのまま開きます(つながったときにもう一度確かめます)。',
  device_limit:
    'このコードは別の PC で使われています(1つのコードで使えるのは1台です)。PC を移すときは、サポーターのページの「この PC に移す」を押してから、もう一度貼り付けてください。'
});

/**
 * 関所の判定(書き出しが終わった画面の「お試し あと N 日」に使う)。判定に失敗したときは null=何も出さない。
 * @type {{ reason?: string, trialDaysLeft?: number, firstSeenAtMs?: number | null } | null}
 */
let lastSupporterDecision = null;

/** @returns {Promise<boolean>} 開けてよいか */
async function passSupporterGate() {
  try {
    const r = await checkMarketingAccess({ storage: chrome.storage.local });
    lastSupporterDecision = r;
    return r.allowed;
  } catch {
    lastSupporterDecision = null;
    return true;
  }
}

/** サポーターの申し込みページを開く(お試し中のお知らせ・関所の両方から)。 */
function openSupporterPage() {
  void chrome.tabs.create({ url: SUPPORTER_PAGE_URL });
}

/**
 * 書き出しが終わった画面に「お試し中(あと N 日)」「期限切れの猶予中」を出す。
 *   これまではお試し中でも何も出ず、15日目に突然鍵がかかっていた。サポーター・開発用には出さない。
 *   ダウンロードしたレポートのファイル自体には入れない(スポンサーに渡す資料に案内が混ざらないように)。
 */
function paintSupporterStatusNotice() {
  const box = document.getElementById('mktDoneSupporter');
  if (!box) return;
  const notice = supporterStatusNotice(lastSupporterDecision);
  if (!notice) {
    box.hidden = true;
    return;
  }
  const title = document.getElementById('mktDoneSupporterTitle');
  const text = document.getElementById('mktDoneSupporterText');
  const btn = document.getElementById('mktDoneSupporterBtn');
  if (title) title.textContent = notice.title;
  if (text) text.textContent = notice.text;
  if (btn) btn.onclick = openSupporterPage;
  box.classList.toggle('is-urgent', notice.tone === 'urgent');
  box.hidden = false;
}

/**
 * 関所の案内を、そのサービスのレポートに本当にある章の言葉で埋める(ギフトの呼び方はサービスごと)。
 * @param {string} lid
 */
async function paintLockPitch(lid) {
  /** @type {string} */
  let platformId = '';
  try {
    const key = watchSnapshotStorageKey(lid);
    const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get(key));
    platformId = String(bag?.[key]?.platform || '').trim();
  } catch {
    platformId = '';
  }
  // 疑似 lv(YouTube・Twitch など)でスナップショットが無いときは、記録の行のサービスで決める。
  //   ニコ生に倒すと、ギフトの章が無い ABEMA でも「ギフトの記録」を並べていた(レポートに無い章を案内しない)。
  if (!platformId && isYtPseudoLvShape(lid)) {
    try {
      // 録画(ツイキャス等)は動画のカードにサービスがある。ライブは記録の行から。どちらも無ければ YouTube。
      const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get([KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD]));
      const wrap = videoCardForMarketingId([bag?.[KEY_VOD_VIDEO_WATCH_CARD], bag?.[KEY_YT_VIDEO_WATCH_CARD]], lid);
      platformId = String((wrap && videoCardExportSnapshot(wrap)?.platform) || '').trim()
        || platformIdFromExportRows(await readStoredExportComments(lid))
        || 'youtube';
    } catch {
      platformId = 'youtube';
    }
  }
  if (!platformId && isBroadcastId(lid)) platformId = 'niconico'; // ch(チャンネル放送)もニコ生
  const pitch = supporterLockPitch(platformId);
  const title = document.getElementById('mktLockTitle');
  const text = document.getElementById('mktLockText');
  const list = document.getElementById('mktLockList');
  const price = document.getElementById('mktLockPrice');
  if (title) title.textContent = pitch.title;
  if (text) text.textContent = pitch.lead;
  if (list) {
    list.replaceChildren(
      ...pitch.items.map((t) => {
        const li = document.createElement('li');
        li.textContent = t;
        return li;
      })
    );
    list.hidden = false;
  }
  if (price) price.textContent = `${pitch.price}\n${pitch.free}`;
}

/** @param {string} lid */
function showLockStage(lid) {
  stopWaitCharCycle();
  document.title = marketingExportTabTitle('lock');
  const wait = document.getElementById('mktWaitStage');
  const lock = document.getElementById('mktLockStage');
  const msg = document.getElementById('mktLockMsg');
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('mktLockCodeInput'));
  if (wait) wait.style.display = 'none';
  const join = document.getElementById('mktLockJoinBtn');
  if (join) join.onclick = openSupporterPage;
  void paintLockPitch(lid);
  const codeBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById('mktLockCodeBtn'));
  if (codeBtn) {
    codeBtn.onclick = async () => {
      // 確かめている間は二度押しを止め、進んでいることを見せる(サーバーの返事に数秒かかることがある)。
      if (codeBtn.disabled) return;
      codeBtn.disabled = true;
      if (msg) msg.textContent = 'コードを確かめています…';
      /** @type {string} */
      let r = await saveSupporterCode({ storage: chrome.storage.local, code: input?.value || '' }).catch(() => 'offline');
      // 確かめられないときは開ける側(払った人を通信の不調で締め出さない・期限は supporterAccess の7日)。
      if (r === 'offline' && (await passSupporterGate())) r = 'offline_open';
      codeBtn.disabled = false;
      if (msg) msg.textContent = SUPPORTER_CODE_MESSAGES[/** @type {keyof typeof SUPPORTER_CODE_MESSAGES} */ (r)] || '';
      if (r === 'ok' || r === 'offline_open') {
        lock?.classList.remove('is-visible');
        if (wait) wait.style.display = 'flex';
        document.title = marketingExportTabTitle('wait');
        startWaitCharCycle();
        void runExport(lid);
      }
    };
  }
  if (lock) lock.classList.add('is-visible');
}

// ── stage 4: メイン処理(既存パイプラインを呼び出し順序・引数不変で実行) ──

/**
 * 保存済みの人数の標本と、その配信の終わった時刻を読む。通信はしない。配信要約の全件も読まない。
 * 小さい鍵の読みは時間で空にしない（保存済みなら書き出しに出す）。
 * 鍵が空のとき、または疑似 lv(終わった時刻は配信要約にある)のとき、サービスワーカーのメモリに聞く。
 * 終わった時刻は読む側の判定(終わって10分を過ぎた人数は増えた人数に使わない)に渡す。保存は書き換えない。
 * @param {string} lid
 * @param {Record<string, any> | null | undefined} snapshot
 * @returns {Promise<{ samples: unknown[], endedAtMs: number | null, failed?: boolean }>}
 */
async function followerSamplesForExport(lid, snapshot) {
  let failed = false;
  /** @type {Record<string, unknown> | null} */
  let bag = null;
  try {
    bag = /** @type {Record<string, unknown>} */ (await chrome.storage.local.get(followerSamplesStorageKey(lid)));
  } catch {
    bag = null;
    failed = true;
  }
  const stored = readStoredFollowerSamples(lid, snapshot, bag);
  /** @type {{ samples?: unknown, endedAt?: unknown } | null} */
  let fromWorker = null;
  if (!stored.length || isYtPseudoLvShape(lid)) {
    try {
      fromWorker = await withTimeout(
        chrome.runtime.sendMessage({ type: 'YT_GET_FOLLOWER_SAMPLES', liveId: lid }),
        2500,
        'follower_samples_timeout'
      );
    } catch {
      fromWorker = null;
      failed = true;
    }
  }
  const workerSamples = Array.isArray(fromWorker?.samples) ? /** @type {unknown[]} */ (fromWorker.samples) : [];
  return {
    samples: stored.length ? stored : workerSamples,
    endedAtMs: followerEndedAtForExport(lid, snapshot, fromWorker?.endedAt),
    failed,
  };
}


/**
 * 書き出し時に、開いている YouTube 動画タブの DOM を一度だけ読む（チップ・コメントスレッド）。
 * 新しい通信・Observer・タイマーは使わない。失敗しても報告は出す。
 * @param {WatchMetaSnapshot|null} snapshot
 */
function videoIdFromWatchSnapshot(snapshot) {
  const thumb = String(snapshot?.thumbnailUrl || snapshot?.platformFacts?.videoId || '');
  const m = thumb.match(/\/vi\/([A-Za-z0-9_-]{11})\//);
  if (m) return m[1];
  const id = String(snapshot?.platformFacts?.videoId || snapshot?.videoId || '').trim();
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
}

/** @param {WatchMetaSnapshot|null} snapshot @param {string} [liveId] */
async function readYoutubePageExportSnapshot(snapshot, liveId) {
  /** @type {{ relatedChip: object | null, commentThreads: object[], videoId: string }} */
  const empty = { relatedChip: null, commentThreads: [], videoId: '' };
  const platform = String(snapshot?.platform || '');
  if (platform && platform !== 'youtube') return empty;
  if (!platform && liveId && !isYtPseudoLvShape(liveId)) return empty;
  if (typeof chrome === 'undefined' || !chrome.tabs || typeof chrome.tabs.query !== 'function') return empty;
  const videoId = videoIdFromWatchSnapshot(snapshot);
  const operatorChannelId = String(snapshot?.broadcasterPageUrl || '').match(/\/channel\/(UC[A-Za-z0-9_-]{22})/)?.[1] || '';
  try {
    const tabs = await chrome.tabs.query({
      url: ['*://www.youtube.com/*', '*://youtube.com/*', '*://m.youtube.com/*'],
    });
    // 同じ videoId のタブだけ読む。ID が無いときは、ただ一つ開いている視聴タブでも拾わない。
    if (!videoId) return empty;
    let match = (tabs || []).find((t) => youtubeTabMatchesVideo(t.url, videoId));
    if (!match || match.id == null) return empty;
    try {
      const fresh = await chrome.tabs.get(match.id);
      if (!youtubeTabMatchesVideo(fresh?.url, videoId)) return empty;
      match = fresh && fresh.id != null ? fresh : match;
    } catch {
      if (!youtubeTabMatchesVideo(match.url, videoId)) return empty;
    }
    const res = await withTimeout(
      chrome.tabs.sendMessage(match.id, {
        type: 'YT_READ_PAGE_EXPORT_SNAPSHOT',
        videoId,
        operatorChannelId,
        operatorChannelName: String(snapshot?.broadcasterName || ''),
        operatorHandle: '',
      }),
      2500,
      'yt_page_export_snapshot_timeout'
    );
    if (!res || res.ok !== true) return empty;
    return {
      relatedChip: res.relatedChip && typeof res.relatedChip === 'object' ? res.relatedChip : null,
      commentThreads: Array.isArray(res.commentThreads) ? res.commentThreads : [],
      videoId,
    };
  } catch {
    return empty;
  }
}

/**
 * v0.1.2310: 動画・録画は、記録の箱に控えた全部のコメント(最大 20,000 件・videoCommentArchive.js)を background から読む。
 *   動画の ID でないとき・控えが無いときは [](カードの行で作る)。読めなかったときは null(直近だけのレポートを黙って作らない)。
 * @param {string} lid
 * @returns {Promise<import('../lib/commentRecord.js').StoredComment[] | null>}
 */
async function readArchivedVideoExportComments(lid) {
  if (!videoArchiveKey(lid) || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return [];
  try {
    const res = /** @type {{ ok?: boolean, items?: unknown }} */ (await withTimeout(
      // 名前は YT_ で始める: yt-marketing-export.html の仕切り(ytMergedIsolation)は NLS_ の頼みを捨てる
      chrome.runtime.sendMessage({ type: 'YT_VIDEO_COMMENT_ARCHIVE_GET', liveId: lid }),
      60_000, // 遅い PC で長い録画を読んでいる最中は数秒待つ
      'video_archive_timeout'
    ));
    if (!res?.ok || !Array.isArray(res.items)) return null;
    return res.items.length ? /** @type {any} */ (await exportCommentsFromStoredRows(res.items, lid)) : [];
  } catch {
    return null;
  }
}

/** @param {string} lid @param {boolean} [readPartOnly] 全部のコメントを読めなかったあと、読めた分だけで作る */
async function runExport(lid, readPartOnly = false) {
  if (!lid) {
    showErrorStage('どの配信のレポートか分かりません。\n配信ページを開いて、拡張のポップアップからレポートを開いてください。');
    return;
  }
  if (!(await passSupporterGate())) {
    showLockStage(lid);
    return;
  }

  try {
    const identiconEnabledBag = await chrome.storage.local.get(KEY_ANONYMOUS_IDENTICON_ENABLED);
    if (identiconEnabledBag && KEY_ANONYMOUS_IDENTICON_ENABLED in identiconEnabledBag) {
      anonymousIdenticonRuntimeEnabled = identiconEnabledBag[KEY_ANONYMOUS_IDENTICON_ENABLED] !== false;
    }
  } catch {
    /* 既定 true のまま */
  }

  const snapKey = watchSnapshotStorageKey(lid);
  /** @type {WatchMetaSnapshot|null} */
  let snapshot = null;
  try {
    const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get(snapKey));
    snapshot = bag?.[snapKey] || null;
  } catch {
    snapshot = null;
  }
  // v0.1.2288 / v0.1.2291: 動画・録画のページ(ニコ動の sm/so/nm・ツイキャスなどの録画の仮の lv)は、watch のスナップショットも
  //   記録の行も無い。横の欄が保存した動画のカード(nls_nico_video_watch_card_v1 / nls_vod_video_watch_card_v1)のうち、
  //   この ID で開くものから、公式の数とコメントの行を作る(videoCardMarketingSource.js)。関所はこの前で済んでいる。
  /** @type {any} */
  let videoCardWrap = null;
  if (isNicoVideoMarketingId(lid) || isYtPseudoLvShape(lid)) {
    try {
      const bag = /** @type {Record<string, any>} */ (await chrome.storage.local.get([KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD]));
      videoCardWrap = await videoCardForExport([bag?.[KEY_NICO_VIDEO_WATCH_CARD], bag?.[KEY_VOD_VIDEO_WATCH_CARD], bag?.[KEY_YT_VIDEO_WATCH_CARD]], lid);
    } catch {
      videoCardWrap = null;
    }
    if (videoCardWrap && !snapshot) snapshot = /** @type {WatchMetaSnapshot|null} */ (/** @type {unknown} */ (videoCardExportSnapshot(videoCardWrap)));
  }
  // 2026-12-17: 動画・録画のレポートの配信者・題・登録者数は、横の欄と同じ動画のカードにそろえる(alignVideoReportWithCard)。
  //   watch のスナップショットがあると、カードの頭(表示名・チャンネルの住所・アイコン)がレポートに届いていなかった。
  const videoAlign = alignVideoReportWithCard(snapshot, videoCardWrap);
  if (videoAlign.isVideo) snapshot = /** @type {WatchMetaSnapshot|null} */ (videoAlign.snapshot);

  // 人数の標本と終わった時刻は、ほかの読み込みと並べて先に聞いておく(裏方への問い合わせで書き出しを待たせない)
  const followerRead = reportPartsFor(lid, { snapshot, isVideo: videoAlign.isVideo }).follower
    ? followerSamplesForExport(lid, snapshot)
    : Promise.resolve({ samples: [], endedAtMs: null, failed: false });
  const mktProf = createExportStageProfiler();
  setWaitStageText('分析中… (1/3) データ取得', 10);
  try {
    await yieldToBrowserPaint();
    const gKey = giftUsersStorageKey(lid);
    const gArchKey = giftUsersArchiveKey(lid); // 2,000 人からあふれた古い人の置き場
    const giftEventsKey = `nls_gift_events_${lid}`;
    const giftEventsArchKey = giftEventsArchiveKey(lid); // 500 件からあふれた古い分の置き場
    const giftThrowsKey = giftHistoryThrowsStorageKey(lid);
    const giftSubKey = giftSubAppHistoryStorageKey(lid);
    // v0.1.1673: 広告の「気づいた時刻」(拡張が配信中に記録・読むだけ。無ければレポートに章が出ないだけ)。
    const adObsKey = adObservationStorageKey(lid);
    // 話した内容(「話した内容を文字にする」を使った配信だけ。無ければ章が出ないだけ)
    const speechKey = speechStorageKey(lid);
    // ギフトの鍵はコメントと別の待ち。こちらが遅くても、コメントが読めていれば報告は出す。
    // 人数の取得はこの待ちに入れない（followerSamplesForExport が短い時間で空に戻す）。
    // 疑似 lv（Twitch など）は、視聴タブが開いていても画面用の組み立てを待たない。
    // その組み立てはコメントが多いと30秒の打ち切りに届かず、報告ごと消える。
    // 保存層の行をそのまま写す。登録が無い・空でない失敗のときだけ、従来の30秒読みに戻す。
    let commentsRaw = null;
    if (isYtPseudoLvShape(lid)) {
      const stored = await readStoredExportComments(lid);
      if (Array.isArray(stored)) commentsRaw = stored;
    }
    // 記録の行が無い動画・録画は、動画のカードの行(30秒の読み直しを待たない)
    if (videoCardWrap && (!Array.isArray(commentsRaw) || commentsRaw.length === 0)) {
      const fromCard = videoCardExportComments(videoCardWrap, lid);
      if (fromCard.length) commentsRaw = fromCard;
    }
    // v0.1.2310: 動画・録画は、控えた全部のコメントを足す(カードの行は 200 件まで)。同じコメントは1つ
    const archivedVideoComments = readPartOnly ? [] : await readArchivedVideoExportComments(lid);
    const readCount = Array.isArray(commentsRaw) ? commentsRaw.length : 0;
    if (!archivedVideoComments && (videoAlign.isVideo || videoCardWrap || !readCount)) {
      showErrorStage(
        `コメントを最後まで読めませんでした。\n「もう一度実行」を押すと読み直します。${readCount ? `\n今読めているのは ${readCount}件です。` : ''}`,
        true,
        readCount > 0
      );
      return;
    }
    if (archivedVideoComments?.length) {
      commentsRaw = mergeArchivedExportComments(Array.isArray(commentsRaw) ? commentsRaw : [], archivedVideoComments);
    }
    if (!Array.isArray(commentsRaw)) {
      commentsRaw = await withTimeout(
        resolveCommentsForHtmlExport(lid),
        30_000,
        'marketing_storage_timeout'
      );
    }
    /** 読めなかった・時間内に作れなかった部分(完了の画面で知らせる) */
    const missingParts = [];
    /** @type {ReportReadFailures} */
    const readFailures = { officialEvent: false, profile: false, follower: false };
    const reportParts = reportPartsFor(lid, { snapshot, isVideo: videoAlign.isVideo });
    const reportDeps = buildHtmlReportDeps(snapshot, readFailures, videoAlign.isVideo);
    /** @type {Record<string, any>} */
    let data = {};
    try {
      data = /** @type {Record<string, any>} */ (
        await withTimeout(
          chrome.storage.local.get([gKey, gArchKey, giftEventsKey, giftEventsArchKey, giftThrowsKey, giftSubKey, adObsKey, speechKey, ...INFLUENCE_CACHE_KEYS]),
          4_000,
          'gift_storage_timeout'
        )
      );
    } catch {
      data = {};
      missingParts.push('ギフト・広告・発言・影響力');
    }
    let comments = /** @type {import('../lib/commentRecord.js').StoredComment[]} */ (
      Array.isArray(commentsRaw) ? commentsRaw : []
    );
    const pageExportSnap = await readYoutubePageExportSnapshot(snapshot, lid);
    if (pageExportSnap.commentThreads.length) {
      comments = mergeYtThreadsOntoComments(comments, pageExportSnap.commentThreads, lid);
    }
    const isPseudoLv = isYtPseudoLvShape(lid);
    const sameSenderIds = (/** @type {any[]} */ rows) => (isPseudoLv ? alignGiftSenderIds(/** @type {any[]} */ (comments), rows) : rows);
    const giftUsersForMarketing = sameSenderIds(readFullStoredGiftUsers(data[gKey], data[gArchKey]));
    const giftEventsForMarketing = sameSenderIds(readFullStoredGiftEvents(data[giftEventsKey], data[giftEventsArchKey]));
    const giftHistoryThrowsForMarketing = sameSenderIds(Array.isArray(data[giftThrowsKey]) ? data[giftThrowsKey] : []);
    const giftSubAppHistoryStored =
      data[giftSubKey] && typeof data[giftSubKey] === 'object' ? data[giftSubKey] : null;
    const giftSubAppHistoryRaw = isPseudoLv && Array.isArray(giftSubAppHistoryStored?.history)
      ? { ...giftSubAppHistoryStored, history: sameSenderIds(giftSubAppHistoryStored.history) }
      : giftSubAppHistoryStored;

    if (comments.length === 0) {
      showErrorStage('コメントが0件です。\nこのタブは閉じて大丈夫です。');
      return;
    }
    mktProf.mark('read');
    const heavyMkt = comments.length > HTML_REPORT_HEAVY_COMMENT_THRESHOLD;
    const reportBroadcasterUid = broadcasterUserIdForRows(snapshot, comments); // ポップアップ・HTML レポートと同じ配信者の決め方(YouTube は行の印も見る)
    // スナップショットが無い(配信中に横の欄を開かなかった)ときは、記録の行のサービスで決める(Twitch 等を YouTube の言葉で出さない)
    const platformHint = String(snapshot?.platform || (isYtPseudoLvShape(lid) ? platformIdFromExportRows(comments) || 'youtube' : '')).trim();
    const marketingView = marketingViewFor(platformHint || undefined);
    const pageCountRaw = Number(snapshot?.slotViewCount ?? snapshot?.platformFacts?.viewCount ?? snapshot?.platformFacts?.official?.totalViews);
    const marketingPageCount = marketingView && pageCountRaw > 0 && pageCountRaw <= 50_000_000 ? Math.floor(pageCountRaw) : undefined;
    const facts = snapshot?.platformFacts;
    const loadedFromPage = pageExportSnap.commentThreads.length > 0 ? pageExportSnap.commentThreads.length : undefined;
    const marketingPageFacts = (marketingView && facts && typeof facts === 'object') || loadedFromPage
      ? {
          ...(facts && typeof facts === 'object'
            ? {
                official: facts.official,
                commentCount: facts.commentCount,
                ...(facts.contentKind ? { contentKind: facts.contentKind } : {}),
                ...(facts.viewCount != null ? { viewCount: facts.viewCount } : {}),
              }
            : {}),
          ...(loadedFromPage ? { loadedCommentCount: loadedFromPage } : {}),
        }
      : null;
    // v0.1.2287: 動画・録画のときだけ、ページの公式の数(高評価・ハイプ・マイリスト・ギフト・シェア・サポーター 等)を
    //   捨てずに動画の章(marketingVideoChapter.js)へ渡す。ライブでは null(ライブのマーケHTML は変えない)。
    /** @type {any} */
    const videoReportForMkt = facts && typeof facts === 'object' && isVideoReportKind(facts.contentKind)
      ? {
        platformId: platformHint || String(/** @type {{ platform?: string }} */ (facts).platform || '').trim() || 'niconico',
        contentKind: String(facts.contentKind),
        facts: { ...facts },
        // v0.1.2309: 動画の頭と関連動画(動画のカードから・ライブでは無い)
        title: String(/** @type {any} */ (snapshot)?.title || ''),
        head: /** @type {any} */ (snapshot)?.videoHead || null,
        related: /** @type {any} */ (snapshot)?.relatedVideos || null,
        ownerName: String(snapshot?.broadcasterName || ''),
        ownerId: String(snapshot?.broadcasterUserId || ''),
      }
      : null;
    if (videoReportForMkt && videoReportForMkt.platformId === 'instagram') {
      const influenceCache = influenceMapFromBag(data);
      videoReportForMkt.instagrammer = await loadInstagrammerProfileForExport(videoCardWrap, lid, { influenceCache });
      // 共有のスロットは記録を止めていた間にも書かれるので、比較は記録の箱に保存した投稿だけを使う。
      try {
        const saved = await listSavedVideoCards();
        videoReportForMkt.instagrammerCompare = saved.status === 'ok'
          ? instagrammerCompareData(saved.cards, { influenceCache, unreadable: saved.unreadable })
          : instagrammerCompareData(null);
      } catch {
        videoReportForMkt.instagrammerCompare = instagrammerCompareData(null);
      }
    }
    setWaitStageText('分析中… (2/3) 集計・画像準備', 35);
    await yieldToBrowserPaint();
    const kind = /** @type {{contentKind?: string}|undefined} */ (facts)?.contentKind;
    const contentKind = kind === 'live_replay' || kind === 'live' || (!marketingView && isBroadcastId(lid) && !isYtPseudoLvShape(lid))
      ? 'live' : kind;
    // vpos は vposBaseTime から数える。配信開始から数えるための基準(公式番組は開場が開始より前・lib/vposBase.js)
    const reportProgramStartAtMs = Number(snapshot?.programStartAtMs || snapshot?.startAtMs) || undefined;
    const reportVposBaseAtMs = Number(snapshot?.vposBaseAtMs) || undefined;
    const report = aggregateMarketingReport(comments, lid, { broadcasterUserId: reportBroadcasterUid, contentKind, vposBaseAtMs: reportVposBaseAtMs, programBeginAtMs: reportProgramStartAtMs });
    mktProf.mark('aggregate');

    // v0.1.1661: popup の「共有用に伏せる」設定を使う。別タブ化後は false 固定で、伏せたつもりのHTMLに実名・サムネURLが出ていた。
    //   読めないとき(storage エラー)は伏せる側に倒す(実名を出さない)。
    let maskShareLabels = true;
    try {
      const maskBag = await chrome.storage.local.get(KEY_MARKETING_EXPORT_MASK_LABELS);
      maskShareLabels = normalizeMarketingExportMaskLabels(maskBag?.[KEY_MARKETING_EXPORT_MASK_LABELS]);
    } catch {
      maskShareLabels = true;
      // 読めずに伏せたときは、コメント記録の章が入らない。意図して伏せたときとは違い、欠けとして知らせる
      missingParts.push('コメント記録（伏せる設定を読めなかったため）');
    }
    // 伏せるレポートには人の名前の表を出さない。数字の ID の人が2人いなければ(匿名だけの配信など)、重なりも出せない
    const followTasteEligible = !maskShareLabels && isBroadcastId(lid) && !isYtPseudoLvShape(lid) && (report.allNumericCommenters?.length ?? 0) >= 2;
    const fetchFollowingList = followTasteEligible && (await hasFollowTasteConsent());
    if (fetchFollowingList) setWaitStageText('コメントした人のフォロー先を調べています…（30秒ほど）', 45);

    /** 同じ配信者の配信だと確かめられた過去の配信(分からなければ undefined=「今回は見かけなかった人」を出さない)。 @type {string[] | undefined} */
    let pastSameBroadcasterLiveIds;
    /** 同じ配信者の、今の配信より前の配信(「前向きなコメント」の常連さんと比べ)。件数の多い配信でも読む。 @type {{ liveId: string, comments: import('../lib/commentRecord.js').StoredComment[] }[]} */
    let earlierBroadcasts = [];
    const [
      ,
      sessionSummaryRows,
      pastBroadcasts,
      bundleForMkt,
      yukkuriImageMapForMkt,
      eventRankingForMkt,
      kokenGiftResp,
      broadcasterProfileForMkt
    ] = await Promise.all([
      attachCommenterFollowToReport(report, lid, { cacheOnly: true, fetchFollowingList }, reportDeps),
      (async () => {
        try {
          const db = await openBroadcastSessionSummaryDb();
          return latestBroadcastSessionRows(await listBroadcastSessionSummaryForLive(db, lid, BROADCAST_SUMMARY_MAX_PER_LIVE), lid); // ch… は先週の番組の行を混ぜない(HTML レポート・popup と同じ)
        } catch {
          missingParts.push('配信のまとめ');
          return [];
        }
      })(),
      (async () => {
        try {
          const sumDb = await openBroadcastSessionSummaryDb();
          const pastLimit = heavyMkt ? CHEERS_COMPARE_PAST_MAX : 8;
          const currentMeta = marketingView ? ytLvMetaForLv(lid) : null;
          // ニコ生で配信者が分かるときは、多めに遡って同じ配信者の配信を探す(他の人の配信の常連を混ぜない)。
          //   選び方は HTML レポートの「きらめきの賞」と同じ正本(pastSameBroadcasterLiveIds.js)。
          //   チャンネル放送(userId が取れない)は配信者ページ(ch.nicovideo.jp/…)で同じチャンネルの番組を拾う。
          const nicoBroadcasterKey = { broadcasterUserId: reportBroadcasterUid, broadcasterPageUrl: snapshot?.broadcasterPageUrl };
          const nicoByBroadcaster = !marketingView && hasBroadcasterKey(nicoBroadcasterKey);
          /** @type {string[]} */
          let sameLiveIds = [];
          /** @type {string[]} */
          let scannedLiveIds = [];
          if (nicoByBroadcaster) {
            ({ scannedLiveIds, sameLiveIds } = await listPastSameBroadcasterLiveIds(sumDb, {
              ...nicoBroadcasterKey,
              currentLiveId: lid,
              limit: PAST_SAME_BROADCASTER_SCAN_LIMIT,
            }));
          } else if (marketingView && currentMeta?.channelId) {
            // チャンネルの分からない記録に枠を取られないよう、同じチャンネルのものだけを先に探す
            sameLiveIds = await listRecentUniqueBroadcastLiveIds(sumDb, {
              limit: PAST_SAME_BROADCASTER_SCAN_LIMIT,
              excludeLiveId: lid,
              acceptLiveId: (id) => {
                const meta = ytLvMetaForLv(id);
                return meta?.platform === marketingView.id && meta.channelId === currentMeta.channelId;
              },
            });
          }
          sameLiveIds = await sortLiveIdsByFirstSeen(sumDb, sameLiveIds);
          earlierBroadcasts = await readEarlierBroadcasts(sameLiveIds, {
            beforeAtMs: startedAtOfComments(comments),
            limit: pastLimit,
            readComments: readAllCommentsForLive,
            currentLiveId: lid, // ch… は同じキーの前の週も番組ごとに比べる(今の番組は外す)
          });
          // 件数の多い配信では、ほかの章の突き合わせまでは広げない(重い)
          if (heavyMkt) return [];
          if (nicoByBroadcaster || (marketingView && currentMeta?.channelId)) {
            pastSameBroadcasterLiveIds = earlierBroadcasts.map((b) => b.liveId);
          }
          if (earlierBroadcasts.length) return earlierBroadcasts;
          // 前の配信が無ければ同じ配信者の別の配信、それも無ければ直近の配信で突き合わせる(他の人の配信は最後の手段)。
          let recentLiveIds = (sameLiveIds.length ? sameLiveIds : scannedLiveIds).slice(0, pastLimit);
          if (!nicoByBroadcaster && !sameLiveIds.length) {
            recentLiveIds = await listRecentUniqueBroadcastLiveIds(sumDb, {
              limit: pastLimit,
              excludeLiveId: lid,
              // ニコ生は絞らない。他サービスは、配信キーが分かって同じサービスのときだけ混ぜる。
              ...(marketingView
                ? {
                    acceptLiveId: (id) => {
                      const meta = ytLvMetaForLv(id);
                      if (!meta || meta.platform !== marketingView.id) return false;
                      if (currentMeta?.channelId && meta.channelId && currentMeta.channelId !== meta.channelId) return false;
                      return true;
                    },
                  }
                : {}),
            });
          }
          if (!recentLiveIds.length) return [];
          const pastArrays = await Promise.all(recentLiveIds.map((id) => readAllCommentsForLive(id)));
          /** @type {{ liveId: string, comments: import('../lib/commentRecord.js').StoredComment[] }[]} */
          const out = [];
          for (let i = 0; i < recentLiveIds.length; i += 1) {
            const cs = /** @type {import('../lib/commentRecord.js').StoredComment[]} */ (
              Array.isArray(pastArrays[i]) ? pastArrays[i] : []
            );
            if (cs.length) out.push({ liveId: recentLiveIds[i], comments: cs });
          }
          return sortProgramsNewestFirst(splitPastBroadcastPrograms(out, lid)).slice(0, pastLimit); // ch… の何週分もを 1 つに混ぜず、始まった順に切る
        } catch {
          missingParts.push('過去の配信との比較');
          return [];
        }
      })(),
      reportDeps.readOfficialEventDomBundleFromStorage(lid),
      buildYukkuriImageDataUrlMap(),
      (async () => {
        try {
          const lidLc = String(lid || '').trim().toLowerCase();
          if (!reportParts.eventRanking) return null;
          const ek = eventScoreRankingStorageKey(lidLc);
          let readFailed = false;
          const bag = /** @type {Record<string, any>} */ (
            await chrome.storage.local.get(ek).catch(() => {
              readFailed = true;
              return {};
            })
          );
          if (readFailed) missingParts.push('イベント順位');
          return bag && bag[ek] ? buildEventRankingReportModel(bag[ek], { nowMs: Date.now() }) : null;
        } catch {
          missingParts.push('イベント順位');
          return null;
        }
      })(),
      (async () => {
        if (!reportParts.giftHistory) return null;
        try {
          const resp = await Promise.race([
            fetchKokenGiftHistoryViaExtension(lid),
            new Promise((_, reject) => {
              setTimeout(() => reject(new Error('koken_fetch_timeout')), 5000);
            })
          ]);
          if (!resp || resp.ok !== true) missingParts.push('ギフト履歴');
          return resp;
        } catch {
          missingParts.push('ギフト履歴');
          return null;
        }
      })(),
      reportDeps.resolveBroadcasterProfileModel(snapshot, lid)
    ]);
    mktProf.mark('parallel_io');

    const kokenPayload =
      kokenGiftResp?.ok && kokenGiftResp.json != null
        ? buildGiftSubAppPayloadFromKokenJson(kokenGiftResp.json, { now: Date.now(), liveId: lid })
        : null;
    const giftSubAppHistoryForMarketing = mergeGiftSubAppHistoryPayload(giftSubAppHistoryRaw, kokenPayload);

    setWaitStageText('分析中… (3/3) HTML生成', 75);
    await yieldToBrowserPaint();
    if (!maskShareLabels) for (const c of comments) noteFaceName(c.userId, c.nickname);
    // v0.1.1712〜: メディアキットを分析レポートの1章として同じ HTML に入れる(タブ・iframe は使わない)。失敗・打ち切りでも分析レポートは必ず出す(fail-soft)。
    //   応援者の名前は、分析レポートと同じ「共有用に伏せる」設定に従う。
    setWaitStageText('メディアキットをまとめています…', 85);
    const followerReadResult = await followerRead;
    readFailures.follower = Boolean(followerReadResult.failed);
    // 動画・録画の登録者数は、ページの公式の数(動画のカード→スナップショット)だけを使う。標本には別のチャンネルの数が混ざることがある。
    //   公式の数が無ければ出さない(標本で埋めない)。
    const followerSamples = videoAlign.isVideo
      ? (videoAlign.followerCount != null ? [{ at: FOLLOWER_AT_UNKNOWN, count: videoAlign.followerCount, rounded: false, source: 'page-count' }] : [])
      : followerReadResult.samples;
    const followerEndedAtMs = videoAlign.isVideo ? null : followerReadResult.endedAtMs;
    const videoPageKey = ytLvMetaForLv(lid)?.key || '';
    const reportPageKind = reportPageKindOf(marketingView ? marketingView.id : 'niconico', contentKind, videoPageKey);
    const hasMediaKit = !hiddenChaptersFor(reportPageKind).has('mkt-media-kit-section');
    let mediaKitHtml = '';
    try {
      const kit = hasMediaKit && await withTimeout(
        buildMediaKitDocument({
          storageGet: (keys) => chrome.storage.local.get(keys),
          readAllCommentsForLive,
          withTimeout,
          resolveProfileMap: async () => {
            const bag = await chrome.storage.local.get([...PROFILE_CACHE_KEYS]);
            return normalizeUserCommentProfileMap(profileRawFromBag(bag));
          },
          maskSupporters: maskShareLabels,
          omitVisitorTotal: marketingView ? marketingView.visitorCard !== true : false,
          // v0.1.1857: 記録は見た配信全部なので、この配信の配信者の配信だけで集計する(他の配信者の数字を混ぜない)。
          broadcasterUserId: reportBroadcasterUid || String(snapshot?.broadcasterUserId || '').trim(),
          currentLiveId: lid,
          followerSamples,
          followerEndedAtMs,
          platformId: marketingView ? marketingView.id : 'niconico'
        }),
        60_000,
        'media_kit_build_timeout'
      );
      mediaKitHtml = kit ? kit.html : '';
    } catch {
      mediaKitHtml = '';
      missingParts.push('メディアキット');
    }
    mktProf.mark('media_kit');
    // v0.1.1854: 旧「HTML」ボタンの中身(コメント全文・検索・CSV・ユーザー別など)も同じ HTML の1章に入れる(ボタンをマーケ1つにまとめる)。
    //   マーケ側にある章(来場・興味タグ・イベント順位・サムネ一覧・フォロー情報)は二重に出さない。失敗・打ち切りでも分析レポートは必ず出す(fail-soft)。
    //   「共有用に伏せる」のときは名前入りのコメント一覧になるので章ごと入れない。
    let htmlReportHtml = '';
    // コメント記録の章も、マーケの集計と同じ配信者を本人として外す(章ごとに配信者の決め方が違うと、同じファイルの中で人数が食い違う)
    const snapshotBroadcasterUid = String(snapshot?.broadcasterUserId || '').trim();
    const snapshotForHtmlReport =
      reportBroadcasterUid && reportBroadcasterUid !== snapshotBroadcasterUid
        ? { ...(snapshot && typeof snapshot === 'object' ? snapshot : {}), broadcasterUserId: reportBroadcasterUid }
        : snapshot;
    if (!maskShareLabels) {
      setWaitStageText('コメント記録をまとめています…', 90);
      try {
        htmlReportHtml = await withTimeout(
          buildHtmlReportDocument(
            comments,
            snapshotForHtmlReport,
            '',
            lid,
            `https://live.nicovideo.jp/watch/${lid}`,
            null,
            { ...buildHtmlReportDeps(snapshotForHtmlReport, readFailures, videoAlign.isVideo), watchSnapshotStorageKey, embedForMarketing: true, videoPageKey }
          ),
          resolveHtmlReportBuildTimeoutMs(comments.length),
          'html_report_build_timeout'
        );
      } catch {
        htmlReportHtml = '';
        missingParts.push('コメント記録');
      }
    }
    mktProf.mark('html_report');
    const liveIcons = await readLiveIconMap();
    // 遅い PC で何秒も固まらないよう、分析の章ごとに手を返しながら作る(中身は同期版と同じ)。
    const html = await buildMarketingDashboardHtmlAsync(report, {
      mediaKitHtml,
      htmlReportHtml,
      videoPageKey,
      ...(marketingView ? { platform: marketingView.id, pageCount: marketingPageCount, pageFacts: marketingPageFacts } : (marketingPageFacts ? { pageFacts: marketingPageFacts } : {})),
      programStartAtMs: reportProgramStartAtMs,
      vposBaseAtMs: reportVposBaseAtMs,
      ...(videoReportForMkt ? { videoReport: videoReportForMkt } : {}),
      followerSamples,
      followerEndedAtMs,
      influenceCache: influenceMapFromBag(data),
      maskShareLabels: maskShareLabels,
      anonymousIdenticonResolver: getCachedAnonymousIdenticonDataUrl,
      liveIcons,
      broadcasterUserId: reportBroadcasterUid,
      sessionSummaryRows,
      // v0.1.1708: 分析の入力は全件(旧: heavy のとき2,500件の均等サンプル=速度・沈黙・笑い・疲労・離脱・出席などが無注記で縮んだ)。
      commentsForAnalytics: comments,
      pastBroadcasts,
      ...(pastSameBroadcasterLiveIds ? { pastSameBroadcasterLiveIds } : {}),
      earlierBroadcasts,
      giftUsers: giftUsersForMarketing,
      giftEvents: giftEventsForMarketing,
      giftHistoryThrows: giftHistoryThrowsForMarketing,
      giftSubAppHistory: giftSubAppHistoryForMarketing,
      adObservations: data[adObsKey],
      speechLog: data[speechKey],
      officialEventDomBundle: bundleForMkt,
      officialPointsSnapshot: snapshot, // 広告pt・ギフトpt を横の欄と同じ決まりで(watch の値→NDGR)
      broadcastTitle: String(snapshot?.broadcastTitle || snapshot?.title || ''),
      broadcasterName: String(snapshot?.broadcasterName || ''),
      broadcasterProfile: broadcasterProfileForMkt,
      noopenerLinks: Array.isArray(snapshot?.noopenerLinks) ? snapshot.noopenerLinks : [],
      recordedCommentCount: Array.isArray(comments) ? comments.length : 0,
      streamAgeMin: typeof snapshot?.streamAgeMin === 'number' ? snapshot.streamAgeMin : undefined,
      yukkuriImageDataUrlMap: yukkuriImageMapForMkt,
      eventRanking: eventRankingForMkt,
      contentKind: String(snapshot?.platformFacts?.contentKind || (pageExportSnap.commentThreads.length ? 'video' : '')),
      relatedChip: pageExportSnap.relatedChip,
      videoThreads: pageExportSnap.commentThreads,
      watchId: String(pageExportSnap.videoId || videoIdFromWatchSnapshot(snapshot) || ''),
      slimForHeavyExport: heavyMkt
    });
    mktProf.mark('build_html');

    const mktFilename = buildMarketingReportDownloadFilename(lid, { comments, snapshot, streamKey: ytLvMetaForLv(lid)?.key || videoCardKey(videoCardWrap) });
    setWaitStageText(`DL開始: ${mktFilename}`, 95);
    // 仕上げ(画像の埋め込み)とファイル作り(YouTube などは言葉の直しもここで走る)を別の固まりにする。
    await yieldBetweenMarketingSteps();
    // アイコンの無い人の顔を、横の欄・会場と同じ絵にする
    const smallFaces = createSmallFaceClient({ send: (msg) => chrome.runtime.sendMessage(msg) });
    const htmlWithFaces = await swapFacesInHtml(html, identiconKeysByUrl(), smallFaces.request);
    await downloadBlobViaChromeDownloads(new Blob([htmlWithFaces], { type: 'text/html;charset=utf-8' }), mktFilename);
    mktProf.mark('download');
    if (lastSupporterDecision && lastSupporterDecision.reason !== 'dev_build') {
      try {
        lastSupporterDecision.firstSeenAtMs = await startSupporterTrial(chrome.storage.local);
      } catch {
        /* 保存できなくてもレポートはできている */
      }
    }
    const mktDone = mktProf.finish('マーケ');
    logExportStageProfileIfEnabled('マーケ', mktDone.rows);

    // storage 書き戻しは DL 開始後に best-effort(DL 待ちを増やさない)。
    void (async () => {
      try {
        /** @type {Record<string, unknown>} */
        const giftPersist = {};
        if (giftSubAppHistoryForMarketing && !isPseudoLv) giftPersist[giftSubKey] = giftSubAppHistoryForMarketing;
        if (kokenGiftResp?.ok && kokenGiftResp.json != null) {
          const throwsRows = normalizeKokenGiftHistoryResponse(kokenGiftResp.json, { now: Date.now() });
          if (Array.isArray(throwsRows) && throwsRows.length > 0) giftPersist[giftThrowsKey] = throwsRows;
        }
        if (Object.keys(giftPersist).length > 0) await setGiftRankingStorageIfConsented(giftPersist);
      } catch {
        /* best-effort */
      }
    })();

    playReportCompleteVoiceSequence();
    const noticeParts = collectMissingReportParts(missingParts, readFailures, {
      lid,
      snapshot,
      isVideo: Boolean(videoAlign.isVideo),
      followerSamples: followerReadResult.samples
    });
    showDoneStage(
      // v0.1.1668: 人数は userId のある人だけ(ID 空のコメントを別人として数えない)。
      `${mktFilename}\n${report.totalComments}件 / ${typeof report.identifiedUsers === 'number' ? report.identifiedUsers : report.uniqueUsers}人${readPartOnly ? '(読めた分だけ)' : ''}${noticeParts.length ? `\n一部（${noticeParts.join('・')}）を読み込めなかったか、時間内に作れませんでした。もう一度作ると入ることがあります。` : ''}\nダウンロードしたファイルを押すと、レポートが開きます。\nこのタブは閉じて大丈夫です。`,
      followTasteEligible,
      (report.followingListCoverage?.readable ?? 0) > 0,
      false,
      noticeParts.length > 0
    );
  } catch (e) {
    const msg = String(
      e && typeof e === 'object' && 'message' in e ? /** @type {{ message?: unknown }} */ (e).message : e || 'marketing_dl_error'
    );
    const shown = marketingExportErrorText(msg);
    showErrorStage(shown.text, shown.retry);
  }
}

// ── bootstrap ──

function bootstrap() {
  /** @type {any} */ (window).__NL_MKTEXPORT_BOOTED = true;
  // 作り終えたタブの再読み込み・復元では、もう一度ダウンロードしない(横の欄から押したときは印の無い URL で開く)
  if (new URL(location.href).searchParams.get(MARKETING_EXPORT_STATE_PARAM) === 'done') {
    const { text = '', offerFollowTaste = false, followTasteIncluded = false } = JSON.parse(sessionStorage.getItem(DONE_SESSION_KEY) || '{}');
    showDoneStage(text, offerFollowTaste, followTasteIncluded, true);
    return;
  }
  clearTabFinished();
  startWaitCharCycle();
  const skipBtn = document.getElementById('mktSkipBtn');
  if (skipBtn) skipBtn.hidden = true; // MVP: セクション演出はPR3で追加、今は待機演出のみのため非表示
  void runExport(liveIdFromUrl());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
