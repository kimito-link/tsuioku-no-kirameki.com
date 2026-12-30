// @ts-nocheck — popup-entry.js から切り出し。DOM/Chrome API/report型が広く any 相当(移設元と同方針)。
// htmlReportDocument.js
// HTMLレポート(振り返り用の保存HTML)組み立てクラスタ。
// popup-entry.js から src/extension/popup/report/ へ切り出し(v0.1.1057・max-linesラチェット対応)。
// 挙動同値・純粋な物理移動。closure依存(watchMetaCache.snapshot / INLINE_PASSIVE /
//   readAllCommentsForLive 等の共有ヘルパ)は deps 引数として注入する。

import { faceOnErrorScriptHtml } from '../../../lib/faceOnError.js';
import { isHttpOrHttpsUrl } from '../../../lib/supportGrowthTileSrc.js';
import { isBroadcastId } from '../../../lib/broadcastUrl.js';
import { formatDateTime } from '../../../lib/formatDateTime.js';
import {
  BROADCAST_SUMMARY_MAX_PER_LIVE,
  openBroadcastSessionSummaryDb,
  listBroadcastSessionSummaryForLive
} from '../../../lib/broadcastSessionSummaryDb.js';
import { latestBroadcastSessionRows } from '../../../lib/broadcastSessionRows.js';
import { hasBroadcasterKey, listPastSameBroadcasterLiveIds, readEarlierBroadcasts } from '../../../lib/pastSameBroadcasterLiveIds.js';
import {
  broadcasterNameCellHtml,
  buildBroadcasterProfileReportRowsHtml
} from '../../../lib/broadcasterProfileCard.js';
import {
  sectionInterestArrival,
  audienceParticipationLeadEmbeddedCss,
  buildAudienceParticipationLeadSectionHtml
} from '../../../lib/marketingChartsHtml.js';
import { buildEventRankingSectionHtml } from '../../../lib/eventRankingSectionHtml.js';
import { buildReportMemoPayload } from '../../../lib/supportGrowthInsights.js';
import { buildReportNextMemoSectionHtml } from '../../../lib/reportNextMemoSectionHtml.js';
import {
  buildReportLinkRows,
  buildReportMetaRows,
  buildReportScriptRows,
  buildReportNoopenerRows
} from '../../../lib/reportHeadInfoRowsHtml.js';
import {
  summarizeBroadcastTiming,
  summarizeCommentBodyStats,
  summarizeIdentifierStats
} from '../../../lib/broadcastReportSummary.js';
import { formatBroadcastDurationLabel } from '../../../lib/broadcastDurationLabel.js';
import { isViewerCommentRow } from '../../../lib/viewerCommentPace.js';
import {
  buildMangaBroadcastPanels,
  renderMangaBroadcastPanelsHtml,
  mangaBroadcastSummaryEmbeddedCss
} from '../../../lib/mangaBroadcastSummary.js';
import {
  buildHtmlReportConceptGuideCardHtml,
  buildHtmlReportSaveGuideCardHtml
} from '../../../lib/htmlReportConceptGuide.js';
import { excludeBroadcasterFromRankedRooms } from '../../../lib/excludeBroadcasterFromRankedRooms.js';
import { sanitizeRoomAvatarsForBroadcaster } from '../../../lib/sanitizeRoomAvatarsForBroadcaster.js';
import {
  aggregateCommentsByUser,
  displayUserLabel,
  UNKNOWN_USER_KEY
} from '../../../lib/userRooms.js';
import { buildUserProfileLinkedLabelHtml } from '../../../lib/userProfileLinkHtml.js';
import { buildExternalLinksSectionHtml } from '../../../lib/externalLinksSectionHtml.js';
import { resolveReportUserThumbSrc } from '../../../lib/reportUserThumb.js';
import { categorizeUsersForThumbGrid } from '../../../lib/userThumbGrid.js';
import { buildReportThumbedUsersSectionHtml } from '../../../lib/reportThumbedUsersSectionHtml.js';
import { isYtPseudoLvShape } from '../../../lib/youtube/ytPseudoLv.js';
import { pseudoLvReportWatchUrl } from '../../../lib/reportPseudoLvWatchUrl.js';
import { awardTextsForPage, creatorNounFor, reportPageKindOf, videoPageWordFor } from '../../../lib/platform/marketingPlatformPlan.js';
import { computeKiramekiAwards } from '../../../lib/kiramekiAwards.js';
import { buildKiramekiAwardsSectionHtml, KIRAMEKI_AWARDS_CSS } from '../../../lib/kiramekiAwardsSectionHtml.js';
import {
  collectKiramekiPastUserIds,
  kiramekiComparableUserKeys,
  resolveKiramekiReturningAndFirstTimeUserKeys
} from '../../../lib/resolveKiramekiReturningAndFirstTimeUserKeys.js';
import { buildReportUserRoomRows } from '../../../lib/reportUserRoomTableHtml.js';
import { aggregateMarketingReport } from '../../../lib/marketingAggregate.js';
import { analyzeAudienceEngagementGap } from '../../../lib/audienceEngagementGap.js';
import {
  resolveMarketingSupportParticipationCounts,
  supportParticipationPctAgainstVisitors
} from '../../../lib/marketingSupportParticipationCounts.js';
import { buildHtmlReportCommenterFollowBlock } from '../../../lib/htmlReportCommenterFollowSection.js';
import { buildReportSelfPostedRows } from '../../../lib/reportSelfPostedRowsHtml.js';
import { buildReportFriendlyMetaRows } from '../../../lib/reportFriendlyMetaRowsHtml.js';
import { buildReportCommentsCsv } from '../../../lib/reportCommentsCsv.js';
import { buildReportAllCommentsCsvJson } from '../../../lib/reportAllCommentsCsv.js';
import {
  buildReportCommentsTableSectionHtml,
  HTML_REPORT_AGGREGATE_ROOM_CAP,
  HTML_REPORT_HEAVY_COMMENT_THRESHOLD
} from '../../../lib/reportCommentsTableSection.js';
import { withReportMoneyText } from '../../../lib/reportMoneyText.js';
import { escapeHtml, escapeAttr } from '../../../lib/htmlEscape.js';
import { visibleCharLength } from '../../../lib/htmlText.js';
import {
  listYukkuriCharacterImagePaths,
  yukkuriBroadcastSummaryEmbeddedCss
} from '../../../lib/yukkuriBroadcastSummary.js';
import { MOOD_THERMO_FACES } from '../../../lib/atmosphereBalanceRender.js';
import { giftUsersKeysWithArchive, readFullStoredGiftUsersFromBag } from '../../../lib/giftUsersArchive.js';
import {
  normalizeCommenterFollowMap,
  normalizeCommenterFollowLiveSnapshot,
  applyFollowFieldsToUser,
  buildCommenterFollowLiveSnapshot,
  pickFollowUidsToFetch,
  commenterFollowEntryFromProfile,
  upsertCommenterFollowEntry,
  COMMENTER_FOLLOW_FETCH_BATCH
} from '../../../lib/commenterFollowCache.js';
import { buildPriorFollowEntries, pickPriorFollowLiveKeys } from '../../../lib/priorFollowEntries.js';
import { hasFollowTasteConsent } from '../../followTasteConsent.js';
import { createProfileCacheClient } from '../../../lib/profileCacheOwner.js';
import {
  normalizeFollowingListMap,
  pickFollowingListUidsToFetch,
  buildFollowingListEntryFromFetchResponse,
  upsertFollowingListEntry,
  summarizeFollowingListCoverage,
  COMMENTER_FOLLOWING_LIST_MAX_PER_LIVE
} from '../../../lib/commenterFollowingListCache.js';
import {
  normalizeNicoUserProfileResponse,
  NICO_USER_PROFILE_FETCH_MESSAGE_TYPE
} from '../../../lib/nicoUserProfileApi.js';
import { capFollowingListMap } from '../../../lib/commenterFollowingListCap.js';
import { NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE } from '../../../lib/nicoUserFollowingApi.js';
import { COMMON_FOLLOWEES_SHOWN, analyzeCommonFolloweesAmongCommenters } from '../../../lib/commenterFollowAnalytics.js';
import { giftThrowerSourcesFromBag, giftThrowerStorageKeys } from '../../../lib/giftThrowerSources.js';
import {
  aggregationBroadcasterUserId,
  excludeBroadcasterFromCommentEntries
} from '../../../lib/excludeBroadcasterFromCommentEntries.js';
import {
  KEY_COMMENTER_FOLLOW_CACHE,
  KEY_COMMENTER_FOLLOWING_LIST_CACHE,
  commenterFollowLiveStorageKey,
  watchSnapshotStorageKey
} from '../../../lib/storageKeys.js';

/** HTMLレポート用（保存ファイルに埋め込むため data URL 化する） */
const YUKKURI_REPORT_IMAGES = {
  link: 'images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.png',
  konta: 'images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.png',
  tanu: 'images/yukkuri-charactore-english/tanunee/tanuki-yukkuri-half-eyes-mouth-closed.png'
};

/** @param {ArrayBuffer} buffer */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  // 1 文字ずつ足すと画像1枚で数十万回の継ぎ足しになり、遅い PC で固まる。まとまりごとに文字へ変える(結果は同じ)。
  const CHUNK = 0x8000;
  /** @type {string[]} */
  const parts = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + CHUNK))));
  }
  return btoa(parts.join(''));
}

/** @param {string} relativePath extension ルートからのパス */
export async function fetchExtensionPngAsDataUrl(relativePath) {
  try {
    if (!chrome?.runtime?.getURL) return '';
    const url = chrome.runtime.getURL(relativePath);
    const res = await fetch(url);
    if (!res.ok) return '';
    const buf = await res.arrayBuffer();
    return `data:image/png;base64,${arrayBufferToBase64(buf)}`;
  } catch {
    return '';
  }
}

/**
 * ゆっくり解説用キャラ画像（24枚程度）を全部 data URL に焼く。HTML レポート /
 * マーケ分析がダウンロードされた後でも画像が表示されるようにするため。
 * 1 度しか呼ばれない想定だが、Promise はキャッシュして複数呼んでも軽い。
 * @returns {Promise<Record<string, string>>}
 */
let _yukkuriImageDataUrlMapPromise = null;
export async function buildYukkuriImageDataUrlMap() {
  if (_yukkuriImageDataUrlMapPromise) return _yukkuriImageDataUrlMapPromise;
  _yukkuriImageDataUrlMapPromise = (async () => {
    /** @type {Record<string, string>} */
    const out = {};
    const paths = [...listYukkuriCharacterImagePaths(), ...Object.values(MOOD_THERMO_FACES)];
    await Promise.all(
      paths.map(async (p) => {
        try {
          const dataUrl = await fetchExtensionPngAsDataUrl(p);
          if (dataUrl) out[p] = dataUrl;
        } catch {
          // no-op（取れない画像は path のまま fallback）
        }
      })
    );
    return out;
  })();
  return _yukkuriImageDataUrlMapPromise;
}

/**
 * @param {string} dataUrl
 * @param {string} fallbackClass
 * @param {string} fallbackChar
 */
export function yukkuriReportAvatarHtml(dataUrl, fallbackClass, fallbackChar) {
  if (dataUrl) {
    return `<img class="yukkuri-avatar-img" src="${escapeAttr(dataUrl)}" alt="" width="72" height="72" decoding="async" />`;
  }
  return `<div class="yukkuri-avatar ${fallbackClass}" aria-hidden="true">${escapeHtml(fallbackChar)}</div>`;
}

