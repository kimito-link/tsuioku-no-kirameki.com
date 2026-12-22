/**
 * サマリ IndexedDB への間欠フラッシュ（ポップアップから呼ぶ）
 */

import {
  appendBroadcastSessionSummarySample,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import { resolveConcurrentViewers } from './concurrentEstimate.js';
import { shouldShowConcurrentEstimate } from './popupConcurrentEstimateGate.js';
import { summarizeRecordedCommenters } from './liveCommenterStats.js';
import { aggregationBroadcasterUserId } from './excludeBroadcasterFromCommentEntries.js';
import { giftUsersKeysWithArchive, readFullStoredGiftUsersFromBag } from './giftUsersArchive.js';
import { readStorageBagWithRetry } from './userCommentProfileCache.js';
import { latestBroadcastSessionRows } from './broadcastSessionRows.js';

const FLUSH_MIN_INTERVAL_MS = 60_000;

// v0.1.356: throttle を liveId 別に持つ。従来はモジュールグローバルの単一 lastFlushAt
//   だったため、配信を切り替えた直後（新 lv）でも、前の配信の flush から 60s 未満なら
//   新配信の最初のサマリ sample が落ちていた（配信切替直後にサマリが書かれない）。
//   lv が変わったら別キーになり、新配信は即座に flush できる。
let lastFlushLiveId = '';
let lastFlushAt = 0;
const BROADCAST_SESSION_SUMMARY_LOG_PREFIX = '[broadcastSessionSummaryFlush]';

/**
 * IndexedDB 書き込みで起こりうる「一過性・想定内」の DOMException 名。
 * 拡張機能の「エラー」一覧に警告として積み上がるとユーザー視点で不安を煽るので、
 * このセットに該当する場合は debug ログに落として記録サマリ機能だけ次回に見送る。
 * 背景:
 * - InvalidStateError: ポップアップが閉じる等で DB ハンドルが先にクローズされた
 * - AbortError: タブ遷移や別バージョンからの versionchange でトランザクション中断
 * - QuotaExceededError: 端末のストレージ逼迫（本機能は失っても構わない軽量サマリ）
 * - TransactionInactiveError: 非同期タイムアウトでトランザクションが終了
 * - TimeoutError / UnknownError: ブラウザ側の一過性不調
 */
const TRANSIENT_IDB_ERROR_NAMES = new Set([
  'InvalidStateError',
  'AbortError',
  'QuotaExceededError',
  'TransactionInactiveError',
  'TimeoutError',
  'UnknownError'
]);

/**
 * DOMException を人間可読な短い説明に整形する（console.warn/debug 用）。
 * @param {unknown} err
 * @returns {string}
 */
export function describeIdbError(err) {
  if (err && typeof err === 'object' && 'name' in err) {
    const e = /** @type {{ name?: string, message?: string }} */ (err);
    const name = String(e.name || 'Error');
    const msg = String(e.message || '').trim();
    return msg ? `${name}: ${msg}` : name;
  }
  return String(err);
}

/**
 * @param {unknown} err
 * @returns {boolean}
 */
export function isTransientIdbError(err) {
  if (!err || typeof err !== 'object') return false;
  const name = String(/** @type {{ name?: string }} */ (err).name || '');
  return TRANSIENT_IDB_ERROR_NAMES.has(name);
}

/**
 * 0.1.69 (AY): empty state で「前回の配信」cards を復元するために必要な
 * メタ情報（配信者・タイトル・サムネ・来場者数）を snapshot から取り出す純粋関数。
 *
 * すべて undefined 許容で、snapshot が無い / フィールドが欠けているケースは
 * その項目を出力に含めない（後段で undefined になるだけ）。trim 済の文字列か
 * Number.isFinite な数値以外は弾く。
 *
 * @param {Record<string, unknown>|null|undefined} snapshot
 * @returns {{
 *   broadcastTitle?: string,
 *   broadcasterName?: string,
 *   broadcasterUserId?: string,
 *   broadcasterIconUrl?: string,
 *   broadcasterPageUrl?: string,
 *   thumbnailUrl?: string,
 *   viewerCountFromDom?: number|null
 * }}
 */
export function extractReviewFieldsFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return {};
  /** @type {Record<string, unknown>} */
  const out = {};
  /** @param {string} key */
  const pickStr = (key) => {
    const v = /** @type {Record<string, unknown>} */ (snapshot)[key];
    if (typeof v !== 'string') return;
    const t = v.trim();
    if (!t) return;
    out[key] = t;
  };
  pickStr('broadcastTitle');
  pickStr('broadcasterName');
  pickStr('broadcasterUserId');
  pickStr('broadcasterIconUrl');
  pickStr('broadcasterPageUrl');
  pickStr('thumbnailUrl');
  const vc = /** @type {Record<string, unknown>} */ (snapshot).viewerCountFromDom;
  if (typeof vc === 'number' && Number.isFinite(vc) && vc >= 0) {
    out.viewerCountFromDom = vc;
  } else if (vc === null) {
    out.viewerCountFromDom = null;
  }
  return out;
}