function isFriendlyHtmlReportMetaKey(key) {
  const k = String(key || '').toLowerCase().trim();
  if (
    k === 'description' ||
    k === 'keywords' ||
    k === 'og:title' ||
    k === 'og:description' ||
    k === 'og:image' ||
    k === 'og:url' ||
    k === 'og:site_name' ||
    k === 'og:type' ||
    k === 'twitter:title' ||
    k === 'twitter:description' ||
    k.startsWith('twitter:image')
  ) {
    return true;
  }
  return false;
}

/**
 * @param {{ key: string, value: string }[]|undefined} metas
 * @returns {{ friendly: { key: string, value: string }[], technical: { key: string, value: string }[] }}
 */
export function partitionMetasForHtmlReport(metas) {
  const all = Array.isArray(metas) ? metas : [];
  /** @type {{ key: string, value: string }[]} */
  const friendly = [];
  /** @type {{ key: string, value: string }[]} */
  const technical = [];
  for (const v of all) {
    if (!v || !String(v.key || '').trim()) continue;
    if (isFriendlyHtmlReportMetaKey(v.key)) friendly.push(v);
    else technical.push(v);
  }
  return { friendly, technical };
}

/**
 * v0.1.608 (OSINT Phase 1-C) の通常path。コメンターのフォロー/プロフィール情報を
 * バッチ取得してキャッシュへ upsert する(レポート生成用・②passiveでは呼ばない)。
 * @param {{ allNumericCommenters?: any[] }} report
 * @param {Record<string, any>} followMap
 * @param {{ inlinePassive: boolean }} deps
 * @returns {Promise<boolean>}
 */
async function backfillCommenterFollowProfilesForReport(report, followMap, deps) {
  if (deps.inlinePassive) return false; // 受動ビュー: 自動プロフィール fetch しない(操作起点 force… は生かす)
  const stats = (Array.isArray(report.allNumericCommenters) ? report.allNumericCommenters : [])
    .map((u) => String(u?.userId || '').trim())
    .filter((uid) => /^\d{1,18}$/.test(uid));
  if (!stats.length) return false;

  const toFetch = pickFollowUidsToFetch(stats, followMap, { limit: COMMENTER_FOLLOW_FETCH_BATCH });
  if (!toFetch.length) return false;

  /** @type {import('../../../lib/profileCacheOwner.js').FollowRow[]} */
  const got = [];
  for (const uid of toFetch) {
    const resp = await new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, uid }, (r) => {
          const le = chrome.runtime.lastError;
          if (le) return resolve(null);
          resolve(r);
        });
      } catch {
        resolve(null);
      }
    });
    if (!resp || resp.ok !== true || resp.json == null) continue;
    let profile = null;
    try {
      profile = normalizeNicoUserProfileResponse(resp.json);
    } catch {
      profile = null;
    }
    const entry = commenterFollowEntryFromProfile(profile, Date.now());
    if (entry && upsertCommenterFollowEntry(followMap, uid, entry)) got.push({ uid, entry });
    if (toFetch.indexOf(uid) < toFetch.length - 1) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  if (got.length) await createProfileCacheClient({ sendMessage: (m) => chrome.runtime.sendMessage(m) }).add({ follows: got });
  return got.length > 0;
}

/**
 * @param {string} liveId
 * @param {{ broadcasterUserId?: string }} report
 * @param {{ watchMetaSnapshot: any }} deps
 * @returns {Promise<string>}
 */
async function resolveBroadcasterUserIdForReport(liveId, report, deps) {
  const fromReport = String(report?.broadcasterUserId || '').trim();
  if (/^\d{1,18}$/.test(fromReport)) return fromReport;
  const fromWatch = String(deps.watchMetaSnapshot?.broadcasterUserId || '').trim();
  if (/^\d{1,18}$/.test(fromWatch)) return fromWatch;
  const lid = String(liveId || '').trim().toLowerCase();
  if (!isBroadcastId(lid)) return '';
  try {
    const bag = await chrome.storage.local.get(watchSnapshotStorageKey(lid)).catch(() => ({}));
    const snap = bag?.[watchSnapshotStorageKey(lid)];
    const fromSnap = String(snap?.broadcasterUserId || '').trim();
    if (/^\d{1,18}$/.test(fromSnap)) return fromSnap;
  } catch {
    /* best-effort */
  }
  return '';
}

/** 一覧を読む時間の合計と、名前を引く時間の合計。過ぎたら読めた分だけで出す(レポートを待たせない) */
const FOLLOWING_LISTS_BUDGET_MS = 30_000;
const FOLLOWEE_NAMES_BUDGET_MS = 8_000;
const FOLLOWING_FETCH_GAP_MS = 450;
/** 続けてこの回数読めなければ、断られているとみて止める(429 は1回で止める。403 は一覧を見せない人でも返るので数える) */
const FOLLOWING_FETCH_MAX_MISSES = 3;

/** service worker に頼む。waitMs を過ぎたら null @param {object} message @param {number} waitMs @returns {Promise<any>} */
function askServiceWorker(message, waitMs) {
  return Promise.race([
    chrome.runtime.sendMessage(message).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, waitMs, null))
  ]);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, FOLLOWING_FETCH_GAP_MS));

/**
 * コメントの多い人から順にフォロー一覧を読み、map に足して保存する。
 * @param {{ userId: string, commentCount: number }[]} stats
 * @param {Record<string, import('../../../lib/commenterFollowingListCache.js').CommenterFollowingListEntry>} map
 * @returns {Promise<boolean>} このあとも問い合わせを続けてよいか(やめた・断られたら false)
 */
async function readFollowingLists(stats, map) {
  const deadline = Date.now() + FOLLOWING_LISTS_BUDGET_MS;
  const uids = pickFollowingListUidsToFetch(stats, map, {
    limit: COMMENTER_FOLLOWING_LIST_MAX_PER_LIVE,
    maxRank: COMMENTER_FOLLOWING_LIST_MAX_PER_LIVE,
    forceRetryStatuses: ['error', 'login_required']
  });
  let misses = 0;
  let refused = false;
  for (const uid of uids) {
    const left = deadline - Date.now();
    if (left <= 0 || misses >= FOLLOWING_FETCH_MAX_MISSES) break;
    // 読んでいる間に、ほかのタブで「調べるのをやめる」が押されたら、そこで止める
    if (!(await hasFollowTasteConsent())) return false;
    const resp = await askServiceWorker({ type: NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE, uid }, left);
    if (resp?.status === 429) {
      refused = true;
      break;
    }
    misses = resp?.ok === true ? 0 : misses + 1;
    const entry = buildFollowingListEntryFromFetchResponse(resp, Date.now());
    if (entry) upsertFollowingListEntry(map, uid, entry);
    await pause();
  }
  if (!(await hasFollowTasteConsent())) return false;
  if (uids.length) await chrome.storage.local.set({ [KEY_COMMENTER_FOLLOWING_LIST_CACHE]: map }).catch(() => {});
  return !refused;
}

/**
 * 集計に出す人の名前とアイコン。引けなかった人は ID だけで出る。
 * @param {{ userId: string }[]} followees
 * @returns {Promise<Record<string, { nickname: string, avatarUrl: string }>>}
 */
async function readFolloweeProfiles(followees) {
  const deadline = Date.now() + FOLLOWEE_NAMES_BUDGET_MS;
  /** @type {Record<string, { nickname: string, avatarUrl: string }>} */
  const out = {};
  for (const { userId } of followees) {
    const left = deadline - Date.now();
    if (left <= 0 || !(await hasFollowTasteConsent())) break;
    // force: 10分の間引きに当たると、作り直したレポートで名前が消える
    const resp = await askServiceWorker({ type: NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, uid: userId, force: true }, left);
    const profile = resp?.ok === true ? normalizeNicoUserProfileResponse(resp.json) : null;
    if (profile?.userId === userId) {
      out[userId] = { nickname: profile.nickname || '', avatarUrl: profile.avatarUrl || '' };
    }
    await pause();
  }
  return out;
}

/**
 * フォロー一覧の控えをレポートに付ける。同意があるときだけ(fetchFollowingList)、足りない人の分を読みに行く。
 * @param {{ allNumericCommenters?: any[], commenterFollowDataset?: unknown, commenterFollowingListCache?: Record<string, unknown>, followingListCoverage?: unknown, broadcasterUserId?: string }} report
 * @param {string} liveId
 * @param {string} broadcasterUidHint
 * @param {{ fetchFollowingList?: boolean }} opts
 * @param {{ watchMetaSnapshot: any }} deps
 * @returns {Promise<void>}
 */
async function attachCommenterFollowingListToReport(
  report,
  liveId,
  broadcasterUidHint = '',
  opts = {},
  deps
) {
  try {
    if (!report) return;
    const lid = String(liveId || report.liveId || '').trim().toLowerCase();
    if (!isBroadcastId(lid)) return; // ch(チャンネル放送)のフォロー一覧も ch… のキーにある

    const bag = await chrome.storage.local
      .get([KEY_COMMENTER_FOLLOWING_LIST_CACHE, commenterFollowLiveStorageKey(lid)])
      .catch(() => ({}));
    const followingListMap = normalizeFollowingListMap(bag?.[KEY_COMMENTER_FOLLOWING_LIST_CACHE]);
    capFollowingListMap(followingListMap);
    const liveSnapshot =
      normalizeCommenterFollowLiveSnapshot(bag?.[commenterFollowLiveStorageKey(lid)]) ||
      (report.commenterFollowDataset
        ? normalizeCommenterFollowLiveSnapshot(report.commenterFollowDataset)
        : null);

    const broadcasterUid = String(
      broadcasterUidHint ||
        report.broadcasterUserId ||
        deps.watchMetaSnapshot?.broadcasterUserId ||
        ''
    ).trim();
    if (broadcasterUid && !report.broadcasterUserId) report.broadcasterUserId = broadcasterUid;

    /** @type {Map<string, import('../../../lib/commenterFollowCache.js').CommenterFollowRow>} */
    const rowByUid = new Map();
    if (liveSnapshot?.rows?.length) {
      for (const row of liveSnapshot.rows) rowByUid.set(row.userId, row);
    }

    const stats = (Array.isArray(report.allNumericCommenters) ? report.allNumericCommenters : [])
      .map((u) => ({
        userId: String(u?.userId || '').trim(),
        commentCount: Number(u?.count) || 0
      }))
      .filter((u) => /^\d{1,18}$/.test(u.userId))
      .sort((a, b) => b.commentCount - a.commentCount)
      .slice(0, COMMENTER_FOLLOWING_LIST_MAX_PER_LIVE);

    const candidateUids = stats.map((s) => s.userId);
    if (opts?.fetchFollowingList) {
      if (await readFollowingLists(stats, followingListMap)) {
        report.commonFolloweeProfiles = await readFolloweeProfiles(
          analyzeCommonFolloweesAmongCommenters(followingListMap, {
            topN: COMMON_FOLLOWEES_SHOWN,
            commenterUserIds: (report.allNumericCommenters || []).map((u) => String(u?.userId || '').trim()),
            excludeUserId: broadcasterUid
          })
        );
      }
      // 途中でやめた人のレポートには、読めた分も入れない
      if (!(await hasFollowTasteConsent())) {
        for (const uid of Object.keys(followingListMap)) delete followingListMap[uid];
        report.commonFolloweeProfiles = {};
      }
    }

    const baseRows = liveSnapshot?.rows?.length
      ? liveSnapshot.rows
      : stats.map((s) => ({
          userId: s.userId,
          commentCount: s.commentCount,
          nickname: ''
        }));
    // 誰が配信者をフォローしているかは、この行(配信ごとの控えとレポートの JSON に残る)に書かない
    const snapshot = buildCommenterFollowLiveSnapshot(lid, baseRows, Date.now());
    if (snapshot) {
      report.commenterFollowDataset = snapshot;
      await chrome.storage.local
        .set({ [commenterFollowLiveStorageKey(lid)]: snapshot })
        .catch(() => {});
    }

    // 同意がないときは、前に読んで残っている控えもレポートに入れない(同意の前の版で読んだ分が残っていることがある)
    // 読みに行く経路でも、読んだあと控えを保存する間に別のタブで同意が取り消されることがあるので、付ける直前に毎回確かめる
    if (!(await hasFollowTasteConsent())) {
      for (const uid of Object.keys(followingListMap)) delete followingListMap[uid];
      report.commonFolloweeProfiles = {};
    }
    report.commenterFollowingListCache = followingListMap;
    report.followingListCoverage = summarizeFollowingListCoverage(followingListMap, candidateUids);
  } catch {
    /* best-effort */
  }
}