/**
 * @param {Record<string, unknown>|null|undefined} snapshot
 * @returns {number|null}
 */
export function peakConcurrentEstimateFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const vcRaw = snapshot.viewerCountFromDom;
  const vc =
    typeof vcRaw === 'number' && Number.isFinite(vcRaw) && vcRaw >= 0
      ? vcRaw
      : undefined;
  const recentActive =
    typeof snapshot.recentActiveUsers === 'number'
      ? snapshot.recentActiveUsers
      : 0;
  const officialVcRaw = snapshot.officialViewerCount;
  const officialVc =
    typeof officialVcRaw === 'number' && Number.isFinite(officialVcRaw)
      ? officialVcRaw
      : undefined;
  const liveIdStr =
    typeof snapshot.liveId === 'string' ? snapshot.liveId : '';
  const show = shouldShowConcurrentEstimate({
    recentActiveUsers: recentActive,
    officialViewerCount: officialVc,
    viewerCountFromDom: vc,
    liveId: liveIdStr
  });
  if (!show) return null;

  const streamAge =
    typeof snapshot.streamAgeMin === 'number' && snapshot.streamAgeMin >= 0
      ? snapshot.streamAgeMin
      : undefined;
  const resolved = resolveConcurrentViewers({
    nowMs: Date.now(),
    officialViewers:
      typeof snapshot.officialViewerCount === 'number' &&
      Number.isFinite(snapshot.officialViewerCount)
        ? snapshot.officialViewerCount
        : undefined,
    officialUpdatedAtMs:
      typeof snapshot.officialStatsUpdatedAt === 'number' &&
      Number.isFinite(snapshot.officialStatsUpdatedAt)
        ? snapshot.officialStatsUpdatedAt
        : undefined,
    officialViewerIntervalMs:
      typeof snapshot.officialViewerIntervalMs === 'number' &&
      Number.isFinite(snapshot.officialViewerIntervalMs) &&
      snapshot.officialViewerIntervalMs > 0
        ? snapshot.officialViewerIntervalMs
        : undefined,
    previousStatisticsComments:
      typeof snapshot.officialCommentCount === 'number' &&
      Number.isFinite(snapshot.officialCommentCount) &&
      typeof snapshot.officialStatisticsCommentsDelta === 'number' &&
      Number.isFinite(snapshot.officialStatisticsCommentsDelta)
        ? Math.max(
            0,
            snapshot.officialCommentCount - snapshot.officialStatisticsCommentsDelta
          )
        : undefined,
    currentStatisticsComments:
      typeof snapshot.officialCommentCount === 'number' &&
      Number.isFinite(snapshot.officialCommentCount)
        ? snapshot.officialCommentCount
        : undefined,
    receivedCommentsDelta:
      typeof snapshot.officialReceivedCommentsDelta === 'number' &&
      Number.isFinite(snapshot.officialReceivedCommentsDelta)
        ? snapshot.officialReceivedCommentsDelta
        : undefined,
    recentActiveUsers: recentActive,
    totalVisitors: vc != null && vc > 0 ? vc : undefined,
    streamAgeMin: streamAge
  });

  const est = resolved?.estimated;
  return typeof est === 'number' && Number.isFinite(est) ? Math.round(est) : null;
}

/**
 * @param {{
 *   liveId: string,
 *   watchUrl: string,
 *   comments: readonly unknown[],
 *   snapshot: Record<string, unknown>|null|undefined,
 *   recording: boolean
 * }} input
 * @returns {Promise<void>}
 */
export async function maybeFlushBroadcastSessionSummarySample(input) {
  if (typeof indexedDB === 'undefined') return;

  const lid = String(input.liveId || '').trim().toLowerCase();
  if (!lid) return;

  const now = Date.now();
  // 同一 lv の継続中だけ throttle する。lv が変わったら（配信切替）即 flush を許す。
  if (lid === lastFlushLiveId && now - lastFlushAt < FLUSH_MIN_INTERVAL_MS) return;
  lastFlushLiveId = lid;
  lastFlushAt = now;

  const comments = Array.isArray(input.comments) ? input.comments : [];
  // ch… の保存キーには前の番組のコメントも積まれている(chStorageLiveId.js の退避)。既知の投稿者は今の番組のコメントだけで数える
  //   (先週の人を今週の応援者数に入れない・切り方は broadcastSessionRows.js)。保存件数は、読む側が前の番組までの件数を引くので全部のまま。
  const programComments = lid.startsWith('ch')
    ? latestBroadcastSessionRows(/** @type {ReadonlyArray<{ capturedAt?: unknown }>} */ (comments), lid)
    : comments;
  // 配信者本人は「既知の投稿者」(メディアキットの応援者数の元)に数えない。保存件数は今までどおり全部。
  const st = summarizeRecordedCommenters(programComments, {
    broadcasterUserId: aggregationBroadcasterUserId(input.snapshot)
  });

  let giftUserCount = 0;
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
      // 2,000 人からあふれた古い人の置き場(nls_giftusr_old_<lv>)と合わせて数える
      const bag = await readStorageBagWithRetry(
        async () => await chrome.storage.local.get(giftUsersKeysWithArchive(lid)),
        { attempts: 4, delaysMs: [0, 50, 120, 280] }
      );
      giftUserCount = readFullStoredGiftUsersFromBag(bag, lid).length;
    }
  } catch (err) {
    console.warn(
      `${BROADCAST_SESSION_SUMMARY_LOG_PREFIX} failed to read gift users from storage`,
      err
    );
    giftUserCount = 0;
  }

  const snap = input.snapshot;
  const oc =
    snap && typeof snap.officialCommentCount === 'number'
      ? snap.officialCommentCount
      : null;
  const ov =
    snap && typeof snap.officialViewerCount === 'number'
      ? snap.officialViewerCount
      : null;

  let officialCaptureRatio = null;
  if (snap && snap.officialCaptureRatio != null) {
    const r = Number(snap.officialCaptureRatio);
    if (Number.isFinite(r)) officialCaptureRatio = r;
  }

  // 0.1.69 (AY): empty state で「前回の配信」を再現するため、snapshot から
  // 配信者・タイトル・サムネ・現在の来場者数を抜いて行に同梱する。
  // どれも undefined 許容なので、古い IDB 行や snapshot 不在のケースは
  // 自動的に「未取得」フォールバックで扱われる。
  const reviewFields = extractReviewFieldsFromSnapshot(snap);

  const row = {
    liveId: lid,
    capturedAt: now,
    watchUrl: String(input.watchUrl || '').trim(),
    recording: Boolean(input.recording),
    commentStorageCount: comments.length,
    uniqueKnownCommenters: st.uniqueKnownUserIds,
    giftUserCount,
    peakConcurrentEstimate: peakConcurrentEstimateFromSnapshot(snap),
    officialCommentCount: oc,
    officialViewerCount: ov,
    officialCaptureRatio,
    ...reviewFields
  };

  let db;
  try {
    db = await openBroadcastSessionSummaryDb();
    await appendBroadcastSessionSummarySample(db, row);
  } catch (err) {
    // 拡張機能の「エラー」一覧を汚さないため、想定内の一過性 DOMException は debug に降格。
    // 本機能（放送セッション軽量サマリ）は落としても他の記録機能に影響しないので、
    // 黙って次の 60 秒後のフラッシュで再試行させる。
    const detail = describeIdbError(err);
    if (isTransientIdbError(err)) {
      console.debug(
        `${BROADCAST_SESSION_SUMMARY_LOG_PREFIX} transient IndexedDB error, skipping sample: ${detail}`
      );
    } else {
      console.warn(
        `${BROADCAST_SESSION_SUMMARY_LOG_PREFIX} failed to append summary sample: ${detail}`,
        err
      );
    }
  } finally {
    try {
      db?.close();
    } catch (err) {
      console.debug(
        `${BROADCAST_SESSION_SUMMARY_LOG_PREFIX} failed to close IndexedDB handle`,
        err
      );
    }
  }
}