/**
 * 前に見た配信の控えから、フォロー増減で比べる前の値を読む。読めなければ増減の章が出ないだけ。
 * @param {string} liveId
 * @param {(userId: string) => number} currentFetchedAt
 */
async function readPriorFollowEntries(liveId, currentFetchedAt) {
  try {
    const keys = pickPriorFollowLiveKeys(await chrome.storage.local.getKeys(), liveId);
    if (!keys.length) return {};
    const bag = /** @type {Record<string, unknown>} */ (await chrome.storage.local.get(keys));
    return buildPriorFollowEntries(keys.map((k) => normalizeCommenterFollowLiveSnapshot(bag[k])), currentFetchedAt);
  } catch {
    return {};
  }
}

/**
 * コメンターのフォロー/フォロワー横断キャッシュと配信別スナップショットを読み、
 * マーケ report の topUsers / allNumericCommenters へ後付けする。`commenterFollowDataset`
 * に全量行も載せ、JSON 埋め込み・全コメンター表の正本にする。
 * @param {{ topUsers?: any[], allNumericCommenters?: any[], commenterFollowDataset?: unknown }} report
 * @param {string} [liveId]
 * @param {{ cacheOnly?: boolean, fetchFollowingList?: boolean }} [opts]
 * @param {{ inlinePassive: boolean, watchMetaSnapshot: any }} deps
 * @returns {Promise<void>}
 */
export async function attachCommenterFollowToReport(report, liveId, opts = {}, deps) {
  const cacheOnly = Boolean(opts?.cacheOnly);
  try {
    if (!report) return;
    const lid = String(liveId || report.liveId || '').trim().toLowerCase();
    const keys = [KEY_COMMENTER_FOLLOW_CACHE];
    if (isBroadcastId(lid)) keys.push(commenterFollowLiveStorageKey(lid));
    const bag = await chrome.storage.local.get(keys).catch(() => ({}));
    const followMap = normalizeCommenterFollowMap(bag?.[KEY_COMMENTER_FOLLOW_CACHE]);
    if (!cacheOnly) {
      await backfillCommenterFollowProfilesForReport(report, followMap, deps);
    }
    const liveSnapshot = isBroadcastId(lid)
      ? normalizeCommenterFollowLiveSnapshot(bag?.[commenterFollowLiveStorageKey(lid)])
      : null;
    if (liveSnapshot) report.commenterFollowDataset = liveSnapshot;

    const broadcasterUid = await resolveBroadcasterUserIdForReport(lid, report, deps);
    if (broadcasterUid) report.broadcasterUserId = broadcasterUid;

    /** @type {Map<string, import('../../../lib/commenterFollowCache.js').CommenterFollowRow>} */
    const rowByUid = new Map();
    if (liveSnapshot?.rows?.length) {
      for (const row of liveSnapshot.rows) rowByUid.set(row.userId, row);
    }

    const mergeUser = (u) => {
      if (!u) return;
      const uid = String(u.userId || '').trim();
      if (!/^\d{1,18}$/.test(uid)) return;
      const row = rowByUid.get(uid);
      if (row) applyFollowFieldsToUser(u, row);
      applyFollowFieldsToUser(u, followMap[uid]);
    };

    for (const u of report.allNumericCommenters || []) mergeUser(u);
    for (const u of report.topUsers || []) mergeUser(u);

    report.commenterFollowPriorEntries = await readPriorFollowEntries(
      lid,
      (uid) => followMap[uid]?.fetchedAt ?? rowByUid.get(uid)?.followFetchedAt ?? 0
    );

    await attachCommenterFollowingListToReport(report, lid, broadcasterUid, {
      fetchFollowingList: Boolean(opts?.fetchFollowingList)
    }, deps);
  } catch {
    /* best-effort */
  }
}

/**
 * HTMLレポート(振り返り用の保存ファイル)を組み立てる純粋な文字列生成関数。
 * @param {import('../../../lib/aggregateCommentsByUser.js').PopupCommentEntry[]} comments
 * @param {any} snapshot
 * @param {string} snapshotError
 * @param {string} liveId
 * @param {string} watchUrl
 * @param {any} eventRankingModel
 * @param {{
 *   readOfficialEventDomBundleFromStorage: (liveId: string) => Promise<any>,
 *   resolveBroadcasterProfileModel: (snapshot: any, liveId: string) => Promise<any>,
 *   withTimeout: (p: Promise<any>, ms: number, label: string) => Promise<any>,
 *   readAllCommentsForLive: (liveId: string) => Promise<any[]>,
 *   yieldToBrowserPaint: () => Promise<void>,
 *   getCachedAnonymousIdenticonDataUrl: (userId: string) => string,
 *   watchMetaSnapshot: any,
 *   inlinePassive: boolean,
 *   embedForMarketing?: boolean,
 *   videoPageKey?: string,
 *   watchSnapshotStorageKey: (liveId: string) => string
 * }} deps
 * @returns {Promise<string>}
 */
export async function buildHtmlReportDocument(
  comments,
  snapshot,
  snapshotError,
  liveId,
  watchUrl,
  eventRankingModel,
  deps
) {
  // v0.1.1854: マーケ分析の1章として埋め込むとき(マーケ側にある章=来場・興味タグ・イベント順位・サムネ一覧・フォロー情報・保存の案内は出さない)。
  const embed = deps.embedForMarketing === true;
  const exportedAtIso = new Date().toISOString();
  const exportedAtJst = formatDateTime(Date.now());
  const safeLiveId = escapeHtml(liveId);
  // 疑似 lv(Twitch・YouTube など)は本当の配信のページだけ。分からなければ URL の行を出さない(ニコ生の作り物の住所を出さない)。
  const pseudoLvUrl = isYtPseudoLvShape(liveId);
  const pseudoWatchUrl = pseudoLvUrl ? pseudoLvReportWatchUrl(liveId, [snapshot?.url, watchUrl]) : '';
  const hideWatchUrl = pseudoLvUrl && !pseudoWatchUrl;
  const safeWatchUrl = escapeHtml(pseudoLvUrl ? pseudoWatchUrl : watchUrl || snapshot?.url || '-');
  const safeTitle = escapeHtml(snapshot?.title || '-');
  const safeBroadcastTitle = escapeHtml(
    snapshot?.broadcastTitle || snapshot?.title || '-'
  );
  const safeStartAtText = escapeHtml(snapshot?.startAtText || '-');
  // <img src> に流す URL は http/https のみ許可。data:image/svg+xml,<svg onload=...>
  // のような scheme で SVG を仕込まれると、保存 HTML を file:// で開いた瞬間に
  // XSS が成立するため、scheme 検証を必須にする（Security S-2）。
  const rawThumbnailUrl = String(snapshot?.thumbnailUrl || '').trim();
  const safeThumbnailUrl = isHttpOrHttpsUrl(rawThumbnailUrl) ? escapeAttr(rawThumbnailUrl) : '';
  const safeSnapshotError = snapshotError ? escapeHtml(snapshotError) : '';
  const tags = Array.isArray(snapshot?.tags)
    ? snapshot.tags.filter((v) => String(v || '').trim())
    : [];

  const lidForSummary = String(liveId || '').trim().toLowerCase();
  /** 来場 KPI 用。画像 fetch と並列で IDB 読み（ネットワーク不要・DL 体感を増やさない）。ch… は先週の番組の行を混ぜない(popup の前回の配信カードと同じ切り方)。 */
  const sessionSummaryPromise = isBroadcastId(lidForSummary)
    ? (async () => {
        try {
          const db = await openBroadcastSessionSummaryDb();
          return latestBroadcastSessionRows(await listBroadcastSessionSummaryForLive(db, lidForSummary, BROADCAST_SUMMARY_MAX_PER_LIVE), lidForSummary);
        } catch {
          return [];
        }
      })()
    : Promise.resolve([]);

  const giftParticipationPromise = isBroadcastId(lidForSummary)
    ? chrome.storage.local
        .get(giftThrowerStorageKeys(lidForSummary))
        .catch(() => ({}))
    : Promise.resolve({});

  const reportPrepPromise = Promise.all([
    isBroadcastId(lidForSummary)
      ? deps.readOfficialEventDomBundleFromStorage(lidForSummary)
      : Promise.resolve(null),
    deps.resolveBroadcasterProfileModel(snapshot, liveId),
    // v0.1.1908: マーケに入れるときは漫画版を出さない(#560)ので、コマ絵(PNG 数百KB×数枚)を読まない。
    embed ? Promise.resolve({}) : buildYukkuriImageDataUrlMap(),
    Promise.all([
      fetchExtensionPngAsDataUrl(YUKKURI_REPORT_IMAGES.link),
      fetchExtensionPngAsDataUrl(YUKKURI_REPORT_IMAGES.konta),
      fetchExtensionPngAsDataUrl(YUKKURI_REPORT_IMAGES.tanu)
    ])
  ]);

  const [
    eventDomBundleForReport,
    broadcasterProfileModel,
    yukkuriReportImageMap,
    [dataLink, dataKonta, dataTanu]
  ] = await reportPrepPromise;
  await deps.yieldToBrowserPaint();

  const avatarLink = yukkuriReportAvatarHtml(dataLink, 'yukkuri-avatar--link', 'り');
  const avatarKonta = yukkuriReportAvatarHtml(dataKonta, 'yukkuri-avatar--konta', 'こ');
  const avatarTanu = yukkuriReportAvatarHtml(dataTanu, 'yukkuri-avatar--tanu', 'た');
  const yukkuriAvatars = {
    avatarLinkHtml: avatarLink,
    avatarKontaHtml: avatarKonta,
    avatarTanuHtml: avatarTanu
  };
  const htmlReportConceptGuideCardHtml =
    buildHtmlReportConceptGuideCardHtml(yukkuriAvatars);
  const htmlReportSaveGuideCardHtml =
    buildHtmlReportSaveGuideCardHtml(yukkuriAvatars);
  // 投稿と投稿動画には放送も枠も無いので、呼び方と行を変える(marketingPlatformPlan.js の決まりを使う)
  const reportPlatform = String(snapshot?.platform || '') || 'niconico';
  const pageKind = reportPageKindOf(reportPlatform, snapshot?.platformFacts?.contentKind, deps.videoPageKey);
  const isPosted = pageKind === 'post' || pageKind === 'upload';
  const pageWord = videoPageWordFor(reportPlatform);
  const creatorNoun = creatorNounFor(reportPlatform, pageKind);
  const broadcasterProfileRowsHtml = buildBroadcasterProfileReportRowsHtml(
    broadcasterProfileModel,
    creatorNoun
  );
  // 支援物資・外部リンク（配信ページの noopenerLinks。http/https のみ・最大20件）。
  // v0.1.812: 外部リンクセクション生成は純関数 buildExternalLinksSectionHtml(src/lib)へ抽出(挙動不変)。
  const externalLinksHtml = buildExternalLinksSectionHtml(snapshot?.noopenerLinks);
  const yukkuriReportCss =
    yukkuriBroadcastSummaryEmbeddedCss() + mangaBroadcastSummaryEmbeddedCss() + KIRAMEKI_AWARDS_CSS;

  // 0.1.17 (R): 配信者本人 userId をスナップショットから取得し、応援コメント集計
  // から除外。HTML レポートのユーザー別テーブル / サムネ付き一覧 / 全コメント一覧
  // 全てに反映（配信者は応援される側で、応援する側ではない）。
  const reportBroadcasterUserId = aggregationBroadcasterUserId(snapshot);
  // 0.1.78: HTML レポート側でも broadcaster icon の取り違えを補正
  // 0.1.172: text 空（ギフト送信のみ等）のユーザーを「ユーザー別件数」から除外
  const htmlHeavyExport = comments.length > HTML_REPORT_HEAVY_COMMENT_THRESHOLD;
  // 人ごとの件数も視聴者のコメントだけ(isViewerCommentRow・「総コメント数」「コメントした人」と同じ決まり)。
  //   来場のお知らせは ID が無く、「ID未取得」の1人に足されて人数と件数を水増ししていた。
  const viewerCommentsForRooms = comments.filter(isViewerCommentRow);
  const aggregatedRoomsAll = sanitizeRoomAvatarsForBroadcaster(
    aggregateCommentsByUser(
      viewerCommentsForRooms,
      htmlHeavyExport
        ? {
            requireText: true,
            trackCharTotals: true,
            maxRooms: HTML_REPORT_AGGREGATE_ROOM_CAP,
            sortByCount: true
            // v0.1.1707: 集計の入力は【全件】(旧: 4000件の均等サンプル=件数・字数・賞が縮んでいた)。maxRooms は表示のための切り。
          }
        : { requireText: true }
    ),
    {
      broadcasterUid: reportBroadcasterUserId,
      broadcasterIconUrl: String(snapshot?.broadcasterIconUrl || '').trim()
    }
  );
  // 0.1.95: rank strip と同じ純関数で broadcaster room を除外。
  //   旧コードは inline filter で同じことをしていたが、責務を helper に統一して
  //   将来「集計除外ルール」が変わった時に 1 箇所で済むようにする。
  const aggregatedRooms = excludeBroadcasterFromRankedRooms(
    aggregatedRoomsAll,
    reportBroadcasterUserId
  );
  await deps.yieldToBrowserPaint();
  // 0.1.21 (V): ユーザー別の累計字数（合計コメ字数）を集計テーブルに併記する。
  /** @type {Map<string, number>} */
  const userKeyToTotalChars = new Map();
  if (htmlHeavyExport) {
    for (const room of aggregatedRooms) {
      const tc = Number(/** @type {{ totalChars?: number }} */ (room).totalChars);
      userKeyToTotalChars.set(room.userKey, Number.isFinite(tc) ? tc : 0);
    }
  } else {
    for (const c of viewerCommentsForRooms) {
      const uid = c?.userId ? String(c.userId).trim() : '';
      if (reportBroadcasterUserId && uid === reportBroadcasterUserId) continue;
      const userKey = uid || UNKNOWN_USER_KEY;
      const len = visibleCharLength(c?.text); // 見た目の1文字で数える(絵文字を2字以上にしない)
      userKeyToTotalChars.set(userKey, (userKeyToTotalChars.get(userKey) || 0) + len);
    }
  }
  // C-7 pure refactor (v0.1.636): 行ビルダを reportUserRoomTableHtml.js に抽出（挙動不変・test 済）。
  //   閉包依存4つ（userKeyToTotalChars/displayUserLabel/buildUserProfileLinkedLabelHtml/
  //   resolveReportUserThumbSrc+identiconResolver）を全て引数化して非決定を排除。
  // 人数は ID のある人だけ(「コメントした人」・マーケの identifiedUsers と同じ。匿名 a: も1人ずつ)。ID の無いコメントは表の1行に残す。
  const unknownRoomCount = aggregatedRooms.find((r) => r.userKey === UNKNOWN_USER_KEY)?.count || 0;
  const userRoomCountLabel = `${aggregatedRooms.length - (unknownRoomCount > 0 ? 1 : 0)}${
    unknownRoomCount > 0 ? `（ID 未取得のコメント ${unknownRoomCount} 件は人数に入れない）` : ''
  }`;
  const roomRows = buildReportUserRoomRows(aggregatedRooms, {
    userKeyToTotalChars,
    displayUserLabel,
    buildUserProfileLinkedLabelHtml,
    resolveReportUserThumbSrc,
    identiconResolver: deps.getCachedAnonymousIdenticonDataUrl
  });

  /*
   * 0.1.12 (F3): サムネ付きユーザー一覧（HTML レポート版）。
   * aggregatedRooms から「サムネが解決できた人」だけを件数の多い順に並べた
   * グリッドカード（最大 80 名）。マーケ分析側と同じ責務だが、HTML レポートは
   * 全行を出すのが目的なのでこちらは件数の多い順に絞る。
   */
  /*
   * 0.1.15 (L): 数値 ID（個人サムネ・ニコ既定）と 匿名（identicon）を別 <ol> に
   *   分けて並べる。0.1.12 ではすべて 1 つの grid に混在していて、件数順が
   *   匿名で埋まると数値 ID の応援ユーザーが下に追いやられて見えにくかった
   *   という UX 報告に対応。categorize は src/lib/userThumbGrid.js の純粋関数。
   */
  const sortedRoomsForThumbGrid = [...aggregatedRooms]
    .sort((a, b) => b.count - a.count)
    .map((room) => ({
      userId: room.userKey,
      nickname: room.nickname,
      avatarUrl: room.avatarUrl || '',
      count: room.count
    }));
  const { numericIdUsers: thumbNumericUsers, anonymousUsers: thumbAnonymousUsers } =
    categorizeUsersForThumbGrid(sortedRoomsForThumbGrid, {
      identiconResolver: deps.getCachedAnonymousIdenticonDataUrl,
      maxNumeric: 80,
      maxAnonymous: 80
    });
  // C-7 pure refactor: セクション組み立ては reportThumbedUsersSectionHtml.js に抽出
  //   （挙動不変・characterization test 済）。categorize（データ）は従来通り popup 側。
  const thumbedUsersSectionHtml = buildReportThumbedUsersSectionHtml({
    numericUsers: thumbNumericUsers,
    anonymousUsers: thumbAnonymousUsers
  });

  // 0.1.17 (R): 配信者本人のコメントは「応援コメント一覧」から除外（応援者ではない）。
  //   ポップアップの「記録した投稿者」と同じ除外(excludeBroadcasterFromCommentEntries)。
  const commentsForReport = reportBroadcasterUserId
    ? excludeBroadcasterFromCommentEntries(comments, reportBroadcasterUserId)
    : comments;

  const sessionSummaryRows = await sessionSummaryPromise;
  await deps.yieldToBrowserPaint(); // v0.1.806: 重い全件集計の前後で yield(html_report_build_timeout 根治)
  const participationSummaryReport = aggregateMarketingReport(commentsForReport, liveId, { broadcasterUserId: reportBroadcasterUserId });
  await deps.yieldToBrowserPaint();
  const audienceGapForReport = analyzeAudienceEngagementGap(
    {
      liveId, comments: commentsForReport,
      samples: sessionSummaryRows,
      snapshot,
      watchPageVisitorCount: eventDomBundleForReport?.programStats?.watchCount ?? null, // 来場は記録・時系列と合わせて一番大きい値(resolveBroadcastVisitorCount)
      visitorCount: snapshot?.viewerCountFromDom ?? null,
      watchPageCommentCount: eventDomBundleForReport?.programStats?.commentCount ?? null // 公式コメント数も記録・時系列と合わせて一番大きい値(resolveOfficialCommentCount.js)
    },
    { broadcasterUserId: reportBroadcasterUserId, liveId }
  );
  // 漫画コマ風の「番組のおさらい」セクション。レスポンシブ（clamp + container query）。
  const mangaReportPanels = buildMangaBroadcastPanels({
    bundle: eventDomBundleForReport,
    broadcastTitle: String(snapshot?.broadcastTitle || snapshot?.title || ''),
    broadcasterName: String(snapshot?.broadcasterName || ''),
    broadcasterUserId: String(
      broadcasterProfileModel?.userId || snapshot?.broadcasterUserId || ''
    ),
    audienceGap: audienceGapForReport, // 来場・コメ・記録件数は下の章と同じ数(番組統計の読み込み前の 0 を出さない)
    streamAgeMin:
      typeof snapshot?.streamAgeMin === 'number' && snapshot.streamAgeMin >= 0
        ? snapshot.streamAgeMin
        : undefined
  });
  const yukkuriReportHtml = renderMangaBroadcastPanelsHtml(mangaReportPanels, {
    heading: '今回の放送のおさらい・漫画版',
    imageDataUrlMap: yukkuriReportImageMap
  });
  // ポップアップのギフト一覧・マーケ分析と同じ3つの記録(送り主一覧・個別イベント・公式履歴)から数える
  const giftSourcesForParticipation = giftThrowerSourcesFromBag(
    await giftParticipationPromise.catch(() => ({})),
    lidForSummary
  );
  const supportParticipationBase = resolveMarketingSupportParticipationCounts({
    ...giftSourcesForParticipation,
    adContributionRanking: Array.isArray(eventDomBundleForReport?.adContributionRanking)
      ? eventDomBundleForReport.adContributionRanking
      : [],
    comments: commentsForReport
  });
  const supportParticipation = {
    ...supportParticipationBase,
    ...supportParticipationPctAgainstVisitors(
      audienceGapForReport,
      supportParticipationBase
    )
  };
  const participationLeadHtml = buildAudienceParticipationLeadSectionHtml(
    audienceGapForReport,
    participationSummaryReport,
    {
      sectionId: 'sec-participation-lead',
      extraSectionClass: 'card search-item',
      showDetailLink: false,
      searchData:
        '来場 コメント 参加率 来場者 コメントした人 ギフト アイテム 広告',
      supportParticipation
    }
  );

  // v0.1.537: マーケ分析と同型のコメンターフォロー一覧・散布図・CSV を HTML レポートにも載せる。
  const commenterFollowMarketingReport = participationSummaryReport;
  const attachFollowPromise = attachCommenterFollowToReport(commenterFollowMarketingReport, liveId, {
    cacheOnly: true
  }, deps);

  // v0.1.469: きらめきの賞 — 単一ランキングを多軸の賞に変える。誰も負けない設計。
  // v0.1.477: returningUserKeys / firstTimeUserKeys を IDB + storage から実際に取得。
  //   過去配信のコメント userId と aggregatedRooms.userKey を照合して判定する。
  // 2026-12-15: 「過去配信」は同じ配信者の配信だけ(マーケ出力と同じ正本 pastSameBroadcasterLiveIds.js)。
  //   旧: 直近 12 配信を誰の配信でもそのまま使い、他の人の配信を見た後は常連が「はじまり」、
  //   よそでだけ見かけた人が「かよい」になっていた。配信者が分からない・同じ配信者の過去の配信が
  //   見つからないときは、かよい/はじまりを付けない(全員はじまり扱いにもしない=間違った賞を出さない)。
  let kiramekiReturningUserKeys = [];
  let kiramekiFirstTimeUserKeys = [];
  try {
    const lid = String(liveId || '').trim().toLowerCase();
    // チャンネル放送(ch…)は userId が取れないので、配信者ページ(ch.nicovideo.jp/…)で同じチャンネルの番組を探す。
    const kiramekiBroadcasterKey = {
      broadcasterUserId: reportBroadcasterUserId,
      broadcasterPageUrl: snapshot?.broadcasterPageUrl
    };
    if (
      lid &&
      isBroadcastId(lid) && // ch(チャンネル放送)も過去の配信と照らしてかよい/はじまりを出す
      hasBroadcasterKey(kiramekiBroadcasterKey) &&
      commentsForReport.length <= HTML_REPORT_HEAVY_COMMENT_THRESHOLD
    ) {
      // この過去スキャンは「きらめきの賞」かよい/はじまり判定 *専用* の任意処理。
      //   過去配信を全件読むため重く、ヘビーユーザーだと 60s の全体タイムアウト
      //   （html_report_build_timeout）を単独で食い潰していた（marketing は 10 配信
      //   で通るのに report は 20 配信で落ちる差はここ）。レポート本体を人質に
      //   取らないよう、ここだけ 15s の枠で打ち切り、超えたら賞の精度だけ落として
      //   （かよい/はじまり無し）本体は必ず出す。limit も 20→12 に下げて典型負荷も半減。
      await deps.withTimeout(
        (async () => {
          const sumDb = await openBroadcastSessionSummaryDb();
          // 40 配信まで遡り、同じ配信者の配信を新しい順に最大 12(読む量は旧と同じ上限)。
          const { sameLiveIds: pastLiveIds } = await listPastSameBroadcasterLiveIds(sumDb, {
            ...kiramekiBroadcasterKey,
            currentLiveId: lid,
            limit: 12
          });
          // v0.1.509: 過去配信もチャンク移行後対応＋テール込みで userId を集める。
          // ch… は番組ごとに数え、今の配信が ch… なら同じキーの前の週も見る(今の番組は外す=今回の人を「かよい」にしない)。
          const pastPrograms = await readEarlierBroadcasts(pastLiveIds, {
            beforeAtMs: 0,
            limit: 12,
            readComments: deps.readAllCommentsForLive,
            currentLiveId: lid
          });
          if (pastPrograms.length === 0) return;
          // 184・ツイキャス匿名の仮 ID は番組ごとに変わるので、過去とも今回とも突き合わせない。
          ({ returningUserKeys: kiramekiReturningUserKeys, firstTimeUserKeys: kiramekiFirstTimeUserKeys } =
            resolveKiramekiReturningAndFirstTimeUserKeys({
              currentUserKeys: kiramekiComparableUserKeys(aggregatedRooms),
              pastUserIds: collectKiramekiPastUserIds(pastPrograms)
            }));
        })(),
        15_000,
        'kirameki_past_scan_timeout'
      );
    }
  } catch {
    // IDB 失敗 / スキャン打ち切り時は空配列のまま（賞はかよい/はじまり無しで生成）
  }
  const { awards: kiramekiAwards } = computeKiramekiAwards({
    comments: commentsForReport,
    aggregatedRooms,
    returningUserKeys: kiramekiReturningUserKeys,
    firstTimeUserKeys: kiramekiFirstTimeUserKeys,
    broadcasterUserId: reportBroadcasterUserId
  });
  const kiramekiAwardsSectionHtml = buildKiramekiAwardsSectionHtml(
    kiramekiAwards,
    aggregatedRooms,
    {
      resolveAvatarSrc: (room) =>
        resolveReportUserThumbSrc({
          userId: String(room?.userKey || ''),
          avatarUrl: String(room?.avatarUrl || ''),
          identiconResolver: deps.getCachedAnonymousIdenticonDataUrl
        }),
      escapeHtml,
      escapeAttr,
      // v0.1.2287: 動画・録画のページは「この配信に参加してくれた」と書かない(awardTextsForPage)。ライブは今までと同じ文
      ...awardTextsForPage(snapshot?.platform, snapshot?.platformFacts?.contentKind, deps.videoPageKey)
    }
  );

  await attachFollowPromise;
  const commenterFollowBlock = buildHtmlReportCommenterFollowBlock({
    report: commenterFollowMarketingReport,
    identiconResolver: deps.getCachedAnonymousIdenticonDataUrl,
    broadcasterUserId: reportBroadcasterUserId,
    exportedAt: exportedAtIso
  });

  /*
   * 0.1.12 (F2 追加): 全コメント一覧の各行にも「最低サムネ」を表示する。
   *   ・ユーザー列に小さい 20px サムネをインライン配置（行高さを増やさず識別性 UP）
   *   ・解決優先順位は集計テーブルと同じ resolveReportUserThumbSrc に揃える。
   *   ・aggregatedRooms から userKey -> avatarUrl 解決済みの map を作って各行で参照
   *     （comment.avatarUrl が古い場合は集計側の最新を採用）。
   */
  const userKeyToResolvedThumb = new Map();
  for (const room of aggregatedRooms) {
    const src = resolveReportUserThumbSrc({
      userId: room.userKey,
      avatarUrl: room.avatarUrl || '',
      identiconResolver: deps.getCachedAnonymousIdenticonDataUrl
    });
    userKeyToResolvedThumb.set(room.userKey, src);
  }

  // C-7 pure refactor: head 情報テーブルの行ビルダは reportHeadInfoRowsHtml.js に
  //   抽出（linkRows/metaRows/scriptRows/noopenerRows・挙動不変・characterization 済）。

  /*
   * 0.1.21 (V): HTML レポート無料拡張で追加する集計群。
   *  - timing: 配信時間 / 開始～終了時刻 / CPM / 配信者LV
   *  - body  : 字数の平均 / 中央値 / 最大
   *  - id    : 184 / 数値ID / 自コメ / その他 件数 + 比率
   * いずれも pure helper（broadcastReportSummary.js / vitest 全件カバー）。
   * commentsForReport（配信者本人を除外したリスト）に対して計算する。
   * 字数と内訳は視聴者のコメントだけ（来場通知・空の行を数えない）。マーケ分析の「総コメント数」と同じ決まり(isViewerCommentRow)。
   */
  const reportTiming = summarizeBroadcastTiming({ snapshot, comments: commentsForReport });
  const viewerCommentsForReport = commentsForReport.filter(isViewerCommentRow);
  const reportBody = summarizeCommentBodyStats(viewerCommentsForReport);
  const reportId = summarizeIdentifierStats(viewerCommentsForReport);
  const formatTimingDate = (ms) =>
    typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? formatDateTime(ms) : '-';
  const formatPct = (ratio) =>
    typeof ratio === 'number' && Number.isFinite(ratio)
      ? `${Math.round(ratio * 1000) / 10}%`
      : '-';
  // C-7 pure refactor: 整形ロジックは broadcastDurationLabel.js に抽出（挙動不変・test 済）。
  // 184 や数値 ID はニコ生の区別。ほかのサービスは ID が分かったかどうかだけを出す
  const identifierRowsHtml = (isYtPseudoLvShape(liveId)
    ? [['ID が分かったコメント', reportId.totalCount - reportId.unidentifiedCount], ['ID が分からなかったコメント', reportId.unidentifiedCount]]
    : [['数値 ID（ログインユーザー）', reportId.numericIdCount], ['匿名（184）', reportId.anonymous184Count], ['その他（ID 未取得）', reportId.otherCount]])
    .map(([label, count]) => `<tr><th>${label}</th><td>${count}</td><td>${formatPct(reportId.totalCount > 0 ? Number(count) / reportId.totalCount : 0)}</td></tr>`)
    .join('\n              ');
  const durationLabel = formatBroadcastDurationLabel(reportTiming);

  // 0.1.21 (V): 自分のコメント抜粋（自コメだけのテーブル）。
  // C-7 pure refactor (v0.1.634): 行ビルダを reportSelfPostedRowsHtml.js に抽出（挙動不変・test 済）。
  const selfPostedComments = commentsForReport.filter((c) => Boolean(c?.selfPosted));
  const selfPostedRows = buildReportSelfPostedRows(selfPostedComments, { formatDateTime });

  // 0.1.21 (V): CSV ダウンロード用の生 CSV を埋め込む。<pre hidden> の textContent
  // から JS が読み取り Blob 化してダウンロードする（再エスケープ不要）。
  const reportCommentsCsv =
    commentsForReport.length > HTML_REPORT_HEAVY_COMMENT_THRESHOLD
      ? ''
      : buildReportCommentsCsv(commentsForReport);
  // 2,500 件を超える配信も全件を CSV で取り出せるように、元データを小さな JSON で 5,000 行ずつ手を返しながら作って埋め込む(2026-12-29・reportAllCommentsCsv.js)
  const allCommentsCsvJson = reportCommentsCsv ? '' : await buildReportAllCommentsCsvJson(commentsForReport, { yieldFn: deps.yieldToBrowserPaint });
  const reportCsvFilename = `tsuioku-comments-${liveId || 'unknown'}.csv`;
  const commentsTableSectionHtml = buildReportCommentsTableSectionHtml({
    comments: withReportMoneyText(commentsForReport), // CSV は記録のまま
    ownRowCount: comments.length - commentsForReport.length,
    postedBy: isPosted ? creatorNoun : '',
    userKeyToResolvedThumb,
    identiconResolver: deps.getCachedAnonymousIdenticonDataUrl,
    formatDateTime,
    reportCommentsCsv,
    allCommentsCsvJson,
    csvFilename: reportCsvFilename
  });

  const headLinkRows = snapshot ? buildReportLinkRows(snapshot.links) : [];
  const { friendly: friendlyMetas, technical: technicalMetas } =
    partitionMetasForHtmlReport(snapshot?.metas);
  // C-7 pure refactor (v0.1.635): 行ビルダ + ラベル変換を reportFriendlyMetaRowsHtml.js に
  //   抽出（挙動不変・test 済）。friendlyHtmlReportMetaLabel も同梱移設。
  const friendlyMetaRowsHtml = buildReportFriendlyMetaRows(friendlyMetas);
  const headTechnicalMetaRows = buildReportMetaRows(technicalMetas);
  const headScriptRows = snapshot ? buildReportScriptRows(snapshot.scripts) : [];
  const headNoopenerRows = snapshot
    ? buildReportNoopenerRows(snapshot.noopenerLinks)
    : [];

  /** 次回向けの軽量メモ（マーケ分析より薄い） */
  let nextMemoSectionHtml = '';
  try {
    const lidKey = String(liveId || '').trim();
    // 2,000 人からあふれた古い人の置き場と合わせて読む
    const giftBag = await chrome.storage.local.get(giftUsersKeysWithArchive(lidKey));
    const giftUsers = readFullStoredGiftUsersFromBag(giftBag, lidKey);
    const mr = htmlHeavyExport
      ? participationSummaryReport
      : aggregateMarketingReport(comments, lidKey, {
          broadcasterUserId: reportBroadcasterUserId || undefined
        });
    // 全件集計と次回メモ(どちらも数万件で重い)を別の固まりにする(遅い PC で固まり続けないように)。
    await deps.yieldToBrowserPaint();
    const memo = buildReportMemoPayload({
      report: mr,
      comments,
      giftUsers,
      broadcasterUserId: reportBroadcasterUserId,
      maskShareLabels: false,
      // 「開始から約 N分」を番組の開始から数える(途中から開いても開いた時刻からにならない)。マーケの書き出しと同じ値
      programStartAtMs: Number(snapshot?.programStartAtMs || snapshot?.startAtMs) || undefined
    });
    // v0.1.811: memo の算出は entry に残し、純粋な HTML 組み立ては buildReportNextMemoSectionHtml(src/lib)へ。
    nextMemoSectionHtml = buildReportNextMemoSectionHtml(memo, {
      avatarLink,
      avatarKonta,
      avatarTanu
    });
  } catch {
    nextMemoSectionHtml = '';
  }
  await deps.yieldToBrowserPaint();

  // イベント順位セクション（Phase B・会議 2026-05-26）。eventRankingModel が無ければ空＝
  //   イベント不参加/未取得はセクションごと省略（fail-soft・誤値ゼロ）。
  //   サムネは model 側で http/https のみに正規化済みだが、出力時も escapeAttr で二重防御。
  // v0.1.810: イベント順位セクション生成は純関数 buildEventRankingSectionHtml(src/lib)へ抽出(挙動不変)。
  const eventRankingSectionHtml = buildEventRankingSectionHtml(
    eventRankingModel,
    broadcasterProfileModel
  );

  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>君斗りんくの追憶のきらめき レポート ${safeLiveId}</title>
    ${faceOnErrorScriptHtml()}
    <style>
      :root {
        --bg: #0b1220;
        --panel: #111b2e;
        --panel-border: #1f2a44;
        --text: #e2e8f0;
        --muted: #93a4be;
        --accent: #38bdf8;
        --chip: #1d4ed8;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: "Segoe UI", "Noto Sans JP", sans-serif;
        color: var(--text);
        background: linear-gradient(160deg, #0b1220, #0f172a 45%, #111827);
      }
      .wrap { max-width: 1200px; margin: 0 auto; padding: 20px 16px 32px; }
      .hero {
        background: linear-gradient(130deg, #0369a1, #0e7490);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 14px;
        padding: 14px 16px;
        margin-bottom: 14px;
      }
      .hero h1 { margin: 0; font-size: 1.15rem; }
      .hero p { margin: 6px 0 0; font-size: 0.86rem; opacity: 0.96; }
      .search-box {
        background: var(--panel);
        border: 1px solid var(--panel-border);
        border-radius: 12px;
        padding: 12px;
        margin-bottom: 14px;
      }
      .search-box input {
        width: 100%;
        border-radius: 10px;
        border: 1px solid #334155;
        background: #0f172a;
        color: var(--text);
        padding: 10px 12px;
        font-size: 14px;
      }
      .search-box .hint { margin-top: 7px; color: var(--muted); font-size: 12px; }
      .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); }
      section.card {
        background: var(--panel);
        border: 1px solid var(--panel-border);
        border-radius: 12px;
        padding: 12px;
        content-visibility: auto;
        contain-intrinsic-size: auto 320px;
      }
      section.card h2 {
        margin: 0 0 10px;
        font-size: 0.95rem;
        color: #f8fafc;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      th, td {
        border-bottom: 1px solid #24324f;
        text-align: left;
        vertical-align: top;
        padding: 7px 6px;
      }
      th { color: #bfdbfe; font-weight: 700; font-size: 11px; }
      td { color: var(--text); }
      .nl-user-profile-link {
        color: #93c5fd;
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      .nl-user-profile-link:hover { color: #bfdbfe; }
      .pill {
        display: inline-block;
        border-radius: 999px;
        padding: 2px 8px;
        font-size: 11px;
        background: var(--chip);
        color: #fff;
      }
      .mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        word-break: break-all;
      }
      .thumb-wrap {
        width: 100%;
        max-width: 320px;
        border-radius: 10px;
        border: 1px solid #2f3f61;
        overflow: hidden;
        background: #0b1220;
      }
      .thumb-wrap img {
        display: block;
        width: 100%;
        height: auto;
      }
      .tag-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .tag-chip {
        display: inline-flex;
        align-items: center;
        padding: 4px 8px;
        border-radius: 999px;
        background: #1e3a8a;
        color: #dbeafe;
        font-size: 11px;
        line-height: 1.2;
      }
      .warn {
        margin-top: 10px;
        border-radius: 10px;
        border: 1px solid #7f1d1d;
        background: #450a0a;
        color: #fecaca;
        padding: 10px;
        font-size: 12px;
      }
      .footer-note {
        margin-top: 16px;
        color: var(--muted);
        font-size: 11px;
      }
      .nl-report-comments-table-wrap {
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .nl-comment-row {
        content-visibility: auto;
        contain-intrinsic-size: auto 36px;
      }
      .nl-report-comments-more-wrap {
        margin: 10px 0 0;
        text-align: center;
      }
      .nl-report-comments-more-btn {
        cursor: pointer;
        border: 1px solid #475569;
        background: #0f172a;
        color: #cbd5e1;
        border-radius: 999px;
        padding: 0.45rem 1rem;
        font-size: 0.82rem;
      }
      .nl-report-comments-more-btn:hover:not(:disabled) {
        border-color: #93c5fd;
        color: #f8fafc;
      }
      .nl-report-comments-more-btn:disabled {
        cursor: default;
        opacity: 0.85;
      }
      .report-thumb-grid__cell {
        content-visibility: auto;
        contain-intrinsic-size: auto 88px;
      }
      html { scroll-behavior: auto; }
      .toc {
        background: var(--panel);
        border: 1px solid var(--panel-border);
        border-radius: 12px;
        padding: 12px 14px;
        margin-bottom: 14px;
      }
      .toc__heading {
        margin: 0 0 8px;
        font-size: 0.85rem;
        color: #cbd5e1;
        font-weight: 700;
      }
      .toc__list {
        margin: 0;
        padding-left: 1.4em;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 4px 12px;
      }
      .toc__list li { font-size: 0.85rem; }
      .toc__list a {
        color: #93c5fd;
        text-decoration: none;
      }
      .toc__list a:hover { text-decoration: underline; }
      section.card[id], details[id] { scroll-margin-top: 12px; }
      .nl-report-csv-btn {
        display: inline-block;
        background: #1d4ed8;
        color: #fff;
        border: 1px solid #1e3a8a;
        border-radius: 8px;
        padding: 6px 12px;
        font-size: 12px;
        cursor: pointer;
      }
      .nl-report-csv-btn:hover { background: #1e40af; }
      .nl-report-csv-btn:focus-visible {
        outline: 2px solid #38bdf8;
        outline-offset: 2px;
      }
      .nl-report-csv-hint {
        color: var(--muted);
        font-size: 11px;
        margin-left: 8px;
      }
      #nlReportCsvData { display: none; }
      .guide-lead {
        margin: 0 0 12px;
        color: var(--muted);
        font-size: 0.88rem;
        line-height: 1.45;
      }
      .memo-sample {
        display: block;
        margin-top: 4px;
        color: var(--muted);
        font-size: 0.84rem;
      }
      .yukkuri-guide-card .guide-lead {
        color: #cbd5e1;
        font-size: clamp(0.85rem, 2.2vw, 0.93rem);
        line-height: 1.62;
        max-width: 52rem;
      }
      .yukkuri-guide-card h2 { margin-bottom: 6px; }
      .yukkuri-guide {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .memo-yukkuri-guide {
        margin: 4px 0 12px;
        padding: 10px;
        border: 1px solid #334155;
        border-radius: 12px;
        background: #0b1325;
      }
      .memo-yukkuri-guide .speech-bubble {
        border-color: #3b4b68;
        background: #111827;
      }
      .yukkuri-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 12px;
      }
      /* 右寄せアバターは本文列が極端に狭くなり日本語が崩れるため、常に左アバター＋右本文 */
      .yukkuri-row--reverse {
        flex-direction: row;
      }
      .yukkuri-avatar {
        width: clamp(48px, 12vw, 56px);
        height: clamp(48px, 12vw, 56px);
        border-radius: 50%;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 900;
        font-size: clamp(1rem, 3.5vw, 1.2rem);
        color: #0f172a;
        border: 2px solid rgba(255, 255, 255, 0.28);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      }
      .yukkuri-avatar--link {
        background: linear-gradient(145deg, #fecdd3, #fda4af);
      }
      .yukkuri-avatar--konta {
        background: linear-gradient(145deg, #bbf7d0, #4ade80);
      }
      .yukkuri-avatar--tanu {
        background: linear-gradient(145deg, #fde68a, #fbbf24);
      }
      .yukkuri-avatar-img {
        width: clamp(52px, 14vw, 72px);
        height: auto;
        max-height: 72px;
        object-fit: contain;
        flex-shrink: 0;
        border-radius: 10px;
        filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.4));
      }
      .speech-bubble {
        flex: 1 1 min(100%, 280px);
        min-width: 0;
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 14px;
        padding: 10px 14px;
        font-size: clamp(0.82rem, 2.4vw, 0.9rem);
        line-height: 1.5;
      }
      /* キャラ名は直下の strong のみブロック（本文内の strong はインラインのまま） */
      .speech-bubble > strong {
        display: block;
        margin-bottom: 6px;
        color: #e0f2fe;
        font-size: clamp(0.78rem, 2.2vw, 0.85rem);
      }
      .speech-bubble p strong {
        display: inline;
        color: #f0f9ff;
        font-weight: 700;
      }
      .speech-bubble p {
        margin: 0;
        color: var(--text);
        word-break: normal;
        overflow-wrap: break-word;
        line-height: 1.65;
      }
      .speech-bubble p + p {
        margin-top: 10px;
      }
      details.concept-read-more {
        margin-top: 10px;
        background: #0f172a;
        border: 1px solid #475569;
        border-radius: 12px;
        overflow: hidden;
        box-shadow: 0 1px 0 rgb(148 163 184 / 12%);
      }
      details.concept-read-more:first-of-type {
        margin-top: 12px;
      }
      .concept-read-more__summary {
        cursor: pointer;
        list-style: none;
        padding: clamp(11px, 2.5vw, 14px) clamp(12px, 3.5vw, 18px);
        font-weight: 700;
        color: #f8fafc;
        background: #1e293b;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        font-size: clamp(0.84rem, 2.5vw, 0.95rem);
        line-height: 1.4;
      }
      .concept-read-more__summary::-webkit-details-marker {
        display: none;
      }
      .concept-read-more__summary::before {
        content: '';
        width: 0.45em;
        height: 0.45em;
        border-right: 2.5px solid #38bdf8;
        border-bottom: 2.5px solid #38bdf8;
        transform: rotate(-45deg);
        flex-shrink: 0;
        margin-top: 0.05em;
        transition: transform 0.15s ease;
      }
      details.concept-read-more[open] .concept-read-more__summary::before {
        transform: rotate(45deg);
        margin-top: 0.15em;
      }
      .concept-read-more__summary:focus-visible {
        outline: 2px solid #7dd3fc;
        outline-offset: 2px;
      }
      .concept-read-more__tag {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        background: #0284c7;
        color: #ffffff;
        font-size: clamp(0.7rem, 2vw, 0.78rem);
        font-weight: 800;
        letter-spacing: 0.02em;
        border: 1px solid rgb(125 211 252 / 35%);
      }
      .concept-read-more__title {
        flex: 1 1 min(100%, 14rem);
        min-width: 0;
        color: #f1f5f9;
      }
      .concept-read-more__body {
        padding: clamp(14px, 3.2vw, 22px) clamp(12px, 4vw, 26px) clamp(16px, 3.5vw, 24px);
        border-top: 1px solid #475569;
        max-width: 52rem;
        margin: 0 auto;
        box-sizing: border-box;
      }
      .concept-read-more__prose {
        margin: 0 0 clamp(10px, 2vw, 14px);
        color: #e2e8f0;
        font-size: clamp(0.84rem, 2.4vw, 0.92rem);
        line-height: 1.72;
      }
      .concept-read-more__prose strong {
        color: #f8fafc;
        font-weight: 700;
      }
      .concept-read-more__prose a,
      .concept-read-more__body a {
        color: #7dd3fc;
        font-weight: 600;
        text-decoration: underline;
        text-decoration-thickness: 1.5px;
        text-underline-offset: 3px;
      }
      .concept-read-more__prose a:hover,
      .concept-read-more__body a:hover {
        color: #bae6fd;
      }
      .concept-read-more__prose a:focus-visible,
      .concept-read-more__body a:focus-visible {
        outline: 2px solid #7dd3fc;
        outline-offset: 2px;
        border-radius: 2px;
      }
      .concept-read-more__body .speech-bubble p {
        line-height: 1.75;
      }
      /* アコーディオン内: 折り返しで1文字行・読点頭などを防ぐ（reverse で狭い列にならない） */
      .concept-read-more__body .yukkuri-row {
        flex-wrap: nowrap;
        width: 100%;
        align-items: flex-start;
      }
      .concept-read-more__body .speech-bubble {
        flex: 1 1 0;
        min-width: 0;
        max-width: 100%;
        padding: 12px 16px;
      }
      .concept-read-more__body .yukkuri-avatar,
      .concept-read-more__body .yukkuri-avatar-img {
        flex-shrink: 0;
      }
      .concept-read-more__prose:last-child {
        margin-bottom: 0;
      }
      @media (max-width: 420px) {
        .concept-read-more__summary {
          flex-direction: column;
          align-items: flex-start;
        }
        .concept-read-more__summary::before {
          align-self: flex-start;
          margin-top: 4px;
        }
      }
      details.tech-dump {
        margin-top: 12px;
        background: var(--panel);
        border: 1px solid var(--panel-border);
        border-radius: 12px;
        overflow: hidden;
      }
      details.tech-dump > summary {
        cursor: pointer;
        list-style: none;
        padding: 12px 14px;
        font-weight: 700;
        color: #bae6fd;
        background: rgba(15, 23, 42, 0.72);
      }
      details.tech-dump > summary::-webkit-details-marker {
        display: none;
      }
      .tech-dump-inner {
        padding: 12px 14px 16px;
        border-top: 1px solid var(--panel-border);
      }
      .tech-dump-hint {
        margin: 0 0 12px;
        color: var(--muted);
        font-size: 0.82rem;
        line-height: 1.45;
      }
      .tech-dump-inner h3 {
        margin: 16px 0 8px;
        font-size: 0.82rem;
        color: #94a3b8;
        font-weight: 700;
      }
      .tech-dump-inner h3:first-of-type {
        margin-top: 0;
      }
      .hide { display: none !important; }
      /* 0.1.12 (F): ユーザー別テーブルのサムネ列。最低 28px の丸サムネ。 */
      .report-room-av {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        object-fit: cover;
        display: block;
      }
      .report-room-av--empty {
        background: #cbd5e1;
      }
      /* 0.1.12 (F2 追加): 全コメント一覧のユーザーセル内インラインサムネ。
         行高さを増やさないよう 20px に抑え、ラベルとは 6px のギャップ。 */
      .report-user-cell {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .report-user-cell__label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .report-comment-av {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
        display: block;
      }
      .report-comment-av--empty {
        background: #cbd5e1;
      }
      /* 0.1.12 (F3): サムネ付きユーザー一覧グリッド。可変列で詰めて並べる。 */
      /* 0.1.14 (J): HTML レポートの dark テーマ (--bg #0b1220 / --panel #111b2e) に
         合わせて、明示色で書く。旧 CSS は var(--panel-bg, #ffffff) を使っていて、
         --panel-bg は report 側で未定義 → 白 fallback が当たり、しかも text 色は
         --text (light gray) を継承していたため「白×ライトグレー」で読めない状態
         だった（ユーザー報告の視認性問題）。 */
      /* 0.1.15 (L): subsection heading（数値 ID / 匿名）。card 内の小見出し。 */
      .report-thumb-grid__heading {
        margin: 14px 0 8px;
        padding: 0 0 6px;
        border-bottom: 1px solid #2a3a5e;
        font-size: 0.85rem;
        font-weight: 700;
        color: #cbd5e1;
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .report-thumb-grid__heading:first-of-type {
        margin-top: 4px;
      }
      .report-thumb-grid__heading-count {
        font-size: 0.74rem;
        color: #94a3b8;
        font-weight: 600;
      }
      .report-thumb-grid {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
        gap: 10px;
      }
      .report-thumb-grid__cell {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 8px 6px;
        /* --panel より一段明るくして、card 内でカード感を出す */
        background: #1a2540;
        border: 1px solid #2a3a5e;
        border-radius: 10px;
        text-align: center;
        min-width: 0;
      }
      .report-thumb-grid__avatar-wrap {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        overflow: hidden;
        background: #0b1220;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .report-thumb-grid__avatar {
        width: 48px;
        height: 48px;
        object-fit: cover;
        display: block;
      }
      .report-thumb-grid__label {
        font-size: 0.78rem;
        line-height: 1.25;
        /* dark bg 上で WCAG AA 確保のため明示 */
        color: #e2e8f0;
        font-weight: 600;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        width: 100%;
      }
      .report-thumb-grid__label .nl-user-profile-link {
        color: #93c5fd;
      }
      .report-thumb-grid__count {
        font-size: 0.72rem;
        /* --muted #93a4be より一段明るくして読みやすく */
        color: #cbd5e1;
        font-weight: 600;
      }
      /* イベント順位セクション（Phase B） */
      .event-rank__head { margin: 0 0 10px; padding: 10px 12px; border-radius: 10px; background: rgba(5,109,255,0.12); border: 1px solid rgba(5,109,255,0.35); }
      .event-rank__name { margin: 0 0 4px; font-weight: 700; color: #e2e8f0; }
      .event-rank__self { margin: 0; font-size: 1.05rem; font-weight: 700; color: #e2e8f0; }
      .event-rank__self strong { color: #60a5fa; }
      .event-rank__diff { margin: 3px 0 0; font-size: 0.85rem; color: #93a4be; }
      .event-rank__table { width: 100%; border-collapse: collapse; }
      .event-rank__table th, .event-rank__table td { padding: 5px 8px; border-bottom: 1px solid rgba(148,164,190,0.2); text-align: left; vertical-align: middle; }
      .event-rank__rank { width: 2.4em; font-weight: 800; color: #60a5fa; }
      .event-rank__thumb { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; display: block; }
      .event-rank__thumb--none { display: inline-block; background: rgba(148,164,190,0.25); }
      .event-rank__user { font-weight: 600; color: #e2e8f0; }
      .event-rank__score { white-space: nowrap; font-weight: 700; color: #cbd5e1; }
      .event-rank__stale { margin: 6px 0 0; font-size: 0.8rem; color: #93a4be; }
      ${commenterFollowBlock.css}
      ${audienceParticipationLeadEmbeddedCss()}
      ${yukkuriReportCss}
    </style>
  </head>
  <body>
    <div class="wrap">
      ${embed ? '' : `<header class="hero">
        <h1>君斗りんくの追憶のきらめき HTMLレポート <span class="pill">${safeLiveId}</span></h1>
        <p>出力日時: ${escapeHtml(exportedAtJst)} / ISO: ${escapeHtml(exportedAtIso)}</p>
        ${hideWatchUrl ? '' : `<p class="mono">watch URL: ${safeWatchUrl}</p>`}
      </header>`}

      ${embed ? '' : participationLeadHtml}

      ${embed ? '' : sectionInterestArrival(participationSummaryReport)}

      ${embed ? '' : yukkuriReportHtml}

      ${embed ? '' : eventRankingSectionHtml}

      <div class="search-box">
        <input id="q" type="search" aria-label="記録を横断検索" placeholder="タイトル・${escapeAttr(isPosted ? creatorNoun : '配信者')}・タグ・メタ・script・コメントを横断検索（例: 珈琲 / まめ。２ / コーヒー / og:title）">
        <div id="searchResult" class="hint">検索対象: <span id="totalCount">0</span> 件</div>
      </div>

      <nav class="toc" aria-label="目次">
        <h2 class="toc__heading">目次（クリックで該当セクションへ）</h2>
        <ol class="toc__list">
          ${embed ? '' : `<li><a href="#sec-participation-lead">来場とコメント参加</a></li>
          <li><a href="#mkt-interest-arrival">興味タグ別来場${participationSummaryReport?.interestArrivalSummary?.messageCount > 0 ? '' : '（検出 0件）'}</a></li>`}
          ${embed ? '' : '<li><a href="#sec-next-memo">りんく達の次枠メモ</a></li>'}
          ${eventRankingSectionHtml && !embed ? '<li><a href="#sec-event-ranking">イベント順位</a></li>' : ''}
          <li><a href="#sec-overview">概要・サムネ・タグ</a></li>
          <li><a href="#sec-user-summary">ユーザー別（しおり集計）</a></li>
          <li><a href="#sec-id-breakdown">内訳統計（ID 種別比率）</a></li>
          ${thumbedUsersSectionHtml && !embed ? '<li><a href="#sec-thumb-grid">サムネ付きユーザー一覧</a></li>' : ''}
          ${commenterFollowBlock.hasDirectory && !embed ? '<li><a href="#sec-commenter-follow">数値IDコメンター（フォロー情報）</a></li>' : ''}
          ${commenterFollowBlock.hasAnalytics && !embed ? '<li><a href="#sec-commenter-follow-analytics">フォロー×コメント分析</a></li>' : ''}
          <li><a href="#sec-self-comments">自分のコメント抜粋</a></li>
          <li><a href="#sec-all-comments">保存コメント一覧（CSV ダウンロードあり）</a></li>
          ${embed ? '' : `<li><a href="#sec-share-meta">シェア・プレビュー向けの情報</a></li>
          <li><a href="#sec-tech-dump">ページの裏側データ（上級者向け）</a></li>`}
        </ol>
      </nav>

      ${embed ? '' : nextMemoSectionHtml}

      <div class="grid">
        <section class="card" id="sec-overview">
          <h2>概要</h2>
          <table>
            <tbody>
              ${isYtPseudoLvShape(liveId) ? '' : `<tr class="search-item" data-search="${escapeAttr(liveId.toLowerCase())}"><th>${isPosted ? `${escapeHtml(pageWord)}ID` : '配信ID'}</th><td class="mono">${safeLiveId}</td></tr>`}
              <tr class="search-item" data-search="${escapeAttr(String(snapshot?.broadcastTitle || '').toLowerCase())}"><th>${isPosted ? `${escapeHtml(pageWord)}の題名` : '放送タイトル'}</th><td>${safeBroadcastTitle}</td></tr>
              <tr class="search-item" data-search="${escapeAttr(String(snapshot?.broadcasterName || '').toLowerCase())}"><th>${isPosted ? escapeHtml(creatorNoun) : '配信者名'}</th><td>${broadcasterNameCellHtml(broadcasterProfileModel, snapshot?.broadcasterName || '')}</td></tr>
              ${broadcasterProfileRowsHtml}
              <tr class="search-item" data-search="${escapeAttr(String(snapshot?.startAtText || '').toLowerCase())}"><th>開始時刻（公式表記）</th><td>${safeStartAtText}</td></tr>
              <tr><th>最初の記録コメント</th><td>${escapeHtml(formatTimingDate(reportTiming.firstCapturedAt))}</td></tr>
              <tr><th>最後の記録コメント</th><td>${escapeHtml(formatTimingDate(reportTiming.lastCapturedAt))}</td></tr>
              ${isPosted ? '' : `<tr><th>記録できた区間の長さ</th><td>${escapeHtml(durationLabel)}</td></tr>
              <tr><th>1分あたりのコメント（CPM）</th><td>${reportTiming.commentsPerMinute || '-'}</td></tr>
              <tr><th>配信者レベル</th><td>${reportTiming.broadcasterLevel != null ? `LV${reportTiming.broadcasterLevel}` : '-'}</td></tr>`}
              ${hideWatchUrl ? '' : `<tr class="search-item" data-search="${escapeAttr(String((pseudoLvUrl ? pseudoWatchUrl : snapshot?.url || watchUrl) || '').toLowerCase())}"><th>URL</th><td class="mono">${safeWatchUrl}</td></tr>`}
              <tr class="search-item" data-search="${escapeAttr(String(snapshot?.title || '').toLowerCase())}"><th>ページの題名</th><td>${safeTitle}</td></tr>
              <tr><th>保存コメント数</th><td>${comments.length}</td></tr>
              <tr><th>ユーザー別件数</th><td>${userRoomCountLabel}${htmlHeavyExport ? '（表示は上位ルームのみ）' : ''}</td></tr>
              <tr><th>本文の平均字数</th><td>${reportBody.averageChars}</td></tr>
              <tr><th>本文の中央値字数</th><td>${reportBody.medianChars}</td></tr>
              <tr><th>本文の最大字数</th><td>${reportBody.maxChars}</td></tr>
            </tbody>
          </table>
          <h2 style="margin-top:12px;">サムネイル</h2>
          ${
            safeThumbnailUrl
              ? `<div class="thumb-wrap search-item" data-search="${safeThumbnailUrl.toLowerCase()}"><img src="${safeThumbnailUrl}" alt="${isPosted ? '' : '放送'}サムネイル"></div>`
              : '<div class="mono">取得なし</div>'
          }
          <h2 style="margin-top:12px;">タグ</h2>
          ${
            tags.length
              ? `<div class="tag-list">${tags
                  .map(
                    (tag) =>
                      `<span class="tag-chip search-item" data-search="${escapeAttr(
                        tag.toLowerCase()
                      )}">${escapeHtml(tag)}</span>`
                  )
                  .join('')}</div>`
              : '<div class="mono">取得なし</div>'
          }
          ${externalLinksHtml}
          ${
            safeSnapshotError
              ? `<div class="warn">${safeSnapshotError}</div>`
              : ''
          }
        </section>

        <section class="card" id="sec-user-summary">
          <h2>ユーザー別（しおり集計）</h2>
          <table>
            <thead><tr><th>サムネ</th><th>ユーザー</th><th>件数</th><th>累計字数</th><th>最新コメント</th></tr></thead>
            <tbody>${(embed ? roomRows.slice(0, 50) : roomRows).join('') || '<tr><td colspan="5">データなし</td></tr>'}</tbody>
          </table>
          ${
            // v0.1.1856: マーケに埋め込むときは51人目以降を畳む(畳んだ中のサムネは開くまで描かれない=スクロールが重くならない)
            embed && roomRows.length > 50
              ? `<details class="report-room-rest"><summary>残り ${roomRows.length - 50}人を見る</summary><table><thead><tr><th>サムネ</th><th>ユーザー</th><th>件数</th><th>累計字数</th><th>最新コメント</th></tr></thead><tbody>${roomRows.slice(50).join('')}</tbody></table></details>`
              : ''
          }
        </section>
        <section class="card" id="sec-id-breakdown">
          <h2>内訳統計（無料）</h2>
          <p class="guide-lead">記録したコメントの内訳を、登場した識別子の種類別にまとめたのだ。${isYtPseudoLvShape(liveId) ? '' : '匿名（184）と数値ID、自分のコメントの比率がわかるのだ。'}${isPosted ? `${escapeHtml(creatorNoun)}本人のコメント` : '来場のお知らせと配信者のコメント'}は入れないのだ。</p>
          <table>
            <thead><tr><th>種別</th><th>件数</th><th>比率</th></tr></thead>
            <tbody>
              ${identifierRowsHtml}
              <tr><th>自分のコメント</th><td>${reportId.selfPostedCount}</td><td>${formatPct(reportId.totalCount > 0 ? reportId.selfPostedCount / reportId.totalCount : 0)}</td></tr>
              <tr><th>総コメント数</th><td colspan="2">${reportId.totalCount}</td></tr>
            </tbody>
          </table>
        </section>
        ${kiramekiAwardsSectionHtml}
        ${embed ? '' : thumbedUsersSectionHtml}
        ${embed ? '' : commenterFollowBlock.directoryHtml}
        ${embed ? '' : commenterFollowBlock.analyticsHtml}
      </div>
      ${embed ? '' : htmlReportConceptGuideCardHtml}
      ${embed ? '' : htmlReportSaveGuideCardHtml}

      ${embed ? '' : `      <section class="card" id="sec-share-meta" style="margin-top:12px;">
        <h2>シェア・プレビュー向けの情報</h2>
        <p class="guide-lead">SNSやブラウザのプレビューに使われることが多い項目だけ、日本語の見出しに直して載せているのだ。</p>
        <table>
          <thead><tr><th>項目</th><th>内容</th></tr></thead>
          <tbody>${
            friendlyMetaRowsHtml.join('') ||
            '<tr><td colspan="2">このページからは取得できなかったのだ</td></tr>'
          }</tbody>
        </table>
      </section>

      <details class="tech-dump" id="sec-tech-dump">
        <summary>ページの裏側データ（アプリ連携・調査用・上級者向け）— クリックで開く</summary>
        <div class="tech-dump-inner">
          <p class="tech-dump-hint">al:android や twitter:card など、ふだん読まなくてよい行が並ぶのだ。ページの解析やトラブル調査のときに使うのだ。</p>
          <h3>head 内の link（stylesheet / icon など）</h3>
          <table>
            <thead><tr><th>rel</th><th>href</th><th>as</th><th>type</th></tr></thead>
            <tbody>${headLinkRows.join('') || '<tr><td colspan="4">取得なし</td></tr>'}</tbody>
          </table>
          <h3>メタタグ全文（上記「シェア向け」以外）</h3>
          <table>
            <thead><tr><th>key</th><th>value</th></tr></thead>
            <tbody>${headTechnicalMetaRows.join('') || '<tr><td colspan="2">取得なし</td></tr>'}</tbody>
          </table>
          <h3>script（src）</h3>
          <table>
            <thead><tr><th>type</th><th>src</th></tr></thead>
            <tbody>${headScriptRows.join('') || '<tr><td colspan="2">取得なし</td></tr>'}</tbody>
          </table>
          <h3>noopener リンク</h3>
          <table>
            <thead><tr><th>text</th><th>href</th></tr></thead>
            <tbody>${headNoopenerRows.join('') || '<tr><td colspan="2">取得なし</td></tr>'}</tbody>
          </table>
        </div>
      </details>`}

      <section class="card" id="sec-self-comments" style="margin-top:12px;">
        <h2>自分のコメント抜粋（${selfPostedComments.length}件）</h2>
        <p class="guide-lead">自分が送ったコメントだけを抜き出したのだ。後から自分の応援を振り返るとき用なのだ。</p>
        <table>
          <thead><tr><th>#</th><th>番号</th><th>本文</th><th>時刻</th></tr></thead>
          <tbody>${
            selfPostedRows.join('') ||
            '<tr><td colspan="4">自コメは記録されていないのだ</td></tr>'
          }</tbody>
        </table>
      </section>

      ${commentsTableSectionHtml}

      <p class="footer-note">
        このHTMLは「君斗りんくの追憶のきらめき」（開発識別子 nicolivelog）がローカル生成した振り返り用レポートです。ブラウザ内で検索して再利用できます。
      </p>
    </div>

    <script>
      (() => {
        const q = document.getElementById('q');
        const all = Array.from(document.querySelectorAll('.search-item'));
        const totalEl = document.getElementById('totalCount');
        const resultEl = document.getElementById('searchResult');
        const update = () => {
          const keyword = String(q.value || '').toLowerCase().trim();
          let visible = 0;
          for (const el of all) {
            const hay = String(el.getAttribute('data-search') || '').toLowerCase();
            const hit = !keyword || hay.includes(keyword);
            el.classList.toggle('hide', !hit);
            if (hit) visible++;
          }
          totalEl.textContent = String(all.length);
          resultEl.textContent = keyword
            ? '検索結果: ' + visible + ' / ' + all.length + ' 件'
            : '検索対象: ' + all.length + ' 件';
        };
        q.addEventListener('input', update);
        update();

        // 0.1.21 (V): CSV ダウンロード。pre 要素の textContent から生 CSV を取り、
        // UTF-8 BOM を先頭に付けた Blob を生成して a.click() でダウンロード。
        const csvBtn = document.getElementById('nlReportCsvDownloadBtn');
        const csvData = document.getElementById('nlReportCsvData');
        if (csvBtn && csvData) {
          csvBtn.addEventListener('click', () => {
            try {
              const csv = csvData.textContent || '';
              const blob = new Blob(['\\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = ${JSON.stringify(reportCsvFilename)};
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 15000);
            } catch (e) {
              console.warn('csv download failed', e);
            }
          });
        }
      })();
    </script>
    ${embed ? '' : commenterFollowBlock.embedScriptHtml}
  </body>
</html>`;
}
