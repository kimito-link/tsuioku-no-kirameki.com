// @ts-nocheck — comeview UI: read-only DOM/Chrome API。popup と独立。
import { PROFILE_CACHE_KEYS, profileRawAfterChanges, profileRawFromBag } from '../lib/profileCacheRaw.js';
import { invalidateVoiceAssignmentPrefetches } from '../lib/voiceAssignmentPrefetch.js';
import { showFaceOnError, watchMarkedFaces } from '../lib/faceOnError.js';
import { createVoicePersonSelect } from './voicePersonSelect.js';
/**
 * v0.1.652: 独自コメビュ「KIRAMEKI Comment View」(comeview.html)。
 * v0.1.676: ユーザー指示「(自前描画をやめて)そのまま一旦は POP にすればいい」に従い、
 *   一覧描画を【パネルの応援タイムラインと同一パイプライン】に置換した。
 *   - データ: readChunkedComments(本体チャンク正本)+テール+gift_events(POP と同じ)
 *   - 名前/サムネ: applyUserCommentProfileMapToEntries+buildTimelineRowHtml(POP と同じ)
 *   - 見た目: popup.html の .nl-tl-* CSS を移植(POP と同じ)
 *   これにより「コメビュだけ二重表示/名前欠け」の類は構造的に起きない(ソースも描画も同一)。
 *
 * わんコメ式機能: 行クリック→ユーザー詳細(ニックネーム[匿名OK]/ラベル/メモ/ID/リンク/
 *   発言一覧)。NG(非表示)は詳細パネルから。?user=<uid> 起動で詳細を自動オープン
 *   (パネルのタイムライン行クリックから飛んでくる)。
 *
 * ほぼリードオンリー: 書込はユーザー操作時の小さな UI 状態(NG/ノート)のみ・SW は起こさない。
 *
 * @module comeview-entry
 */

// v0.1.1580: 拡張プロセスの忙しさ台帳(文書別・ページを開かなくても犯人を名指しする)。import するだけで起動。
import '../lib/extDocBusyCensusBoot.js';
// 匿名の「匿名N」番号の台帳(放送ごと・登場順)を読む。import するだけで起動。
import './anonNumberClientBoot.js';
import { onAnonNumbersChanged } from '../lib/anonNumberRegistry.js';
import {
  commentsStorageKey,
  KEY_CH_PROGRAM_ALIAS,
  KEY_COMEVIEW_WINDOW_GEOMETRY,
  KEY_LAST_WATCH_URL,
  watchSnapshotStorageKey
} from '../lib/storageKeys.js';
import { beginBasedVposFixFromSnapshot, correctBeginBasedVposRowsForSnapshot } from '../lib/vposBase.js';
import {
  KEY_VOICE_ASSIGNMENTS,
  KEY_VOICE_READ_NAME_ENABLED,
  KEY_VOICE_READING_ENABLED,
  KEY_VOICE_SKIP_SYMBOLS
} from '../lib/voiceKeys.js';
import { KEY_VOICE_PERSON_MODES, voicePersonModeControlHtml, voicePersonModeForItem, voicePersonModeMap } from '../lib/voicePersonMode.js';
import { saveVoicePersonMode, showVoicePersonSaveFailed } from './voicePersonSave.js';
import { resolvePersonDisplay } from '../lib/personDisplayResolver.js';
import { escapeHtml, safeSlice } from '../lib/htmlText.js';
import { videoAuthorFaceInitial } from '../lib/videoWatch/videoReplyAuthor.js';
import { copyTextWithFallback } from '../lib/copyTextWithFallback.js';
import { setVoiceSymbolSkip } from '../lib/voiceReadingNormalize.js';
import {
  buildComeviewWindowOptions,
  pickComeviewGeometryToSave
} from '../lib/comeviewWindowGeometry.js';
import { tailStorageKey, TAIL_MAX_ROWS } from '../lib/commentTailBuffer.js';
import { checkCreditBadge } from '../lib/supporterAccess.js';
import { chunkIndexKey, readChunkedComments } from '../lib/commentChunkStore.js';
import { createChunkReuse } from '../lib/commentChunkReuse.js';
import {
  isCommentDbAvailable,
  openCommentDb,
  readAllCommentsForLive as readAllCommentsFromDb,
  readRecentCommentsWithCountForLive
} from '../lib/commentDb.js';
import { combineCanonicalComeviewRows, createCountedCommentRows, foldStoredCommentRows, isFarBehindSavedRows, keepsShownOnPartialRead, pickCommentRowsNotIn, readComeviewCanonicalRows, shownRowsOfCurrentLive } from '../lib/comeviewCanonicalRead.js';
import { createAppliedEntriesMemo } from '../lib/appliedEntriesMemo.js';
import { buildTimelineRowHtml, timelineDisplayName } from '../lib/supportTimelineHtml.js';
import { influenceMarks } from './influenceMarks.js';
import { createInfluenceBadge } from '../lib/influenceBadge.js';
import { addInfluenceFaceSource } from './influenceFaceAuditHook.js';
import { noteInfluenceFace } from '../lib/personTileDom.js';
import { buildCommentTopicLabeler } from '../lib/commentTopicLabel.js';
import {
  normalizeUserCommentProfileMap,
  applyUserCommentProfileMapToEntries
} from '../lib/userCommentProfileCache.js';
import {
  comeviewUserKeyForRow,
  comeviewUserPageUrl,
  comeviewPinStorageKey,
  buildComeviewCopyText,
  resolveComeviewAvatarUrl,
  mergeComeviewRowWithProfile,
  normalizeComeviewNgList,
  addComeviewNgEntry,
  removeComeviewNgEntry,
  extractUserCommentRows,
  COMEVIEW_NG_STORAGE_KEY
} from '../lib/comeviewActions.js';
import { buildNoSpeechNote } from '../lib/noSpeechNote.js';
import { onNegativeVisibilityChange } from '../lib/moodPrefs.js';
import { isNegativeHidden } from '../lib/negativeVisibility.js';
import { bindMoodPrefsStorage } from './moodPrefsStorage.js';
import { USER_SPEECH_ROWS_MAX } from '../lib/comeviewUserDetailLink.js';
import {
  normalizeComeviewUserNotes,
  upsertComeviewUserNote,
  resolveComeviewDisplayName,
  formatComeviewTime,
  COMEVIEW_USER_NOTES_KEY,
  comeviewVoiceReadName
} from '../lib/comeviewUserNotes.js';
import {
  comeviewTimelineItemSignature,
  filterVisibleComeviewTimeline,
  keepLatestComeviewTimelineItems,
  pickNewComeviewTimelineItems,
  pickAppendedComeviewSnapshotRows,
  selectAppendedComeviewTimelineItems,
  commentNoOfComeviewRow,
  filterUnseenComeviewComments,
  pickRefreshVoiceItems,
  splitVoiceBacklogByCommentNo,
  pickUnseenComeviewGifts,
  isComeviewNearBottom,
  splitPastComeviewItems,
  placePastComeviewItems,
  keepLatestByTime,
  buildComeviewTimeline,
  comeviewVoiceBodyOf
} from '../lib/comeviewInstantRender.js';
import { takeUnreadVoiceItems, comeviewLiveIdFromUrl } from '../lib/comeviewLivePush.js';
import { isBroadcastId, readBroadcastIdParam } from '../lib/broadcastUrl.js';
import { chProgramReadIdCandidates, chProgramReadProbeKeys } from '../lib/chProgramReadId.js';
import { resolveChProgramReadId } from './chProgramReadIdStore.js';
import { wireVoiceQualitySetting } from './voiceQualitySetting.js';
import { createComeviewLivePushClient } from './comeviewLivePushClient.js';
import { hasExplicitVoiceAssignment, resolveVoiceForUser, voiceSpeakerKeyForItem } from '../lib/voiceAssignment.js';
import {
  buildMergedVoiceText,
  buildVoiceReadingText,
  listVoicevoxStyleIds,
  probeVoicevoxAlive,
  probeVoicevoxStreaming,
  probeVoicevoxGpuCapable,
  synthesizeVoice
} from '../lib/voicevoxClient.js';
import { isStreamedVoice, shouldStreamVoice } from '../lib/voiceStream.js';
import {
  computeBacklogCatchUpBoost, mergeVoiceSpeedBoost,
  createVoicePaceState, noteVoicePaceArrival, noteVoicePacePlayed, computeVoicePaceFloor, foldVoiceArrivalWindow, resetVoicePaceArrival
} from '../lib/voiceLagBudget.js';
import { createBrowserStreamedAudio } from './voiceStreamAudio.js';
import { startVoiceReaderLease, VOICE_READER_PRIO_VISIBLE } from '../lib/voiceReaderLease.js';
import { publishVoiceNowPlaying } from './venuePickupVoice.js';
import { chromeVoiceEngineLink, createVoicevoxWarmup, startVoiceWarmup, wireVoiceWarmupHooks, withVoiceWarmup } from '../lib/voiceWarmup.js';
// ★v0.1.1329: 会場と同じ「再試行バックオフ」「無音WAV」をコメビュでも使う(二重定義しない)。
import { VOICE_ALIVE_RETRY_BACKOFF_MS, VOICE_ENGINE_RETRY_MS, SILENT_WAV_DATA_URI } from '../lib/voicePlayer.js';
import {
  computeVoiceCongestion,
  computeVoicePlaybackRate,
  capVoiceMaxCharsByBoost,
  computeVoiceE2eAverage,
  mergeRepeatedVoiceItem,
  pushVoiceQueue,
  resolveVoiceSynthDepth
} from '../lib/voiceReadQueue.js';
import { makeInitialVoiceDiag, buildVoiceDiagSnapshot, resetVoiceDiagForNewLive } from '../lib/voiceDiag.js';
import { createTrailingPublisher } from '../lib/trailingPublisher.js';
import {
  createVoiceSynthTracker,
  foldVoiceStageEma,
  measureVoiceGapMs,
  measureWavAudioMs,
  recordVoiceE2eSample,
  recordVoiceStreamDone,
  recordVoiceSynthStage,
  resetVoiceWarmMeasure
} from '../lib/voiceStageTiming.js';
import { decideVoiceGpuTip, decideVoiceLagNotice } from '../lib/voiceLagNotice.js';
import { mountVoicevoxGuide } from './voicevoxGuideMount.js';
import { createLightVoiceHealth, LIGHT_VOICE_MAX_CHARS, shouldFallbackToLightWhenEngineMissing } from '../lib/voiceLightFallback.js';
import { createLightSpeaker, speakLightVoiceLine } from '../lib/voiceLightSpeaker.js';
import {
  KEY_VOICE_NARROW_MODE, KEY_VOICE_WEAK_PC, prepareVoiceStyleIds, rememberWeakVoicePc, isWeakVoicePc,
  forgetWeakVoicePcIfFast
} from '../lib/voiceNarrowing.js';
import {
  applyVoiceVolumeToWav,
  KEY_VOICE_VOLUME_PERCENT,
  measureVoiceWavLevel,
  normalizeVoiceVolumePercent,
  VOICE_VOLUME_DEFAULT,
  voiceTargetPeak
} from '../lib/voiceVolume.js';
import { observeVoicePlayback } from '../lib/voicePlaybackQuality.js';
import { wireVoiceTestHook } from './voiceTestHook.js';
import { KEY_VOICE_DIAG } from '../lib/voiceDiagKey.js';
import { classifyVoiceSynthFailureReason } from '../lib/voiceSynthFailureReason.js';
import {
  upgradeAnonymousAvatarImage,
  upgradeAnonymousAvatarImages
} from '../lib/avatarPartsComposer.js';
import { isVoiceItemStale, VOICE_STALE_MS_NORMAL } from '../lib/voiceAgeGate.js';
import { runStorageOpWithTimeout } from '../lib/storageOpTimeout.js';
import { KEY_LIVE_BROADCASTER_CTX, normalizeBroadcasterCtx } from '../lib/broadcastContext.js';
import {
  classifyVoiceImportance,
  createVoiceFirstSpeakerState,
  createVoiceVoicedState,
  isVoiceNeverVoiced,
  markVoiceSpeakersSeededInLive,
  noteVoiceFirstInLiveAfterSeed,
  isVoiceNoticeItem,
  noteVoiceVoiced,
  scoreVoiceWhenBusy,
  seedVoiceSpeakersInLive,
  voiceSpeakerKeysOfRows,
  shouldSkipVoiceWhenBusy,
  VOICE_BUSY_QUEUE_MIN,
  voicePriorityForImportance,
  applyVoicePersonModeImportance
} from '../lib/voiceBusyPriority.js';
import { mountMuteButton } from './muteButton.js';
import { createUpdateBadge } from './updateBadge.js';
import { setSoundMuted, watchSoundHush } from './soundHush.js';
import { diffComeviewTimeline } from '../lib/comeviewTimelineDiff.js';
import {
  shouldRenderLoading,
  resolveVoiceLoadingView,
  voiceEngineDeviceNote,
  VOICE_LOADING_FLICKER_GUARD_MS
} from '../lib/voiceLoadingState.js';
import { readStoredGiftEvents } from '../lib/giftItemlessCollapse.js';

/** POP のタイムラインと同じ既定アバター(extension ルート相対・popup.html と同一)。 */
const DEFAULT_TILE_IMG =
  'images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.png';
/** POP と同じ表示上限。 */
const TIMELINE_LIMIT = 120;
const HOT_POLL_INTERVAL_MS = 5000;
const RECONCILE_INTERVAL_MS = 60_000;
/**
 * v0.1.784: performFullRefresh の storage/IDB read を有界化する上限(ms)。これを超えて settle
 *   しない read は storage stall とみなし reject させ、_fullRefreshRunning の張り付き(=コメビュ凍結)
 *   を防ぐ。RECONCILE_INTERVAL_MS(60s)より十分短くし、次の tick で自然に再試行される範囲にする。
 */
const FULL_REFRESH_STORAGE_TIMEOUT_MS = 8000;
/**
 * 整合のとき IndexedDB から読む行は新しい側のこの件数だけ(件数は数えるだけ)。
 *   画面に出すのは最新 TIMELINE_LIMIT 件なので、記録は挿入順=ほぼ時刻順のこの件数あれば同じ一覧になる
 *   (NG で隠した人の行や、少し遅れて畳み込まれた行の分も余裕を持たせる)。
 */
const FULL_REFRESH_RECENT_DB_ROWS = 3000;
/**
 * ★v0.1.1321: 起動経路(main)の storage read を有界化する上限。
 *
 * ■ なぜ 1.5 秒か
 *   ここで読むのは【小さな単一キー】(最終watch URL / 読み上げ設定 / NGリスト)で、
 *   空いていれば数ms〜数十msで返る。1.5秒待って返らない＝storage が混んでいる状態なので、
 *   待ち続けるより【まず画面を出す】ほうが良い(取れなかった値は onChanged や
 *   後続の再読み込みで自動的に追いつく)。
 *   ★full refresh(8秒)より短くする: あちらは本体データで「取れないと意味が無い」が、
 *     こちらは設定値で「取れなくても画面は出せる」＝止めてよい理由が無い。
 */
const COMEVIEW_BOOT_READ_TIMEOUT_MS = 1500;
/** ★v0.1.1321: onChanged の二重登録防止(キーを動的に引くので1回張れば足りる)。 */
let _storageChangesWired = false;
/*
 * ★v0.1.1506: キー文字列の再定義をやめ、正本から import する。
 *   ここには storageKeys.js:14 の KEY_LAST_WATCH_URL と、voicePlayer.js:168-170 の
 *   読み上げ3キーが【二重定義】されていた＝片方だけ直す事故を生む形だった。
 *   正本1つ・コピーを散らさない(github/CLAUDE.md の原則)。
 */
const VOICE_READING_ENABLED_KEY = KEY_VOICE_READING_ENABLED;
const VOICE_ASSIGNMENTS_KEY = KEY_VOICE_ASSIGNMENTS;
/** v0.1.699: 名前(ハンドルネーム)も読むか。既定OFF=本文だけ読む(ユーザー要望)。 */
const VOICE_READ_NAME_KEY = KEY_VOICE_READ_NAME_ENABLED;
/** 読み上げの設定キー(起動時に読み、onChanged でも追従する・applyVoiceSettings が当てる)。ON/OFF は別扱い。 */
const COMEVIEW_VOICE_SETTING_KEYS = [
  VOICE_ASSIGNMENTS_KEY, VOICE_READ_NAME_KEY, KEY_VOICE_VOLUME_PERCENT, KEY_VOICE_PERSON_MODES, KEY_VOICE_SKIP_SYMBOLS
];

let _liveId = '';
/** URL 由来の生の ID(ch… のこともある)。_liveId は読む ID(resolveComeviewReadId の答え)。 */
let _liveIdRaw = '';
/** 最後に読んだ対応表(onChanged で「今の番組の lv… に記録が来た」を見分けるのに使う)。 */
let _cvChAliasBag = null;

/** v0.1.1861: 配信者(混雑時でも読む)。content が書く nls_live_broadcaster_ctx_v1 の写し。 */
let _broadcasterCtx = normalizeBroadcasterCtx(null);
/** v0.1.1861: 「その配信で初めてのコメント」を覚える(会場 VoicePlayer と同じ部品)。 */
const _voiceFirstSpeakerState = createVoiceFirstSpeakerState();
/** 2026-12-05: この配信で声で読まれた人(会場と同じ・混雑中の「まだ一度も読まれていない人」を拾う)。 */
const _voiceVoicedState = createVoiceVoicedState();
/** 今の配信の配信者 uid(別の配信の記録なら空)。 */
function broadcasterUidForVoice() {
  const own = String(_broadcasterCtx.liveId || '').trim().toLowerCase();
  if (own && _liveId && own !== _liveId) return '';
  return _broadcasterCtx.uid;
}
async function loadBroadcasterCtxForVoice() {
  try {
    const bag = await runStorageOpWithTimeout(() => chrome.storage.local.get(KEY_LIVE_BROADCASTER_CTX), 3000);
    _broadcasterCtx = normalizeBroadcasterCtx(bag?.[KEY_LIVE_BROADCASTER_CTX]);
  } catch {
    // 読めなくても読み上げは止めない(配信者の判定だけ効かない)。
  }
}
let _paused = false;
/** 一時停止中に頼まれた読み直しがある(再開したら行う) */
let _refreshAfterPause = false;
let _timer = null;
let _lastReconcileAt = 0;
/** 表示中の件数が記録全体を読めたときのものか。 */
let _canonicalReconciled = false;
let _fullRefreshPromise = null;
let _fullRefreshRequested = false;
let _fullRefreshForceBottom = false;
let _fullRefreshRunning = false;
/** @type {Array<Record<string, unknown>>} */
let _tailRows = [];
/** その配信の視聴スナップショット(テールの時刻を読むときだけ vposBaseTime 基準に直す・保存は書き換えない) */
let _watchSnapshot = null;
/** 時刻の基準が変わったので、次の描き直しは同じ行でも作り直す(行の鍵は同じなので差分では時刻が直らない) */
let _timeBasisChanged = false;
/** @param {unknown} next @returns {boolean} 時刻の基準が変わったか */
function setWatchSnapshot(next) {
  const before = beginBasedVposFixFromSnapshot(_watchSnapshot, _liveId)?.key;
  _watchSnapshot = next || null;
  const changed = beginBasedVposFixFromSnapshot(_watchSnapshot, _liveId)?.key !== before;
  if (changed) _timeBasisChanged = true;
  return changed;
}
/** テールは本体と同じ決まりで1コメント1行にしてから使う @param {unknown[]} rows */
const fixTailTimes = (rows) => correctBeginBasedVposRowsForSnapshot(foldStoredCommentRows(rows), _watchSnapshot, _liveId);
/** 大きな記録は、前回の続きの行だけまとめる(60秒ごとの読み直しで全部やり直さない) */
const _foldMemo = createAppliedEntriesMemo();
/** @type {Array<Record<string, unknown>>} */
let _giftRows = [];
/** @type {Array<Record<string, unknown>>|null} */
let _deferredTailRows = null;
/** @type {Array<Record<string, unknown>>|null} */
let _deferredGiftRows = null;
/** @type {Set<string>} 現在 DOM にある TimelineItem.key。 */
const _renderedKeys = new Set();
/**
 * v0.1.679: 表示済みコメントの commentNo(経路を跨いで安定な唯一の識別子)。
 * テール行と正本(IDB)行は同じコメントでも capturedAt/id がズレて TimelineItem.key が
 * 一致しないため、key だけの dedupe では二重表示が再発した(実機 lv350720162)。
 * 上限超過時は古い挿入分から捨てる(Set は挿入順を保つ)。
 * @type {Set<string>}
 */
const _seenCommentNos = new Set();
const SEEN_COMMENT_NOS_MAX = 8000;
/** @type {Map<string, number>} ギフト内容sig→最後に見た at(再キャプチャ重複の遮断)。 */
const _seenGiftAtBySig = new Map();
const SEEN_GIFT_SIGS_MAX = 2000;

function rememberSeenCommentNo(no) {
  if (!no) return;
  _seenCommentNos.add(no);
  if (_seenCommentNos.size > SEEN_COMMENT_NOS_MAX) {
    const drop = _seenCommentNos.size - SEEN_COMMENT_NOS_MAX;
    let i = 0;
    for (const k of _seenCommentNos) {
      _seenCommentNos.delete(k);
      i += 1;
      if (i >= drop) break;
    }
  }
}

function trimSeenGiftSigs() {
  if (_seenGiftAtBySig.size <= SEEN_GIFT_SIGS_MAX) return;
  const drop = _seenGiftAtBySig.size - SEEN_GIFT_SIGS_MAX;
  let i = 0;
  for (const k of _seenGiftAtBySig.keys()) {
    _seenGiftAtBySig.delete(k);
    i += 1;
    if (i >= drop) break;
  }
}
/** @type {Map<string, import('../lib/supportActivityTimeline.js').TimelineItem>} */
const _timelineItemsByKey = new Map();
let _commentCount = 0;
let _hoverBar = null;
let _hoverRow = null;
let _voiceReadingEnabled = false;
/** ボタンに出す意思。エンジンが居なくても ON のまま。 */
let _voiceReadingWanted = false;
let _voiceEnableSerial = 0;
let _voiceConnectInFlight = false;
/** @type {Array<() => void>} */
let _voiceConnectWaiters = [];
/** @type {Set<AbortController>} */
const _voiceSynthAborts = new Set();
let _voiceEngineRetryTimer = 0;
let _voiceSynthInFlight = 0;
/**
 * 2026-12-05: VOICEVOX が見つからないので PC の声(Windows の声)で読んでいる(会場の VoicePlayer._engineMissing と同じ)。
 *   判定・一言・1行読む口は会場と共通(voiceLightFallback / voiceLagNotice / voiceLightSpeaker)。
 */
let _voiceEngineMissing = false;
const _voiceLightHealth = createLightVoiceHealth();
const _voiceLightSpeaker = createLightSpeaker();
/** @param {boolean} on */
function setVoiceEngineMissing(on) {
  _voiceEngineMissing = on === true;
  _voiceDiag.engineMissingLight = _voiceEngineMissing;
  _voiceLightHealth.reset();
  _voiceDiag.lightVoiceSilent = false;
  if (!_voiceEngineMissing) _voiceDiag.lightVoiceBlocked = false;
}
// v0.1.1794: 同じ配信を会場でも読んでいる時は、先に読み始めた方だけが読む(声の二重・VOICEVOX の取り合いを防ぐ)。
//   試験(voiceTestRun)は enqueueVoiceTimelineItems を直接呼ぶのでこの関門を通らない。
const _voiceReaderLease = startVoiceReaderLease(() => _voiceReadingEnabled && !isObsMode() && !!_liveId, () => _liveId, {
  onPageHide: (fn) => window.addEventListener('pagehide', fn),
  // 2026-11-25: コメビュは見えている読み手(閉じた会場=声だけから引き継ぐ・見えている会場とは先着のまま)。
  priority: () => VOICE_READER_PRIO_VISIBLE,
  // 2026-12-05: 読む役を会場へ譲ったら、待っている声は捨てる(会場と同じ・今の1本は最後まで)。
  //   捨てないと、譲った後もしばらくコメビュが読み続け、会場の声と重なっていた。
  onLost: () => { try { dropPendingVoiceQueue(); } catch { /* 片付けの失敗で読み上げは止めない */ } }
});
let _voiceToggleBusy = false;
/** v0.1.699: 名前読み(既定OFF=本文だけ)。 */
let _voiceReadNameEnabled = false;
/** 2026-12-05 聞き分け: 人ごとの読み上げ(読まない/先に読む)。会場の VoicePlayer と同じ部品(voicePersonMode.js)。 */
let _voicePersonModes = voicePersonModeMap(null);
let _voiceStyleIds = [];
let _voiceAssignments = {};
let _voiceQueue = [];
/**
 * 先読みは1件だけ。遅い CPU では並行の合成が全部を遅くするので、今の1件が終わってから次を頼む。
 * @type {Map<any, { generation: number, promise: Promise<ArrayBuffer|null>, boostAtSynth?: number }>}
 */
const _voicePrefetches = new Map();
let _voicePlaying = false;
let _voiceGeneration = 0;
let _voiceStopCurrent = null;
/** 2026-10-26: エンジンが声の少しずつ受け取りに対応しているか(読み上げ ON のたびに調べる)。 */
let _voiceStreamSupported = false;
/** エンジンが GPU を使えるか(遅れの一言の GPU 案内用・null=分からない)。 */
let _voiceGpuCapable = /** @type {boolean|null} */ (null);
/** 遅い PC と分かったら、この ON の間は覚えておく(会場の VoicePlayer と同じ)。 */
let _voiceSlowEngine = false;
let _voiceSkipTimer = null;
let _initialVoicesPrimed = false;

/**
 * v0.1.852: 読み上げのリアルタイム性診断(「たまに遅れて出る」の真因切り分け)。純観測。
 *   comeview は content/popup と別ページなので、状態速報(status)へ集約するために専用 storage キーへ
 *   定期スナップショットを書く(popup 診断ブリッジと同思想)。記録/発話には一切触れない。
 */
const _voiceDiag = makeInitialVoiceDiag(); // プロパティのみ更新(再代入しない)。
_voiceDiag.diagBornAt = Date.now();

/**
 * v0.1.895: drainVoiceQueue が今どのフェーズに居るかを記録する(固着位置の計器)。
 *   合成1065ms(通過)なのに最終発話が伸び続ける(L647 未到達)= どこかの await が永久 pending。
 *   再生側は v0.1.883 で watchdog 済みだが「合成待ち」「次ループ待ち」等で止まると無計器だった。
 *   フェーズ名を残せば、次の状態速報で「停止位置=◯◯」が出て真因を一発で確定できる(推測で直さない)。
 * @param {string} phase
 */
function markVoicePhase(phase) {
  _voiceDiag.lastPhase = String(phase || '');
  _voiceDiag.lastPhaseAt = Date.now();
}

/**
 * v0.1.895: 読み上げループの固着自動回復(番犬)。drainVoiceQueue が _voicePlaying=true のまま
 *   一定時間(VOICE_DRAIN_STUCK_MS)進まなくなったら、強制的に解放して再 drain する。真因(合成/
 *   再生/その他のどこで await が永久 pending か)を問わず固着から自動回復する根治的安全網=
 *   「最終発話が伸び続けて🔴のまま」を構造的に潰す。v0.1.883 の再生 watchdog を【ループ全体】へ拡張。
 *   観測専用の lastPhase と併用=回復しつつ、どこで詰まったかも残す。
 */
const VOICE_DRAIN_STUCK_MS = 30000; // 1件の読み上げ(合成8秒+再生20秒上限)が連続してもこれは超えない。
let _voiceDrainStuckTimer = null;

/** _voiceDiag を storage へ(min-gap で間引き)。失敗は握る=発話を止めない。 */
function publishVoiceDiag() {
  _voiceDiagPublisher.request();
}

/** 3秒 min-gap=書き過ぎない。v0.1.1809: 間引いた分は最後に1回書く(止まった後に古い数を残さない)。 */
const _voiceDiagPublisher = createTrailingPublisher(writeVoiceDiagNow, 3000);
function writeVoiceDiagNow() {
  try {
    const now = Date.now();
    // ★v0.1.1328: どの面が書いたかを残す(会場は 'venue' を書いている)。
    //   化石値を見たとき「どちらの実装のものか」が分からないと調査が始められない。
    const snap = { ...buildVoiceDiagSnapshot(_voiceDiag, now, _liveId), source: 'comeview' };
    chrome.storage.local.set({ [KEY_VOICE_DIAG]: snap }).catch(() => {
      /* best-effort: storage 不可・context 消失 */
    });
  } catch {
    /* no-op */
  }
}

/** 会場と同じ分類で、合成失敗の理由を1件記録する。 */
function recordVoiceSynthFailureReason(info) {
  try {
    const reason = classifyVoiceSynthFailureReason(info);
    const bag = _voiceDiag.synthFailReasons || (_voiceDiag.synthFailReasons = {});
    bag[reason] = (Number(bag[reason]) || 0) + 1;
  } catch { /* 計器の失敗は読み上げを止めない */ }
}

watchMarkedFaces(document);

/** @type {Array<{key:string,name:string,at:number}>} ユーザーNG リスト(storage 永続)。 */
let _ngList = [];
/** @type {Set<string>} NG 中ユーザーキー(高速判定用)。 */
let _ngKeys = new Set();
/** @type {Record<string,{nickname:string,label:string,memo:string,at:number}>} ユーザーノート。 */
let _userNotes = {};
/** @type {Record<string,{nickname?:string,avatarUrl?:string}>} プロフィールキャッシュ(POPと同一情報源)。 */
let _profileCache = {};
/** @type {Record<string,{count:number|null,at:number}>} 影響力の人数キャッシュ。 */
/** @type {Set<string>} 行単位で隠したシグネチャ(この窓だけ・セッション限り)。 */
const _hiddenSigs = new Set();
/**
 * 非表示(NG)を掛ける前の一覧(直近の全量描画+その後の新着)。NG の追加・解除をその場で描き直すのに使う。
 *   (2026-12-06 実ページ: 記録が混んで全量の読み直しが時間切れになると、前の一覧を保つため
 *    非表示にした人の行が残り、解除しても行が戻らなかった)
 * @type {any[]}
 */
let _unfilteredTimeline = [];
/** 直近の全量描画で使った記録の行(人の詳細の読み込みが時間切れのときの代わり) */
let _lastCanonicalRows = [];
/** 件数に入れた行の控え。読み直しのあと、最初の新着が来たときに作る @type {ReturnType<typeof createCountedCommentRows>|null} */
let _countedRows = null;
/** 直近の読み直しのときの本体の件数と、そのとき画面に出した件数 */
let _savedAtRead = 0;
let _countAtRead = 0;
const UNFILTERED_TIMELINE_MAX = 3000;
/** 人の詳細の発言一覧を読む時間の上限(混雑で止まらないように) */
const USER_DETAIL_READ_TIMEOUT_MS = 6000;
/** @type {string} 表示中ピンの内容(再描画抑止用)。 */
let _pinShownSig = '';

/**
 * v0.1.677: ホバーアクション(わんコメ同型)のモノクロ SVG アイコン。
 * 固定定数のみ=ユーザー由来文字列は混ぜない(innerHTML 安全)。fill は CSS の currentColor。
 */
const CV_ACTION_ICONS = {
  trash:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9zm4 2v9h2v-9h-2zm4 0v9h2v-9h-2z"/></svg>',
  block:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM4 12a8 8 0 0 1 12.9-6.3L5.7 16.9A7.96 7.96 0 0 1 4 12zm8 8a7.96 7.96 0 0 1-4.9-1.7L18.3 7.1A8 8 0 0 1 12 20z"/></svg>',
  person:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v2h16v-2c0-3.3-4.7-5-8-5z"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>',
  pin:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 9V4h1a1 1 0 0 0 0-2H7a1 1 0 0 0 0 2h1v5l-2 3v2h5v6l1 1 1-1v-6h5v-2l-2-3z"/></svg>'
};

// ?lv= は lv… も ch…(チャンネル枠)も受ける(会場・自窓の「コメビュを開く」がそのまま渡す)。
function resolveLiveIdFromUrl() {
  return readBroadcastIdParam(window.location.search);
}

async function resolveLiveIdFromStorage() {
  try {
    /*
     * ★v0.1.1321: 有界化する(コメビュが立ち上がらない実害の根治)。
     *
     * ■ 何が起きていたか(2026-08-11 実機)
     *   過去ログ取り込み(backfill)中は storage が混み、この生の get が返らず
     *   **main() がここで止まる**。画面は cvLiveMeta が静的既定の「—」のまま、
     *   本文は「コメントを待っています…」で固まる＝「立ち上がらない」に見えていた。
     *   (実際 storage が空くと自力で立ち上がった＝壊れてはいなかった)
     *   ★同型の事故は v0.1.784「storage stall でコメビュが凍結する不具合を根治」で
     *     一度手当てされているが、**起動経路は素通しのまま残っていた**。
     *
     * ■ 直し方: 待ち切らない。取れなければ空を返し、後続の onChanged
     *   (nls_last_watch_url の変化→switchToLiveId)が拾って自動で追いつく。
     *   ＝**まず画面を出して、データは後から**。
     */
    const bag = await runStorageOpWithTimeout(
      () => chrome.storage.local.get(KEY_LAST_WATCH_URL),
      COMEVIEW_BOOT_READ_TIMEOUT_MS
    );
    return comeviewLiveIdFromUrl(bag?.[KEY_LAST_WATCH_URL]);
  } catch {
    /* timeout/失敗は空で続行(起動を止めない) */
  }
  return '';
}

/** ?lv= で配信を明示指定して開かれたか(明示なら配信切替に追従しない=固定窓)。 */
let _explicitLiveId = false;

/**
 * 配信切替に追従して別の lv へ切り替える(?lv= 明示で開いた窓は追従しない)。
 * 真因(2026-06-14): comeview を ?lv= 無しで開くと開いた瞬間の lv で固定され、watch タブが
 *   別配信へ移っても古い配信を見続け、新着が来ず「読み上げされない/コメントが流れない」になっていた。
 *   星野メソッド(摩擦ゼロ・自動追従)に従い、nls_last_watch_url の変化で自動的に新配信へ切替える。
 * @param {string} nextLiveId
 */
/**
 * 見出しの配信の札。ニコ生は lv、ほかのサービスは配信の題(疑似 lv の番号は出さない・2026-12-05 PC 実配信)。
 *   題は YouTube 系の入口(ytNicoShim の __nlLiveTitleOf)が分かるときだけ。分かるまでは番号のまま。
 */
function paintCvLiveMeta() {
  const meta = document.getElementById('cvLiveMeta');
  if (!meta) return;
  const lv = _liveId;
  meta.textContent = lv ? lv : '配信を探しています…';
  const waiting = document.getElementById('cvEmpty');
  if (waiting) waiting.textContent = lv ? 'コメントを待っています…' : '配信のページを開くと、ここにコメントが流れます。';
  const titleOf = /** @type {any} */ (globalThis).__nlLiveTitleOf;
  if (!lv || typeof titleOf !== 'function') return;
  Promise.resolve()
    .then(() => titleOf(lv))
    .then((t) => {
      const title = String(t || '').trim();
      if (title && _liveId === lv && meta.textContent !== title) {
        meta.textContent = title;
        meta.setAttribute('title', title);
      }
    })
    .catch(() => { /* 番号のまま */ });
}

/**
 * 2026-12-14(PR B1): コメビュが読む ID を決める。URL(?lv= / nls_last_watch_url)の生の ID が ch… で、
 *   対応表(nls_ch_program_alias_v1)が新しく、今の番組の lv… のキーにデータがあれば lv…、無ければ ch…(今までどおり)。
 *   決め方は src/lib/chProgramReadId.js(popup・状態の画面と同じ 1 か所)。読めない・遅いときは生の ID のまま。
 * @param {string} raw
 * @returns {Promise<string>}
 */
async function resolveComeviewReadId(raw) {
  const id = String(raw || '').trim().toLowerCase();
  if (!isBroadcastId(id)) return id;
  try {
    const r = await runStorageOpWithTimeout(
      () => resolveChProgramReadId(id, { prevReadId: id === _liveIdRaw ? _liveId : '' }),
      COMEVIEW_BOOT_READ_TIMEOUT_MS
    );
    _cvChAliasBag = r?.aliasBag ?? _cvChAliasBag;
    return r?.readId || id;
  } catch {
    return id;
  }
}

/**
 * ch… の配信を ch… のキーで読んでいる間に、今の番組の lv… に記録が来た(PR B2 以降は content がそこへ書く)・
 *   対応表が変わったら、読む ID を決め直す。
 * @param {Record<string, unknown>} changes
 */
function maybeReResolveComeviewReadId(changes) {
  if (!_liveIdRaw || !_liveIdRaw.startsWith('ch')) return;
  let hit = !!changes[KEY_CH_PROGRAM_ALIAS];
  if (!hit) {
    const cands = chProgramReadIdCandidates(_liveIdRaw, _cvChAliasBag, Date.now());
    hit = chProgramReadProbeKeys(cands.filter((c) => c !== _liveId)).some((k) => !!changes[k]);
  }
  if (hit) void switchToLiveId(_liveIdRaw);
}

async function switchToLiveId(nextLiveId) {
  const raw = String(nextLiveId || '').trim().toLowerCase();
  if (!isBroadcastId(raw)) return;
  const lv = await resolveComeviewReadId(raw);
  _liveIdRaw = raw;
  if (!isBroadcastId(lv) || lv === _liveId) return;
  stopVoicePlayback();
  _liveId = lv;
  paintCvLiveMeta();
  // 前配信の表示・既読・読み上げキューをリセットして新配信を一から読む。
  _renderedKeys.clear();
  _seenCommentNos.clear();
  _voiceBatchSeenNos.clear();
  _voiceMaxCommentNo = 0;
  _voiceReadNos.clear();
  void _livePush.ensure(); // P5b: 新しい配信の watch タブへ繋ぎ直す
  _seenGiftAtBySig.clear();
  _tailRows = [];
  _watchSnapshot = null;
  _lastCanonicalRows = [];
  _countedRows = null;
  _savedAtRead = 0;
  _countAtRead = 0;
  _giftRows = [];
  _deferredTailRows = null; // 前の配信の保留を新しい配信へ足さない
  _deferredGiftRows = null;
  _canonicalReconciled = false;
  _commentCount = 0;
  updateCommentCount();
  // 2026-10-28: 計器も配信ごとに数え直す(前の配信の数を新しい配信の名前で書かない)。声づくりの速さは残す。
  resetVoiceDiagForNewLive(_voiceDiag, Date.now());
  _voiceArrivalWindow = null;
  resetVoicePaceArrival(_voicePaceState);
  updateVoiceLagNotice(); // 待ちが空・遅れは未計測に戻ったので一言を消す
  await requestFullRefresh(true);
}

function isObsMode() {
  try {
    return new URLSearchParams(window.location.search).get('obs') === '1';
  } catch {
    return false;
  }
}

/** @type {ReturnType<typeof mountMuteButton> | null} */
let _cvMute = null;
let _voiceHushed = false;

function updateVoiceToggle() {
  const button = document.getElementById('cvBtnVoice');
  if (!button) return;
  button.disabled = false;
  button.setAttribute('aria-busy', _voiceToggleBusy ? 'true' : 'false');
  _cvMute?.setReading(_voiceReadingWanted);
  button.classList.toggle('is-on', _voiceReadingWanted);
  button.setAttribute('aria-pressed', String(_voiceReadingWanted));
  button.textContent = _voiceReadingWanted ? '🔊 読み上げ: ON' : '🔈 読み上げ: OFF';
  // v0.1.699: 名前読みトグル(読み上げON時だけ表示)。
  const nameBtn = document.getElementById('cvBtnVoiceName');
  if (nameBtn) {
    nameBtn.hidden = !_voiceReadingWanted;
    nameBtn.classList.toggle('is-on', _voiceReadNameEnabled);
    nameBtn.setAttribute('aria-pressed', String(_voiceReadNameEnabled));
    nameBtn.textContent = _voiceReadNameEnabled ? '名前読み ON' : '名前読み OFF';
  }
}

function setVoiceStatus(message) {
  const status = document.getElementById('cvVoiceStatus');
  if (!status) return;
  // 臨時メッセージ(audio ブロック警告等)。ローディング演出 class は外す。空クリアも同様。
  status.classList.remove('is-loading');
  status.classList.toggle('is-error', /見つかりません|ブロック|つながっていません/.test(String(message || '')));
  status.textContent = String(message || '');
}

// v0.1.770 起動待ちの「楽しいローディング」(会議 2026-06-16・遅延ガードで一瞬成功はチラつかせない)。
//   会場(venueBar)と同じ純関数(voiceLoadingState)を共用。文言だけ comeview 用。
let _cvVoiceLoadingTimer = null;
function renderCvVoiceLoading(state, reason) {
  const status = document.getElementById('cvVoiceStatus');
  if (!status) return;
  // ★v0.1.1329: 失敗理由で文言を出し分ける(timeout を「見つかりません」と言わない)。
  const view = resolveVoiceLoadingView(state, 'comeview', reason);
  status.classList.toggle('is-loading', view.kind === 'loading');
  status.classList.toggle('is-error', view.kind === 'error');
  status.textContent = view.text;
}
function driveCvVoiceLoading(state, reason) {
  if (_cvVoiceLoadingTimer != null) {
    clearTimeout(_cvVoiceLoadingTimer);
    _cvVoiceLoadingTimer = null;
  }
  if (state === 'checking') {
    // 遅延ガード: すぐには描かない。180ms 後にまだ checking なら初めて演出を出す。
    const status = document.getElementById('cvVoiceStatus');
    if (status) {
      status.classList.remove('is-loading', 'is-error');
      status.textContent = '';
    }
    _cvVoiceLoadingTimer = window.setTimeout(() => {
      _cvVoiceLoadingTimer = null;
      if (shouldRenderLoading('checking', VOICE_LOADING_FLICKER_GUARD_MS)) renderCvVoiceLoading('checking');
    }, VOICE_LOADING_FLICKER_GUARD_MS);
    return;
  }
  renderCvVoiceLoading(state, reason);
}

function showVoiceSkipped(count) {
  const skipped = document.getElementById('cvVoiceSkip');
  if (!skipped || count <= 0) return;
  skipped.textContent = `${count}件スキップ`;
  if (_voiceSkipTimer != null) clearTimeout(_voiceSkipTimer);
  _voiceSkipTimer = window.setTimeout(() => {
    skipped.textContent = '';
    _voiceSkipTimer = null;
  }, 3000);
}

function persistVoiceReadingEnabled(enabled) {
  try {
    void chrome.storage.local.set({ [VOICE_READING_ENABLED_KEY]: enabled === true });
  } catch {
    /* no-op */
  }
}

function normalizeVoiceAssignments(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
}

function abortVoiceSynths() {
  for (const ac of _voiceSynthAborts) {
    try { ac.abort(); } catch { /* no-op */ }
  }
  _voiceSynthAborts.clear();
}

/** 待っている声だけ捨てる(鳴っている1本はそのまま)。読む役を譲ったとき用。 */
function dropPendingVoiceQueue() {
  const dropped = _voiceQueue;
  if (!dropped.length) return;
  _voiceQueue = [];
  for (const item of dropped) {
    const entry = _voicePrefetches.get(item);
    if (entry) {
      try { entry.abort?.abort(); } catch { /* no-op */ }
      _voicePrefetches.delete(item);
    }
    notifyVoiceItemDropped(item);
  }
  updateVoiceLagNotice();
}

function stopVoicePlayback() {
  abortVoiceSynths();
  _voiceQueue = [];
  _voiceGeneration += 1;
  for (const entry of _voicePrefetches.values()) {
    try { entry.abort?.abort(); } catch { /* no-op */ }
  }
  _voicePrefetches.clear();
  if (typeof _voiceStopCurrent === 'function') _voiceStopCurrent();
  _voiceStopCurrent = null;
  updateVoiceLagNotice(); // 止めたら遅れの一言も消す(待ちは空)。
}

/** P5: 読み上げが大きく遅れているときの一言(会場の VoicePlayer と同じ判定=voiceLagNotice.js)。 */
let _voiceLagNoticeShown = false;
/** @type {{ paint: (diag: { engineMissingLight?: boolean, lightVoiceActive?: boolean } | null) => void } | null} */
let _voicevoxGuide = null;
function paintVoicevoxGuide() {
  if (!_voicevoxGuide) {
    let host = document.getElementById('cvVoicevoxGuide');
    if (!host) {
      const lag = document.getElementById('cvVoiceLag');
      if (!lag || !lag.parentNode) return;
      host = document.createElement('span');
      host.id = 'cvVoicevoxGuide';
      host.className = 'cv-voicevox-guide';
      host.hidden = true;
      lag.insertAdjacentElement('afterend', host);
    }
    const storage = typeof chrome !== 'undefined' && chrome.storage ? chrome.storage.local : null;
    _voicevoxGuide = mountVoicevoxGuide(host, { storage });
  }
  _voicevoxGuide.paint(_voiceDiag);
}

function updateVoiceLagNotice() {
  const r = decideVoiceLagNotice(_voiceLagNoticeShown, { ..._voiceDiag, queueNow: _voiceQueue.length }, { gpuCapable: _voiceGpuCapable });
  if (r.shown === _voiceLagNoticeShown && !r.shown) return;
  _voiceLagNoticeShown = r.shown;
  const el = document.getElementById('cvVoiceLag');
  if (el) el.textContent = r.text;
  updateVoiceGpuTip();
  paintVoicevoxGuide();
}

/** 2026-11-01: GPU の案内(遅れの一言とは別の行・会場と同じ判定=voiceLagNotice.decideVoiceGpuTip)。 */
function updateVoiceGpuTip() {
  const el = document.getElementById('cvVoiceGpuTip');
  if (!el) return;
  const text = _voiceReadingEnabled ? decideVoiceGpuTip(_voiceDiag, _voiceGpuCapable) : '';
  if (el.textContent === text) return;
  el.textContent = text;
  el.title = text;
  el.hidden = !text;
}

function disableVoiceReading({ persist = true } = {}) {
  _voiceEnableSerial += 1;
  _voiceReadingWanted = false;
  _voiceReadingEnabled = false;
  setVoiceEngineMissing(false);
  if (_voiceEngineRetryTimer) {
    clearTimeout(_voiceEngineRetryTimer);
    _voiceEngineRetryTimer = 0;
  }
  _voiceToggleBusy = false;
  _livePush.close();
  stopVoicePlayback();
  driveCvVoiceLoading('idle');
  updateVoiceToggle();
  if (persist) persistVoiceReadingEnabled(false);
}

function scheduleVoiceEngineRetry(serial) {
  if (_voiceEngineRetryTimer) return;
  _voiceEngineRetryTimer = window.setTimeout(() => {
    _voiceEngineRetryTimer = 0;
    if (serial !== _voiceEnableSerial || !_voiceReadingWanted || (_voiceReadingEnabled && !_voiceEngineMissing)) return;
    void connectVoiceReading(serial);
  }, VOICE_ENGINE_RETRY_MS);
}

function showVoiceDeviceNote() {
  if (!_voiceReadingEnabled || !_voiceReadingWanted) return;
  const text = voiceEngineDeviceNote(_voiceGpuCapable);
  if (!text) return;
  const status = document.getElementById('cvVoiceStatus');
  if (!status) return;
  status.classList.remove('is-loading', 'is-error');
  status.textContent = text;
}

/**
 * ★v0.1.1329: 音声解錠(会場の primeAudioUnlock と同じ手法をコメビュにも)。
 *   クリック直後に無音を1回鳴らして、以後の play() を解錠しておく。
 *   失敗しても握って続行する(悪化させない)。
 * @returns {Promise<boolean>}
 */
async function primeCvAudioUnlock() {
  try {
    if (typeof Audio !== 'function') return false;
    const a = new Audio();
    a.src = SILENT_WAV_DATA_URI;
    a.volume = 0;
    const p = a.play();
    if (p && typeof p.then === 'function') await p;
    try { a.pause(); } catch { /* no-op */ }
    return true;
  } catch {
    return false;
  }
}

async function enableVoiceReading({ persist = true } = {}) {
  if (isObsMode()) return;
  const serial = _voiceEnableSerial;
  _voiceReadingWanted = true;
  updateVoiceToggle();
  if (persist) persistVoiceReadingEnabled(true);
  await connectVoiceReading(serial, persist);
}

async function connectVoiceReading(serial, persist) {
  if (serial !== _voiceEnableSerial || !_voiceReadingWanted) return;
  if (_voiceReadingEnabled && !_voiceEngineMissing) return;
  if (_voiceConnectInFlight) {
    await new Promise((resolve) => { _voiceConnectWaiters.push(resolve); });
    if (serial !== _voiceEnableSerial || !_voiceReadingWanted || (_voiceReadingEnabled && !_voiceEngineMissing)) return;
  }
  // 2026-12-05: PC の声で読んでいる間の再接続は静かに確かめる(会場と同じ)。
  const quiet = _voiceEngineMissing && _voiceReadingEnabled;
  _voiceConnectInFlight = true;
  if (!quiet) {
    _voiceToggleBusy = true;
    updateVoiceToggle();
  }
  const aborted = () => serial !== _voiceEnableSerial || !_voiceReadingWanted;
  try {
    // 解錠はクリックの延長でいられる唯一の瞬間。失敗しても OFF は永続保存しない。
    await primeCvAudioUnlock();
    if (aborted()) return;
    if (!quiet) driveCvVoiceLoading('checking');
    let probe = await probeVoicevoxAlive();
    if (!probe.ok && !aborted() && !quiet) {
      driveCvVoiceLoading('connecting');
      for (const waitMs of VOICE_ALIVE_RETRY_BACKOFF_MS) {
        if (aborted()) return;
        if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
        if (aborted()) return;
        probe = await probeVoicevoxAlive();
        if (probe.ok) break;
      }
    }
    if (aborted()) return;
    if (!probe.ok) {
      // ★v0.1.1333: 会場と同じ失敗理由を既存計器へ残す(新しいstorage書き手は増やさない)。
      _voiceDiag.lastEnableFailReason = String(probe.reason || 'unknown');
      if (quiet) {
        scheduleVoiceEngineRetry(serial);
        return;
      }
      _voiceDiag.enableFailTotal = (Number(_voiceDiag.enableFailTotal) || 0) + 1;
      // ボタンは ON のまま。OFF は保存しない。
      // 2026-12-05: PC の声が使えるなら VOICEVOX が来るまで PC の声で読む(会場と同じ判定)。
      let lightOk = false;
      try { lightOk = !!_voiceLightSpeaker && _voiceLightSpeaker.available(); } catch { lightOk = false; }
      const useLight = shouldFallbackToLightWhenEngineMissing({ available: lightOk });
      if (useLight) {
        setVoiceEngineMissing(true);
        _voiceDiag.engineMissingLightTotal = (Number(_voiceDiag.engineMissingLightTotal) || 0) + 1;
      }
      publishVoiceDiag();
      if (useLight) {
        _voiceGeneration += 1;
        _voiceReadingEnabled = true;
        if (_liveId) void _voiceReaderLease?.beat(_liveId);
        driveCvVoiceLoading('idle');
        updateVoiceLagNotice();
        updateVoiceToggle();
        if (persist) persistVoiceReadingEnabled(true);
        void _livePush.ensure();
        scheduleVoiceEngineRetry(serial);
        return;
      }
      // PC の声も使えない: つながるまで声は出さない(今までどおり起動案内)。
      _voiceReadingEnabled = false;
      driveCvVoiceLoading('notfound', probe.reason);
      scheduleVoiceEngineRetry(serial);
      return;
    }

    const allStyleIds = await listVoicevoxStyleIds();
    if (aborted()) return;
    startVoiceWarmup(_voiceWarmup, allStyleIds);
    _voiceSynthTracker.reset();
    resetVoiceWarmMeasure(_voiceDiag);
    _voiceStreamSupported = false;
    void probeVoicevoxStreaming().then((ok) => { _voiceStreamSupported = ok === true; }, () => {});
    _voiceGpuCapable = null;
    void probeVoicevoxGpuCapable().then((ok) => {
      _voiceGpuCapable = typeof ok === 'boolean' ? ok : null;
      showVoiceDeviceNote();
    }, () => {});
    _voiceStyleIds = (await prepareVoiceStyleIds(allStyleIds, {
      readSettings: async () => {
        const b = await chrome.storage.local.get([KEY_VOICE_NARROW_MODE, KEY_VOICE_WEAK_PC]);
        _voiceSlowEngine = b[KEY_VOICE_WEAK_PC] === true;
        return { mode: b[KEY_VOICE_NARROW_MODE], weak: b[KEY_VOICE_WEAK_PC] };
      },
      initSpeaker: (id) => _voiceWarmup.ensureWhenIdle(id)
    })).styleIds;
    if (aborted()) return;
    // 2026-12-05: PC の声で読んでいた間に VOICEVOX がつながった=ここから VOICEVOX の声に戻る(待ちはそのまま)。
    if (_voiceEngineMissing) {
      _voiceDiag.engineMissingRecoverTotal = (Number(_voiceDiag.engineMissingRecoverTotal) || 0) + 1;
      if (typeof _voiceStopCurrent === 'function') { try { _voiceStopCurrent(); } catch { /* no-op */ } }
    }
    setVoiceEngineMissing(false);
    _voiceGeneration += 1;
    _voiceReadingEnabled = true;
    updateVoiceLagNotice();
    if (_liveId) void _voiceReaderLease?.beat(_liveId);
    _voiceDiag.lastEnableFailReason = '';
    publishVoiceDiag();
    driveCvVoiceLoading('ready');
    showVoiceDeviceNote();
    updateVoiceToggle();
    if (persist) persistVoiceReadingEnabled(true);
    void _livePush.ensure();
  } finally {
    _voiceConnectInFlight = false;
    if (serial === _voiceEnableSerial && !quiet) {
      _voiceToggleBusy = false;
      updateVoiceToggle();
    }
    const waiters = _voiceConnectWaiters;
    _voiceConnectWaiters = [];
    for (const wake of waiters) {
      try { wake(); } catch { /* no-op */ }
    }
  }
}

// 2026-12-05: 声を決める人のキーは会場と同じ正本(voiceSpeakerKeyForItem)。以前は「u:uid」で、会場(uid そのまま)と
//   同じ人でも別の声になり、読む役が会場⇔コメビュで入れ替わると途中で声が変わっていた。
function voiceUserKeyForItem(item) {
  return voiceSpeakerKeyForItem({ userId: item?.userId, nickname: item?.nickname });
}

/** 2026-10-22(P2): 読み上げ音量(%)。ポップアップのスライダーが storage へ書き、onChanged で追従する。 */
let _voiceVolumePercent = VOICE_VOLUME_DEFAULT;

/** 2026-10-22計器(P1・会場 VoicePlayer と同じ物差し): エンジン待ち・初めての声を測る。 */
const _voiceSynthTracker = createVoiceSynthTracker();

/** 2026-10-26: 初めての声を合成の前に読み込む(会場と同じ voiceWarmup.js)。 */
const _voiceWarmup = createVoicevoxWarmup();
const synthesizeVoiceWarm = withVoiceWarmup(_voiceWarmup, synthesizeVoice);
wireVoiceQualitySetting(); // 2026-10-29: 声の音質(既定16kHz・高音質24kHz)
// v0.1.1777: 裏の声の読み込みは、鳴らしても待たせてもいない時だけ(次のコメントを待たせない)。
wireVoiceWarmupHooks(_voiceWarmup, () => !_voicePlaying && _voiceQueue.length === 0, () => _voiceDiag, chromeVoiceEngineLink());

/**
 * 合成を依頼し、段階計測を _voiceDiag へ記録する(戻り値・例外は synthesizeVoice と同じ)。
 * @param {string} text
 * @param {{ styleId?: number, pitchOffset?: number, speedOffset?: number }} voice
 */
/** P3: 遅いPCの記録は1タブで1回だけ書く。 */
const _voiceWeakPcState = { saved: false };
function synthesizeVoiceTracked(text, voice, extra = {}) {
  const track = _voiceSynthTracker.begin(voice?.styleId);
  /** @type {{ queryMs?: number, synthMs?: number }} */
  let timing = {};
  _voiceSynthInFlight += 1;
  let settled = false;
  const settle = () => { if (!settled) { settled = true; _voiceSynthInFlight = Math.max(0, _voiceSynthInFlight - 1); } };
  return synthesizeVoiceWarm(text, voice, {
    onFailure: (info) => recordVoiceSynthFailureReason(info),
    onTiming: (t) => { timing = t || {}; },
    ...(extra.stream === true ? { stream: true } : {}),
    ...(extra.signal ? { signal: extra.signal } : {}),
    ...(extra.explicit === true ? { explicit: true } : {})
  }).then(
    (wav) => {
      settle();
      /** @type {any} */
      let r = null;
      try { r = track.end({ ...timing, audioMs: measureWavAudioMs(wav) }, !!wav); recordVoiceSynthStage(_voiceDiag, r); } catch { /* 計器は本体を止めない */ }
      const judge = () => {
        // P3: 遅いPCと分かったら一度だけ記録(会場の VoicePlayer と同じ判定=voiceNarrowing.js)。
        rememberWeakVoicePc(_voiceDiag, _voiceWeakPcState, () => chrome.storage.local.set({ [KEY_VOICE_WEAK_PC]: true }));
        // 2026-10-26: 速い PC と十分に分かったら、誤って残った「弱い」の記録を消す(会場と同じ)。
        forgetWeakVoicePcIfFast(_voiceDiag, _voiceWeakPcState, () => {
          _voiceSlowEngine = false;
          return chrome.storage.local.set({ [KEY_VOICE_WEAK_PC]: false });
        });
      };
      judge();
      // 少しずつ受け取った声は、届き終わった時に速さを数える(会場と同じ)。
      if (r && isStreamedVoice(wav)) void recordVoiceStreamDone(_voiceDiag, r, wav, () => Date.now(), judge);
      return wav;
    },
    (err) => {
      settle();
      try { track.end(timing, false); } catch { /* no-op */ }
      throw err;
    }
  );
}

/**
 * v0.1.1799: 鳴らさずに捨てた item に知らせる(試験の1件ごとの記録用)。
 * @param {any} item
 */
function notifyVoiceItemDropped(item) {
  if (item && typeof item.onDropped === 'function') {
    try { item.onDropped(); } catch { /* no-op */ }
  }
}

/** v0.1.1797: 届く間隔と声の長さ(追いついた後も保つ早口の床)。 */
const _voicePaceState = createVoicePaceState();
/** v0.1.1803計器: 届いたコメントの件/分(会場 VoicePlayer と同じ窓)。読めた件数の差が「届いた数」か「読み方」かを分ける。 */
let _voiceArrivalWindow = null;

/**
 * v0.1.1797: 混雑(キュー長)の上乗せに、順番待ちが伸びた分の上乗せを足す(会場の VoicePlayer と同じ)。
 *   今までコメビュはキュー長しか見ず、1件ずつ少しだけ長い声が続くと遅れが際限なく積もった(PC 試験)。
 * @param {number} congestionBoost
 */
function comeviewSpeedBoost(congestionBoost) {
  // 追いついた後も、声の長さが間隔を上回る分(床)だけは早口を保つ(会場と同じ)。
  const paceFloor = computeVoicePaceFloor(_voicePaceState);
  const backlog = computeBacklogCatchUpBoost(_voiceDiag.queueWaitEmaMs, paceFloor);
  _voiceDiag.lastPaceFloor = paceFloor;
  _voiceDiag.lastBacklogBoost = backlog;
  return mergeVoiceSpeedBoost(congestionBoost, backlog);
}

/** item 1件ぶんの合成を起動し、in-flight WAV Promise を返す(まだ無ければ)。 */
function ensureVoicePrefetch(item, generation) {
  if (!item || generation !== _voiceGeneration) return null;
  const existing = _voicePrefetches.get(item);
  if (existing && existing.generation === generation) return existing.promise;
  const congestion = computeVoiceCongestion(_voiceQueue.length);
  const assigned = resolveVoiceForUser(
    item.userKey,
    _voiceAssignments,
    _voiceStyleIds
  );
  const boostAtSynth = comeviewSpeedBoost(congestion.speedBoost);
  // v0.1.1799: コメビュには速さに合わせた本文の上限(会場の capVoiceMaxCharsByBoost)が無かったのでそろえる。
  const text = buildMergedVoiceText(item, { maxChars: capVoiceMaxCharsByBoost(boostAtSynth, congestion.maxChars) });
  // 2026-10-26: 待ちが無く何も鳴っていない時だけ、少しずつ受け取る(会場の VoicePlayer と同じ判定)。
  if (!_voiceSlowEngine && isWeakVoicePc(_voiceDiag)) _voiceSlowEngine = true;
  const stream = shouldStreamVoice({
    supported: _voiceStreamSupported,
    idle: _voiceQueue[0] === item && !_voiceStopCurrent,
    slowEngine: _voiceSlowEngine,
    textLength: text.length
  });
  const abort = new AbortController();
  _voiceSynthAborts.add(abort);
  const promise = synthesizeVoiceTracked(
    text,
    {
      ...assigned,
      speedOffset: assigned.speedOffset + boostAtSynth
    },
    { stream, signal: abort.signal, explicit: hasExplicitVoiceAssignment(item.userKey, _voiceAssignments) }
  ).catch(() => null).finally(() => { _voiceSynthAborts.delete(abort); });
  _voicePrefetches.set(item, { generation, promise, boostAtSynth, abort });
  return promise;
}

/**
 * v0.1.768: 先頭から深さ分(最大3)の item を先行合成する。詳細は _voicePrefetches の解説参照。
 *   深さは詰まり具合(resolveVoiceSynthDepth)で動的=落ち着いていれば1=無駄打ちしない。
 */
function startVoicePrefetch(generation) {
  if (generation !== _voiceGeneration) {
    for (const entry of _voicePrefetches.values()) {
      try { entry.abort?.abort(); } catch { /* no-op */ }
    }
    _voicePrefetches.clear();
    return;
  }
  // 2026-12-05: VOICEVOX が見つからない間は合成を頼まない(PC の声で読む・戻れるかは再接続が確かめる)。
  if (_voiceEngineMissing) return;
  // 同時に頼むのは1件。遅い CPU では並行の合成が全部を遅くする。
  const depth = Math.min(1, resolveVoiceSynthDepth(_voiceQueue.length, {
    pending: _voiceQueue.length
  }));
  _voiceDiag.lastDepth = depth;
  const wanted = new Set();
  for (let i = 0; i < depth && i < _voiceQueue.length; i++) {
    const item = _voiceQueue[i];
    if (!item) continue;
    if (_voiceSynthInFlight > 0 && !_voicePrefetches.has(item)) continue;
    wanted.add(item);
    ensureVoicePrefetch(item, generation);
  }
  for (const [key, entry] of _voicePrefetches) {
    if (!wanted.has(key)) {
      try { entry.abort?.abort(); } catch { /* no-op */ }
      _voicePrefetches.delete(key);
    }
  }
}

/**
 * 2026-12-05: 1件を PC の声で読む(VOICEVOX が見つからない間・会場 VoicePlayer._playLight と同じ口)。
 *   鳴らせなかった件は捨てる(待っても VOICEVOX は作らないので、溜めずに次へ)。
 * @param {any} item
 * @param {number} generation
 */
async function playComeviewLightVoice(item, generation) {
  if (!_voiceLightHealth.usable(Date.now())) {
    notifyVoiceItemDropped(item);
    _voiceDiag.engineMissingDropTotal = (Number(_voiceDiag.engineMissingDropTotal) || 0) + 1;
    return;
  }
  const text = buildMergedVoiceText(item, { maxChars: LIGHT_VOICE_MAX_CHARS });
  markVoicePhase('await_light');
  const started = await speakLightVoiceLine(_voiceLightSpeaker, text, String(item.userKey || ''), {
    isLive: () => _voiceReadingEnabled && generation === _voiceGeneration,
    onStart: () => {
      if (typeof item.onAudioStart === 'function') { try { item.onAudioStart(); } catch { /* no-op */ } }
      try { if (typeof item.onAudible === 'function') item.onAudible(); } catch { /* 枠の失敗で読みを止めない */ }
    },
    setStop: (stop) => { _voiceStopCurrent = stop; }
  });
  let err = '';
  try { err = String(_voiceLightSpeaker?.lastError?.() || ''); } catch { err = ''; }
  if (text && (started || generation === _voiceGeneration)) {
    _voiceLightHealth.note(started, Date.now());
    if (!started && err) {
      _voiceDiag.lightLastError = err;
      _voiceDiag.lightErrorTotal = (Number(_voiceDiag.lightErrorTotal) || 0) + 1;
    }
    if (_voiceDiag.lightVoiceSilent !== _voiceLightHealth.silent()) {
      _voiceDiag.lightVoiceSilent = _voiceLightHealth.silent();
      updateVoiceLagNotice();
    }
  }
  if (!started || generation !== _voiceGeneration) {
    notifyVoiceItemDropped(item);
    _voiceDiag.engineMissingDropTotal = (Number(_voiceDiag.engineMissingDropTotal) || 0) + 1;
    if (err === 'not-allowed' && !_voiceDiag.lightVoiceBlocked) {
      // Chrome がクリック前の声を止めている。どこかをクリックしたら次の件からまた試す。
      _voiceDiag.lightVoiceBlocked = true;
      const clear = () => { _voiceLightHealth.reset(); _voiceDiag.lightVoiceSilent = false; _voiceDiag.lightVoiceBlocked = false; updateVoiceLagNotice(); };
      document.addEventListener('pointerdown', clear, { once: true, capture: true });
      updateVoiceLagNotice();
    }
    publishVoiceDiag();
    return;
  }
  if (typeof item.onAudioEnd === 'function') { try { item.onAudioEnd(); } catch { /* no-op */ } }
  if (_voiceDiag.lightVoiceBlocked) { _voiceDiag.lightVoiceBlocked = false; updateVoiceLagNotice(); }
  _voiceDiag.spokenTotal += 1;
  _voiceDiag.lightSpokenTotal = (Number(_voiceDiag.lightSpokenTotal) || 0) + 1;
  _voiceDiag.lastSpokenBase = Date.now();
  _voiceDiag.queueNow = _voiceQueue.length;
  markVoicePhase('spoke_done');
  publishVoiceDiag();
}

async function drainVoiceQueue() {
  if (_voicePlaying || !_voiceReadingEnabled || isObsMode()) return;
  _voicePlaying = true;
  markVoicePhase('drain_enter');
  // v0.1.895: 固着自動回復の番犬。このループが VOICE_DRAIN_STUCK_MS 進まないまま _voicePlaying=true で
  //   居座ったら、世代を上げて(古いループの await が解決しても L568 の generation ガードで停止)強制解放し、
  //   待機が残っていれば新しいループを起こす。真因(合成/再生/その他のどこで await が永久 pending か)を
  //   問わず「発話が止まったまま」から復帰する=v0.1.883 の再生 watchdog を【ループ全体】へ拡張。
  const drainGenerationAtStart = _voiceGeneration;
  const armDrainWatchdog = () => {
    if (_voiceDrainStuckTimer !== null) clearTimeout(_voiceDrainStuckTimer);
    _voiceDrainStuckTimer = setTimeout(() => {
      // まだ同じ世代で再生中=本当に固着している(正常進行なら直前にこのタイマーが張り直されている)。
      if (_voicePlaying && _voiceGeneration === drainGenerationAtStart) {
        markVoicePhase('stuck_recovered');
        _voiceDiag.playbackTimeoutTotal += 1; // 固着回復も再生TOと同じ「安全網発火」として計上。
        publishVoiceDiag();
        _voiceGeneration += 1; // 古い固着ループを次の await 境界で停止させる。
        _voicePrefetches.clear();
        if (typeof _voiceStopCurrent === 'function') { try { _voiceStopCurrent(); } catch { /* no-op */ } }
        _voiceStopCurrent = null;
        _voicePlaying = false;
        if (_voiceReadingEnabled && _voiceQueue.length) void drainVoiceQueue();
      }
    }, VOICE_DRAIN_STUCK_MS);
  };
  armDrainWatchdog();
  try {
    while (_voiceReadingEnabled && _voiceQueue.length) {
      // PR-V2: キュー一括フラッシュ (catch-up drop)
      const now = Date.now();
      let allStale = true;
      for (const qItem of _voiceQueue) {
        if (!isVoiceItemStale(qItem.enqueuedAt, now, _voiceQueue.length, qItem.priority === 'high').stale) {
          allStale = false;
          break;
        }
      }
      if (allStale && _voiceQueue.length > 0) {
        const dropCount = _voiceQueue.length;
        for (const d of _voiceQueue) notifyVoiceItemDropped(d);
        _voiceQueue = []; // 全て古い場合は一括で捨てる
        showVoiceSkipped(dropCount);
        _voiceDiag.staleDropTotal += dropCount; // v0.1.852 観測: 間引き累計=遅延の傍証。
        _voiceDiag.queueNow = 0;
        publishVoiceDiag();
        break;
      }

      const queueLength = _voiceQueue.length;
      // v0.1.852 観測: 待機ピークを記録(詰まりの最大)。
      if (queueLength > _voiceDiag.queueMax) _voiceDiag.queueMax = queueLength;
      _voiceDiag.queueNow = queueLength;
      const generation = _voiceGeneration;
      // v0.1.768: 先頭から深さ分(最大3)を【先に】合成起動してから先頭を取り出す。
      //   N の再生でブロックしている間に N+1/N+2/N+3 の合成が並走する。
      startVoicePrefetch(generation);

      const item = _voiceQueue.shift();
      if (!item) continue;
      // 2026-10-22計器(P1): キュー投入→取り出し(順番待ち)。
      foldVoiceStageEma(_voiceDiag, 'queueWaitEmaMs', measureVoiceGapMs(item.enqueuedAt, Date.now()));

      // PR-V1: 合成前の鮮度ゲート判定
      const ageCheck = isVoiceItemStale(item.enqueuedAt, Date.now(), queueLength, item.priority === 'high');
      if (ageCheck.stale) {
        showVoiceSkipped(1);
        _voiceDiag.staleDropTotal += 1; // v0.1.852 観測。
        notifyVoiceItemDropped(item);
        const stalePf = _voicePrefetches.get(item);
        try { stalePf?.abort?.abort(); } catch { /* no-op */ }
        _voicePrefetches.delete(item); // prefetch が stale 向けなら破棄
        continue; // 読まずに捨てる
      }
      // 2026-12-05: VOICEVOX が見つからない間は PC の声で読む(会場と同じ口 speakLightVoiceLine)。
      if (_voiceEngineMissing) {
        await playComeviewLightVoice(item, generation);
        armDrainWatchdog();
        continue;
      }
      const congestion = computeVoiceCongestion(queueLength);
      // v0.1.852 観測: 直近の混雑対応(速度ブースト・先読み深さ)を記録。
      _voiceDiag.lastSpeedBoost = congestion.speedBoost;
      const assigned = resolveVoiceForUser(
        item.userKey,
        _voiceAssignments,
        _voiceStyleIds
      );
      // 先頭は startVoicePrefetch で必ず先読み起動済み(深さ>=1)。その in-flight を再利用する。
      const prefetch = _voicePrefetches.get(item);
      _voicePrefetches.delete(item);
      const _synthStart = Date.now(); // v0.1.852 観測: 合成所要(先読み済なら待ち時間=ほぼ0)。
      markVoicePhase(prefetch ? 'await_prefetch' : 'await_synth'); // v0.1.895: 合成待ちで止まったか。
      const boostAtSynth = prefetch ? (Number(prefetch.boostAtSynth) || 0) : comeviewSpeedBoost(congestion.speedBoost);
      const inlineAbort = prefetch ? null : new AbortController();
      if (inlineAbort) _voiceSynthAborts.add(inlineAbort);
      const wav = prefetch
        ? await prefetch.promise
        : await synthesizeVoiceTracked(
            buildMergedVoiceText(item, { maxChars: capVoiceMaxCharsByBoost(boostAtSynth, congestion.maxChars) }),
            {
              ...assigned,
              speedOffset: assigned.speedOffset + boostAtSynth
            },
            { signal: inlineAbort.signal, explicit: hasExplicitVoiceAssignment(item.userKey, _voiceAssignments) }
          ).finally(() => { _voiceSynthAborts.delete(inlineAbort); });
      _voiceDiag.lastSynthMs = Math.max(0, Date.now() - _synthStart);
      markVoicePhase('synth_done'); // v0.1.895: 合成は通過した(ここで止まれば下の continue/再生で詰まり)。
      if (!wav) {
        _voiceDiag.synthNullTotal = (Number(_voiceDiag.synthNullTotal) || 0) + 1;
        publishVoiceDiag();
      }
      if (
        !wav ||
        !_voiceReadingEnabled ||
        generation !== _voiceGeneration ||
        isObsMode() ||
        isNegativeHidden(item.commentText) // 声を作っている間に、出さない設定へ変えた
      ) {
        markVoicePhase('skip_after_synth'); // v0.1.895: 世代変更/無効化等で読まずにスキップした。
        notifyVoiceItemDropped(item);
        if (isStreamedVoice(wav)) wav.cancel(); // 鳴らさないので受け取りもやめる
        continue;
      }

      startVoicePrefetch(generation);
      let objectUrl = '';
      try {
        markVoicePhase('await_playback'); // v0.1.895: 再生待ちに入る(watchdog 付き)。
        // 2026-10-22(P2): 文ごとに最大振幅を揃え、音量設定を掛ける(会場と同じ純関数)。
        // 2026-10-26: 少しずつ届く声は Web Audio で鳴らす(voiceStreamAudio.js・使えなければ丸ごと再生)。
        /** @type {any} */
        let audio = isStreamedVoice(wav) ? createBrowserStreamedAudio(wav, _voiceVolumePercent) : null;
        /** @type {{ peak: number, rms: number } | null} */
        let wholeLevel = null;
        if (!audio) {
          const loud = applyVoiceVolumeToWav(wav, _voiceVolumePercent);
          wholeLevel = measureVoiceWavLevel(loud);
          objectUrl = URL.createObjectURL(new Blob([loud], { type: 'audio/wav' }));
          audio = new Audio(objectUrl);
        }
        // v0.1.1798: 先読みした声は、合成した時の早口のまま焼き固まっている。今の方が詰まっていれば
        //   再生速度で追いつく(会場 VoicePlayer v0.1.1089 と同じ・上げるだけ)。コメビュはこれが無く、
        //   遅れがたまり始めても1〜2件前に決めた速さのまま読み、最初の遅れが会場の2倍(4.6秒)まで伸びた。
        //   少しずつ流す声は速さを変えない(声の高さも変わるため)。
        const playbackRate = isStreamedVoice(wav)
          ? 1.0
          : computeVoicePlaybackRate(boostAtSynth, comeviewSpeedBoost(computeVoiceCongestion(_voiceQueue.length).speedBoost));
        if (playbackRate !== 1.0) {
          audio.preservesPitch = true;
          audio.playbackRate = playbackRate;
        }
        // 2026-10-26計器: 聞こえ方(途切れ・つっかえ・音割れ・小さすぎ)を数える(会場と同じ・再生には触れない)。
        observeVoicePlayback(audio, {
          diag: _voiceDiag,
          playbackRate,
          outPeak: wholeLevel ? wholeLevel.peak : -1,
          outRms: wholeLevel ? wholeLevel.rms : -1,
          targetPeak: voiceTargetPeak(_voiceVolumePercent),
          onRecorded: () => publishVoiceDiag()
        });
        let _playStartAt = -1;
        await new Promise((resolve) => {
          let settled = false;
          // v0.1.883: 再生完了の安全網(watchdog)。'ended'/'error' が一度も来ないケース
          //   (裏タブで Chrome が音声を中断・音声デバイス切替・blob 再生 stall 等)に備える。
          //   これが無いと await が永久 pending=_voicePlaying が true のまま固着し、以降の
          //   drainVoiceQueue() が全て先頭 return=「待機が溜まるのに発話が止まったまま」になる
          //   (実機: 最終発話2234秒前・待機6・合成0ms の固着の真因)。まず固定上限で張り、
          //   メタデータが取れたら 実尺+余裕 に締めて短いクリップを長く待たない。
          /** @type {ReturnType<typeof setTimeout>|null} */
          let watchdog = null;
          const VOICE_PLAYBACK_HARD_CAP_MS = 20000; // 1コメント読み上げがこれを超えることは無い。
          const armWatchdog = (/** @type {number} */ ms) => {
            if (watchdog !== null) clearTimeout(watchdog);
            watchdog = setTimeout(() => {
              // ended/error が来ず安全網で打ち切った=本物の固着回避。観測して状態速報に出す。
              _voiceDiag.playbackTimeoutTotal += 1;
              stop();
            }, Math.max(1000, ms));
          };
          const finish = () => {
            if (settled) return;
            settled = true;
            if (watchdog !== null) { clearTimeout(watchdog); watchdog = null; }
            audio.removeEventListener('ended', finish);
            audio.removeEventListener('error', finish);
            audio.removeEventListener('loadedmetadata', onMeta);
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = '';
            _voiceStopCurrent = null;
            if (typeof item.onAudioEnd === 'function') { try { item.onAudioEnd(); } catch { /* no-op */ } }
            // v0.1.1797: 鳴った長さを「早口なしの長さ」に戻して覚える(早口の床の材料)。
            if (_playStartAt > 0) noteVoicePacePlayed(_voicePaceState, Date.now() - _playStartAt, playbackRate, boostAtSynth);
            resolve();
          };
          const onMeta = () => {
            const dur = Number(audio.duration);
            if (Number.isFinite(dur) && dur > 0) armWatchdog((dur * 1000) / playbackRate + 1500);
          };
          const stop = () => {
            try {
              audio.pause();
            } catch {
              /* no-op */
            }
            finish();
          };
          _voiceStopCurrent = stop;
          audio.addEventListener('ended', finish, { once: true });
          audio.addEventListener('error', finish, { once: true });
          audio.addEventListener('loadedmetadata', onMeta, { once: true });
          audio.addEventListener('playing', () => {
            try { if (typeof item.onAudible === 'function') item.onAudible(); } catch { /* 枠の失敗で再生を止めない */ }
          }, { once: true });
          armWatchdog(VOICE_PLAYBACK_HARD_CAP_MS); // 先に固定上限で必ず張る(メタ未取得でも固着しない)。
          try {
            const playResult = audio.play();
            if (typeof item.onAudioStart === 'function') { try { item.onAudioStart(); } catch { /* no-op */ } }
            try { noteVoiceVoiced(_voiceVoicedState, _liveId, item.userKey); } catch { /* no-op */ }
            _playStartAt = Date.now();
            // 2026-10-22計器(P1): 体感遅延(キュー投入→再生開始)。会場と同じ物差し(コメビュは未計測だった)。
            const _e2eMs = measureVoiceGapMs(item.enqueuedAt, Date.now());
            if (_e2eMs >= 0) {
              _voiceDiag.lastE2eMs = _e2eMs;
              _voiceDiag.e2eAvgMs = computeVoiceE2eAverage(_voiceDiag.e2eAvgMs, _e2eMs);
              recordVoiceE2eSample(_voiceDiag, _e2eMs);
            }
            updateVoiceLagNotice();
            if (playResult && typeof playResult.catch === 'function') {
              playResult.catch((err) => {
                if (err && err.name === 'NotAllowedError') {
                  /*
                   * ★v0.1.1329: ここで読み上げを OFF にしない(会場と同じ修正)。
                   *   ブロックは【この1件が鳴らせなかった】だけで、機能が壊れたわけではない。
                   *   従来は _voiceReadingEnabled=false にしていたため、ユーザーには
                   *   「ONにした直後に戻る」と見えていた(実機報告)。
                   *   ONのまま案内を出し、ページを一度クリックすれば自然に復帰する。
                   */
                  _voiceDiag.audioBlockedTotal = (Number(_voiceDiag.audioBlockedTotal) || 0) + 1;
                  publishVoiceDiag();
                  setVoiceStatus('⚠️ブラウザが音声をブロックしています。ページのどこかを一度クリックすると鳴ります');
                }
                finish();
              });
            }
          } catch {
            finish();
          }
        });
      } catch {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
      if (generation !== _voiceGeneration) break;
      // v0.1.852 観測: 1件 発話完了。最終発話時刻と件数・現在の待機を記録して storage へ。
      _voiceDiag.spokenTotal += 1;
      _voiceDiag.lastSpokenBase = Date.now();
      _voiceDiag.queueNow = _voiceQueue.length;
      _voiceDiag.enabled = _voiceReadingEnabled;
      markVoicePhase('spoke_done'); // v0.1.895: 1件読み上げ完了=正常進行(ここが最新なら固着していない)。
      // v0.1.895: 1件読み上げるたびに番犬を張り直す(次の1件のための新しい窓)。進行している限り発火しない。
      armDrainWatchdog();
      publishVoiceDiag();
    }
  } finally {
    _voicePlaying = false;
    markVoicePhase('drain_exit'); // v0.1.895: ループ正常終了(キュー空 or 無効化)=固着でない。
    updateVoiceLagNotice(); // 待ちが空になったら遅れの一言を消す。
    if (_voiceDrainStuckTimer !== null) { clearTimeout(_voiceDrainStuckTimer); _voiceDrainStuckTimer = null; }
    if (_voiceReadingEnabled && _voiceQueue.length) void drainVoiceQueue();
  }
}


/**
 * v0.1.1804計器: 一度に10件以上が読む列へ来た時の中身(開いて約30秒後に約100件まとめて来て全部
 *   古いと捨てられた原因を、推測でなく数字で分けるため)。番号の無い行・届いてからの経過で
 *   「同じ行の出し直し」か「本当にまとめて届いた」かが分かる。
 * @param {ReadonlyArray<Record<string, any>>} items
 */
function noteVoiceBigBatch(items) {
  const nos = items.map((it) => commentNoOfComeviewRow(it));
  const seenBefore = nos.filter((no) => no && _voiceBatchSeenNos.has(no)).length;
  for (const no of nos) if (no) _voiceBatchSeenNos.add(no);
  if (_voiceBatchSeenNos.size > 2000) _voiceBatchSeenNos.clear();
  if (items.length < 10) return;
  const now = Date.now();
  const ages = items.map((it) => now - Number(it?.at)).filter((a) => Number.isFinite(a));
  _voiceDiag.bigBatchTotal = (Number(_voiceDiag.bigBatchTotal) || 0) + 1;
  _voiceDiag.lastBigBatch = {
    at: now,
    size: items.length,
    noLess: nos.filter((no) => !no).length,
    seenBefore,
    oldestAgeMs: ages.length ? Math.max(...ages) : -1,
    newestAgeMs: ages.length ? Math.min(...ages) : -1
  };
  publishVoiceDiag();
}
/** noteVoiceBigBatch 用: 読む列へ来たことのある番号(同じコメントが2回来ていないかを見る)。 */
const _voiceBatchSeenNos = new Set();
/** v0.1.1805: 読みに回した最大のコメント番号(配信を切り替えたら 0)。 */
let _voiceMaxCommentNo = 0;
/** P5b: 読み上げに回した commentNo(近道と storage 経由の両方から来るので1回だけ読む)。 */
const _voiceReadNos = new Set();

/**
 * P5b(2026-10-29): watch タブから storage を待たずに届いた新着を読み上げへ(表示は今までどおり storage 経由)。
 *   表示が隠れていても読む(隠れている間の storage 分は後で表示だけされ、読み上げは _voiceReadNos で重ならない)。
 */
const _livePush = createComeviewLivePushClient({
  isActive: () => _voiceReadingEnabled && !isObsMode(),
  getLiveId: () => _liveId,
  onRows: (_lv, rows) => {
    if (_paused || !rows.length) return;
    const profiled = Object.keys(_profileCache).length ? applyUserCommentProfileMapToEntries(rows, _profileCache).next : rows;
    const items = buildAllComeviewTimeline(profiled, []).filter((it) => it.kind === 'comment');
    enqueueLiveVoiceItems(filterVisibleComeviewTimeline(items, _ngKeys, _hiddenSigs));
  }
});

/** 本物のコメントを読む列へ(もう片方のページが同じ配信を読んでいれば読まない)。 */
function enqueueLiveVoiceItems(items) {
  if (!_voiceReadingEnabled || !Array.isArray(items) || !items.length) return;
  items = takeUnreadVoiceItems(items, _voiceReadNos, commentNoOfComeviewRow); // P5b: 近道で読んだ分を storage 経由で二度読まない
  if (!items.length) return;
  noteVoiceBigBatch(items);
  // v0.1.1805: 開く前の古いコメントが後からまとめて届いた分は、読み上げ待ちにも届いた件数にも入れない。
  const split = splitVoiceBacklogByCommentNo(items, _voiceMaxCommentNo);
  _voiceMaxCommentNo = split.maxNo;
  if (split.backlog) _voiceDiag.backlogSkipTotal = (Number(_voiceDiag.backlogSkipTotal) || 0) + split.backlog;
  items = split.fresh;
  if (!items.length) { publishVoiceDiag(); return; }
  if (!_voiceReaderLease) { enqueueVoiceTimelineItems(items); return; }
  void _voiceReaderLease.whenMine(_liveId, () => enqueueVoiceTimelineItems(items), () => {
    _voiceDiag.readerYieldTotal = (Number(_voiceDiag.readerYieldTotal) || 0) + items.length;
    publishVoiceDiag();
  });
}

/** 「見守り機能」を ON にしたとき、声の番を待っている分も読まない。 */
function dropHiddenVoiceItems() {
  const hidden = _voiceQueue.filter((q) => isNegativeHidden(q.commentText));
  _voiceQueue = _voiceQueue.filter((q) => !hidden.includes(q));
  for (const item of hidden) {
    _voicePrefetches.get(item)?.abort?.abort();
    _voicePrefetches.delete(item);
    notifyVoiceItemDropped(item);
  }
}

function enqueueVoiceTimelineItems(items) {
  if (!_voiceReadingEnabled || isObsMode() || !Array.isArray(items)) return;
  if (_voiceHushed) {
    items.forEach(notifyVoiceItemDropped);
    return;
  }
  let droppedCount = 0;
  for (const item of items) {
    if (!item || (item.kind !== 'comment' && item.kind !== 'gift')) continue;
    // 2026-12-05 聞き分け: 「読まない」にした人は声にしない(一覧はそのまま・会場 VoicePlayer と同じ部品)。
    const personMode = voicePersonModeForItem(item, _voicePersonModes);
    if (personMode === 'mute') { notifyVoiceItemDropped(item); continue; }
    if (item.kind === 'comment' && isNegativeHidden(item.text)) { notifyVoiceItemDropped(item); continue; } // 一覧に出さないコメントは声にもしない
    // v0.1.699: 名前読みは既定OFF(本文だけ)。ONのときだけ「名前、本文」。名前は一覧と同じくニックネームを先に(comeviewVoiceReadName)。
    const name = _voiceReadNameEnabled ? comeviewVoiceReadName(item, noteForTimelineItem(item)) : '';
    const body = comeviewVoiceBodyOf(item); // ギフトは「ギフト、○○を贈りました。一言」(comeviewInstantRender.js)

    // v0.1.1811: 読む文字が無いときも「鳴らない」と知らせる(会場 VoicePlayer と同じ)。
    if (!buildVoiceReadingText({ name, text: body })) { notifyVoiceItemDropped(item); continue; }
    // 2026-10-22計器(P1): 受信(item.at=capturedAt)→キュー投入。
    const _upstreamMs = measureVoiceGapMs(item.at, Date.now());
    if (_upstreamMs >= 0) {
      _voiceDiag.lastUpstreamMs = _upstreamMs;
      foldVoiceStageEma(_voiceDiag, 'upstreamEmaMs', _upstreamMs);
    }
    _voiceArrivalWindow = foldVoiceArrivalWindow(_voiceArrivalWindow, Date.now(), 1);
    _voiceDiag.arrivalPerMin = _voiceArrivalWindow.arrivalPerMin;
    // v0.1.1861: 混雑(読み上げ待ち2件以上)のときは大事なもの(ギフト・広告・配信者・その配信で
    //   初めてのコメント)だけ読む。吹き出し・一覧はそのまま(会場 VoicePlayer と同じ部品)。
    const userKey = voiceUserKeyForItem(item);
    const importance = applyVoicePersonModeImportance(classifyVoiceImportance({
      kind: item.kind,
      text: item.kind === 'gift' ? '' : body,
      userId: item.userId,
      isModerator: item.isModerator,
      broadcasterUid: broadcasterUidForVoice(),
      firstInLive: !isVoiceNoticeItem(item) && noteVoiceFirstInLiveAfterSeed(_voiceFirstSpeakerState, _liveId, userKey) // 知らせ(レイド等)は初めてにしない
    }), personMode);
    // 2026-12-05: 会場と同じく、配信者への質問・この配信でまだ一度も読まれていない人は混雑中でも読む(点数)。
    const busyScore = scoreVoiceWhenBusy({
      text: item.kind === 'gift' ? '' : body,
      neverVoiced: isVoiceNeverVoiced(_voiceVoicedState, _liveId, userKey)
    });
    if (shouldSkipVoiceWhenBusy({ queueLength: _voiceQueue.length, importance, score: busyScore })) {
      _voiceDiag.busySkipTotal = (Number(_voiceDiag.busySkipTotal) || 0) + 1;
      notifyVoiceItemDropped(item);
      continue;
    }
    if (importance && _voiceQueue.length >= VOICE_BUSY_QUEUE_MIN) {
      _voiceDiag.busyImportantTotal = (Number(_voiceDiag.busyImportantTotal) || 0) + 1;
    }
    const candidate = {
      userKey,
      name,
      body,
      commentText: item.kind === 'comment' ? String(item.text || '') : '',
      count: 1,
      enqueuedAt: Date.now(),
      priority: voicePriorityForImportance(importance),
      // v0.1.1799: 鳴り始め・鳴り終わり・捨てた時の知らせ(試験の1件ごとの記録用・会場 VoicePlayer と同じ名前)。
      onAudioStart: item.onAudioStart,
      onAudioEnd: item.onAudioEnd,
      onDropped: item.onDropped,
      onAudible: () => publishVoiceNowPlaying(typeof chrome !== 'undefined' ? chrome.storage : null, {
        text: item.kind === 'gift' ? body : String(item.text || body),
        name: String(item.nickname || ''),
        userId: String(item.userId || ''),
        key: String(item.key || item.commentNo || ''),
        emotes: item.emotes
      }, _liveId)
    };
    _voiceDiag.voiceEnqueuedTotal = (Number(_voiceDiag.voiceEnqueuedTotal) || 0) + 1; // v0.1.1776計器: 読む列に来た件数
    const merged = mergeRepeatedVoiceItem(_voiceQueue, candidate);
    _voiceQueue = merged.queue;
    if (merged.merged) { notifyVoiceItemDropped(candidate); continue; }
    // v0.1.782: わんコメ(OneComme limitQueue=10)式に、リアルタイム維持の主軸を件数ゲート
    //   (最古drop)に置く。上限 12→8 でラグを有界化(voicePlayer 会場/会話版と揃える)。
    //   時間ゲート(isVoiceItemStale)は安全網に格下げ済み(voiceAgeGate v0.1.782)。
    const pushed = pushVoiceQueue(
      _voiceQueue,
      candidate,
      { max: 8 }
    );
    _voiceQueue = pushed.queue;
    noteVoicePaceArrival(_voicePaceState, candidate.enqueuedAt);
    droppedCount += pushed.dropped.length;
    for (const d of pushed.dropped) notifyVoiceItemDropped(d);
  }
  if (droppedCount > 0) showVoiceSkipped(droppedCount);
  // v0.1.852 観測: 件数ゲート(max:8 最古drop)の drop も間引きに計上=「追いつけず捨てた」傍証。
  //   enabled/queueNow/queueMax も enqueue 時点で更新(発話前でも詰まりが見える)。
  _voiceDiag.staleDropTotal += droppedCount;
  _voiceDiag.enabled = _voiceReadingEnabled;
  _voiceDiag.queueNow = _voiceQueue.length;
  if (_voiceQueue.length > _voiceDiag.queueMax) _voiceDiag.queueMax = _voiceQueue.length;
  publishVoiceDiag();
  // 2026-10-22(P4): 会場(VoicePlayer v0.1.800)に揃え、届いた瞬間に先頭群の合成を起動する。
  //   これまでは再生中に届いた声の合成が、前の声の再生が終わるまで始まらなかった。深さ有界・FIFO不変。
  if (_voiceQueue.length) {
    try { startVoicePrefetch(_voiceGeneration); } catch { /* no-op: 先回し合成の失敗は再生に影響させない */ }
  }
  if (_voiceQueue.length) void drainVoiceQueue();
}

/**
 * 2026-12-14: 読み上げの設定(人ごとの声・名前読み・音量・人ごとの読み方・記号)を【1か所】で当てる。
 *   起動時の読み込みと、ポップアップ・会場・もう1つのコメビュで変えたとき(onChanged)の両方がここを通る。
 *   名前読みの ON/OFF だけ onChanged に無く、別の窓で切り替えても、このコメビュを開き直すまで前の設定で読んでいた。
 *   キーの一覧も1つ(COMEVIEW_VOICE_SETTING_KEYS)なので、起動時だけ読んで追従しない設定が二度とできない。
 * @param {Record<string, unknown>} values 変わったキーだけ(起動時は全キー)。値が undefined なら既定へ戻す。
 */
function applyVoiceSettings(values) {
  const has = (/** @type {string} */ k) => Object.prototype.hasOwnProperty.call(values, k);
  if (has(VOICE_ASSIGNMENTS_KEY)) {
    const next = normalizeVoiceAssignments(values[VOICE_ASSIGNMENTS_KEY]);
    invalidateVoiceAssignmentPrefetches(_voicePrefetches, _voiceAssignments, next);
    _voiceAssignments = next;
  }
  if (has(KEY_VOICE_VOLUME_PERCENT)) _voiceVolumePercent = normalizeVoiceVolumePercent(values[KEY_VOICE_VOLUME_PERCENT]);
  if (has(KEY_VOICE_PERSON_MODES)) _voicePersonModes = voicePersonModeMap(values[KEY_VOICE_PERSON_MODES]);
  if (has(KEY_VOICE_SKIP_SYMBOLS)) setVoiceSymbolSkip(values[KEY_VOICE_SKIP_SYMBOLS]);
  if (has(VOICE_READ_NAME_KEY)) {
    _voiceReadNameEnabled = values[VOICE_READ_NAME_KEY] === true;
    updateVoiceToggle();
  }
}

async function initializeVoiceReading() {
  if (isObsMode()) return;
  let bag = {};
  try {
    // ★v0.1.1321: 有界化(起動経路)。読み上げ設定が取れなくても画面は出す。
    //   既定(読み上げOFF・割当なし)で始まり、後で設定変更を onChanged が拾う。
    bag = await runStorageOpWithTimeout(
      () =>
        chrome.storage.local.get([VOICE_READING_ENABLED_KEY, ...COMEVIEW_VOICE_SETTING_KEYS]),
      COMEVIEW_BOOT_READ_TIMEOUT_MS
    );
  } catch {
    bag = {};
  }
  if (!bag || typeof bag !== 'object') bag = {};
  const boot = /** @type {Record<string, unknown>} */ (bag);
  applyVoiceSettings(Object.fromEntries(COMEVIEW_VOICE_SETTING_KEYS.map((k) => [k, boot[k]])));
  // ?voice=1 で起動された(パネルの「読み上げ」ボタン経由)場合は、保存状態に関わらず読み上げON。
  let forceVoiceOn = false;
  try {
    forceVoiceOn = new URLSearchParams(window.location.search).get('voice') === '1';
  } catch {
    forceVoiceOn = false;
  }
  if (forceVoiceOn || bag[VOICE_READING_ENABLED_KEY] === true) {
    await enableVoiceReading({ persist: forceVoiceOn });
  }
  // 2026-10-26: 決まった形のコメントで読み上げを試す入口(開発版だけ・voiceTestHook.js)。
  wireVoiceTestHook({
    target: 'comeview',
    readUrl: true,
    enqueue: (items) => enqueueVoiceTimelineItems(items),
    getDiag: () => _voiceDiag,
    isIdle: () => !_voicePlaying && _voiceQueue.length === 0,
    prepare: () => { _voiceQueue = []; _voicePrefetches.clear(); }, // 開いた時のさかのぼり分を捨てる
    isVoiceOn: () => _voiceReadingEnabled === true && !_voiceToggleBusy,
    ensureEnabled: async () => _voiceReadingEnabled
  });
}

/**
 * v0.1.674: ?user=<uid>(&uname=<表示名>) で起動されたら詳細パネルを自動で開く。
 * uname が自動生成の「匿名NNN」なら持ち込まない(コメビュ側で同じ番号を再生成する)。
 */
function resolveDetailRequestFromUrl() {
  try {
    const sp = new URLSearchParams(window.location.search);
    const uid = String(sp.get('user') || '').trim();
    if (!uid || uid.length > 128) return null;
    let name = String(sp.get('uname') || '').trim();
    if (/^匿名\d{1,3}$/.test(name)) name = '';
    return { userId: uid, name };
  } catch {
    return null;
  }
}

const AVATAR_COLORS = ['#0f8fd8', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];
function avatarColor(seed) {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
function initial(name) {
  const s = String(name || '').trim();
  return s ? videoAuthorFaceInitial(s) : '★';
}

function copyTextToClipboard(text) {
  // writeText は Promise で失敗する(窓にフォーカスが無い・OBS など)。同期の try では拾えず
  // 予備のコピーに進まなかったので、待って失敗を拾う lib の copyTextWithFallback に任せる。
  return copyTextWithFallback(String(text || ''));
}

// ── NG(非表示)管理 ─────────────────────────────────────────────
function persistNgList() {
  try {
    void chrome.storage.local.set({ [COMEVIEW_NG_STORAGE_KEY]: _ngList });
  } catch {
    /* no-op */
  }
}

function setNgList(next) {
  _ngList = next;
  _ngKeys = new Set(next.map((e) => e.key));
  persistNgList();
  updateNgButton();
  rerenderVisibleFromCache();
  void requestFullRefresh();
}

/** 非表示の設定が変わったら、読み直しを待たずに手元の一覧からその場で描き直す。 */
function rerenderVisibleFromCache() {
  if (!_unfilteredTimeline.length) return;
  renderFullTimeline(
    keepLatestComeviewTimelineItems(
      filterVisibleComeviewTimeline(_unfilteredTimeline, _ngKeys, _hiddenSigs),
      TIMELINE_LIMIT
    ),
    false
  );
}

/** @param {any[]} items */
function rememberUnfilteredTimeline(items, replace) {
  _unfilteredTimeline = keepLatestByTime(replace ? items : _unfilteredTimeline.concat(items), UNFILTERED_TIMELINE_MAX);
}

function addNg(row) {
  const { list, added } = addComeviewNgEntry(_ngList, row, Date.now());
  if (!added) return;
  setNgList(list);
}

function updateNgButton() {
  const btn = document.getElementById('cvBtnNg');
  if (!btn) return;
  const n = _ngList.length;
  btn.textContent = `NG ${n}`;
  btn.style.display = n > 0 ? '' : 'none';
}

async function loadNgList() {
  try {
    // ★v0.1.1321: 有界化(起動経路)。NGリストが取れなくても画面は出す。
    //   ★NGは「出さない」ための設定なので、取れないときに全部出るのは望ましくない。
    //     ただしここで止めると【何も出ない】=より悪い。空で開始し、
    //     下の onChanged / 再読み込みで取れ次第すぐ適用される。
    const bag = await runStorageOpWithTimeout(
      () => chrome.storage.local.get(COMEVIEW_NG_STORAGE_KEY),
      COMEVIEW_BOOT_READ_TIMEOUT_MS
    );
    _ngList = normalizeComeviewNgList(bag?.[COMEVIEW_NG_STORAGE_KEY]);
    _ngKeys = new Set(_ngList.map((e) => e.key));
  } catch {
    _ngList = [];
    _ngKeys = new Set();
  }
  updateNgButton();
}

// ── ユーザーノート(ニックネーム/ラベル/メモ・匿名OK) ─────────────
function saveUserNotePatch(ukey, patch) {
  if (!ukey) return;
  _userNotes = upsertComeviewUserNote(_userNotes, ukey, patch, Date.now());
  refreshRenderedRowNotes();
  try {
    void chrome.storage.local.set({ [COMEVIEW_USER_NOTES_KEY]: _userNotes });
  } catch {
    /* no-op */
  }
}

/** 行の人を見分けるキー(NG・ニックネーム・人ごとの読み上げと同じ決まり)。名前は画面の文字でなく元の表示名から作る。 */
function userKeyForTimelineItem(item) {
  if (!item) return '';
  return comeviewUserKeyForRow({ userId: String(item.userId || '').trim(), name: timelineDisplayName(item) });
}

/** 2026-12-05: ニックネーム(名前の上書き)・ラベル(名前の横の札)を一覧の行にも出す(元の設計 v0.1.667)。 */
function noteForTimelineItem(item) {
  const key = userKeyForTimelineItem(item);
  return key ? _userNotes[key] || null : null;
}

/**
 * ニックネーム・ラベルが変わったとき、出ている行の名前の所だけ書き直す(行を作り直さない=顔の画像がちらつかない)。
 */
function refreshRenderedRowNotes(/** @type {ReadonlySet<string>|null} */ onlyUserIds = null) {
  const listEl = document.getElementById('cvList');
  if (!listEl) return;
  for (const element of listEl.querySelectorAll('[data-cv-key]')) {
    const item = _timelineItemsByKey.get(element.getAttribute('data-cv-key') || '');
    if (!item) continue;
    if (onlyUserIds && !onlyUserIds.has(String(item.userId || '').trim())) continue;
    const nameEl = element.querySelector('.nl-tl-row__name, .nl-tl-gift__name');
    if (!nameEl) continue;
    const template = document.createElement('template');
    template.innerHTML = timelineRowHtml(item).trim();
    const fresh = template.content.querySelector('.nl-tl-row__name, .nl-tl-gift__name');
    if (fresh && fresh.innerHTML !== nameEl.innerHTML) nameEl.innerHTML = fresh.innerHTML;
  }
}

// 匿名の番号が台帳に届いたら(来た直後の人は届く前の仮の番号で描かれている)、その人の行の名前だけ書き直す。
onAnonNumbersChanged((addedIds) => {
  if (addedIds.size) refreshRenderedRowNotes(addedIds);
});

// ── 画面内パネル(ユーザー詳細/NG 管理) ─────────────────────────
/** 開く・閉じるたびに増える番号。読み取りを待つ間にパネルが変わったかを見分ける */
let _panelSerial = 0;

function openPanel(title) {
  const panel = document.getElementById('cvPanel');
  const titleEl = document.getElementById('cvPanelTitle');
  const bodyEl = document.getElementById('cvPanelBody');
  if (!panel || !titleEl || !bodyEl) return null;
  titleEl.textContent = title;
  _panelSerial += 1;
  bodyEl.textContent = '';
  panel.style.display = '';
  return bodyEl;
}

function closePanel() {
  _panelSerial += 1;
  const panel = document.getElementById('cvPanel');
  if (panel) panel.style.display = 'none';
}

/**
 * ユーザー詳細パネル(わんコメ式+追憶独自):
 *   サムネ・名前・ID・コピー・↗ユーザーページ(セット原則)+ニックネーム/ラベル/メモ
 *   (匿名にも付けられる)+この配信での発言一覧(本体アーカイブから・時刻付き)+NG。
 */
async function showUserDetail(row) {
  row = mergeComeviewRowWithProfile(row, _profileCache) || row;
  const ukey = comeviewUserKeyForRow(row);
  if (!ukey || !_liveId) return;
  const label =
    resolveComeviewDisplayName(row, _userNotes, ukey) || row.userId || 'この人';
  const bodyEl = openPanel(`👤 ${label}`);
  if (!bodyEl) return;
  const panelSerial = _panelSerial;

  // --- ヘッダ: サムネ・名前・ID・リンクは「分かる限りセット」で出す ---
  const head = document.createElement('div');
  head.className = 'cv-detail-head';
  noteInfluenceFace(head, row);
  const avatarUrl = resolveComeviewAvatarUrl(row);
  if (avatarUrl) {
    const av = document.createElement('img');
    av.className = 'cv-detail-avatar';
    av.src = avatarUrl;
    av.alt = '';
    if (avatarUrl.startsWith('data:image/svg+xml') && row.userId) {
      upgradeAnonymousAvatarImage(av, row.userId, 64);
    }
    showFaceOnError(av, row.userId);
    head.appendChild(av);
  } else {
    const fb = document.createElement('div');
    fb.className = 'cv-avatar-fallback cv-detail-avatar';
    fb.style.background = avatarColor(row.userId || row.name);
    fb.textContent = initial(label);
    head.appendChild(fb);
  }
  const headBody = document.createElement('div');
  headBody.className = 'cv-detail-head-body';
  const headName = document.createElement('div');
  headName.className = 'cv-detail-name';
  headName.textContent = label;
  const influence = influenceForTimelineItem(row);
  const tag = createInfluenceBadge(document, influence, 'line');
  if (tag) headName.appendChild(tag);
  headBody.appendChild(headName);
  const missing = influence ? '' : influenceMarks().missingText(row);
  if (missing) {
    const none = document.createElement('div');
    none.className = 'cv-detail-id';
    none.textContent = missing;
    headBody.appendChild(none);
  }
  const idLine = document.createElement('div');
  idLine.className = 'cv-detail-id';
  const idText = document.createElement('span');
  // 2026-12-05: ニコ生以外の人は、画面に合わせるための内部の数字(8…)をそのまま出さない・写さない・ニコニコへ飛ばさない。
  //   その人の公開の呼び名(@ハンドル等)とそのサービスの人のページだけを使う(人物タイル・会場の席と同じ決め手)。
  const foreign = row.userId
    ? resolvePersonDisplay(row.userId, { title: '', idLine: `ID: ${row.userId}`, nameLine: '' })
    : null;
  const shownId = foreign ? String(foreign.idLine || '').trim() : String(row.userId || '');
  idText.textContent = shownId ? `ID: ${shownId}` : foreign ? '(ID は公開されていません)' : '(名前のみ・ID なし)';
  idLine.appendChild(idText);
  // 省略した長い ID(UCaaaa…aaaa)は写しても使えないので、そのときは人のページの URL を写す
  const copyValue = shownId && !shownId.includes('…') ? shownId : foreign ? String(foreign.href || '') : '';
  if (copyValue) {
    const cp = document.createElement('button');
    cp.type = 'button';
    cp.className = 'cv-panel-unng';
    cp.textContent = 'コピー';
    cp.title = copyValue === shownId ? 'ID を写す' : 'この人のページの URL を写す';
    cp.addEventListener('click', async () => {
      const r = await copyTextToClipboard(copyValue);
      cp.textContent = r === 'clipboard' || r === 'execCommand' ? 'コピーしました' : 'コピーできませんでした';
      setTimeout(() => { cp.textContent = 'コピー'; }, 1500);
    });
    idLine.appendChild(cp);
  }
  const pageUrl = foreign ? String(foreign.href || '') : comeviewUserPageUrl(row.userId);
  if (pageUrl) {
    const lk = document.createElement('button');
    lk.type = 'button';
    lk.className = 'cv-panel-unng';
    lk.textContent = '↗ ユーザーページ';
    lk.title = foreign ? 'この人のページを開く' : 'ニコニコのユーザーページを開く';
    lk.addEventListener('click', () => {
      try {
        void chrome.tabs.create({ url: pageUrl });
      } catch {
        window.open(pageUrl, '_blank', 'noopener');
      }
    });
    idLine.appendChild(lk);
  }
  // NG(この人を非表示)。一覧の行からではなく詳細から行う(POP 同一描画を崩さない)。
  const ngBtn = document.createElement('button');
  ngBtn.type = 'button';
  ngBtn.className = 'cv-panel-unng';
  ngBtn.textContent = '🚫 非表示';
  ngBtn.title = 'この人のコメントをコメビュで非表示にする(ヘッダの NG から解除可)';
  ngBtn.addEventListener('click', () => {
    addNg(row);
    closePanel();
  });
  idLine.appendChild(ngBtn);
  headBody.appendChild(idLine);
  head.appendChild(headBody);
  bodyEl.appendChild(head);

  // --- ニックネーム/ラベル/メモ(変更したら即保存・匿名にも付けられる) ---
  const note = _userNotes[ukey] || { nickname: '', label: '', memo: '' };
  const form = document.createElement('div');
  form.className = 'cv-detail-form';
  const mkField = (caption, placeholder, value, field, multiline) => {
    const wrap = document.createElement('label');
    wrap.className = 'cv-detail-field';
    const cap = document.createElement('span');
    cap.textContent = caption;
    wrap.appendChild(cap);
    const input = document.createElement(multiline ? 'textarea' : 'input');
    if (!multiline) input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.addEventListener('change', () =>
      saveUserNotePatch(ukey, { [field]: input.value })
    );
    wrap.appendChild(input);
    form.appendChild(wrap);
  };
  mkField(
    'ニックネーム(あなた用のメモ名・匿名にも付けられます)',
    '例: 常連の柿ピーさん',
    note.nickname,
    'nickname',
    false
  );
  mkField('ラベル', '例: 常連 / 初見', note.label, 'label', false);
  mkField('メモ(自分用・画面には出ません)', '', note.memo, 'memo', true);
  bodyEl.appendChild(form);

  // --- この人の読み上げ ふつう/読まない/先に読む(2026-12-05・会場の発言パネルと同じ部品・同じ保存先) ---
  const voiceWho = { userId: String(row.userId || '').trim(), nickname: String(row.name || '').trim() };
  const voiceBox = document.createElement('div');
  voiceBox.className = 'cv-detail-voice';
  const paintVoice = () => {
    voiceBox.innerHTML = voicePersonModeControlHtml(voicePersonModeForItem(voiceWho, _voicePersonModes), escapeHtml);
    voiceBox.querySelector(".nlsb-voice-person").append(createVoicePersonSelect(voiceWho));
  };
  paintVoice();
  voiceBox.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-voice-person-mode]') : null;
    if (!btn) return;
    e.preventDefault();
    const mode = String(btn.getAttribute('data-voice-person-mode') || 'normal');
    void saveVoicePersonMode({ userId: voiceWho.userId, name: voiceWho.nickname }, mode).then((next) => {
      if (!next.key) return;
      _voicePersonModes = voicePersonModeMap(next.value);
      paintVoice();
    }).catch(() => showVoicePersonSaveFailed(voiceBox.querySelector('.nlsb-voice-person')));
  });
  if (comeviewUserKeyForRow({ userId: voiceWho.userId, name: voiceWho.nickname })) bodyEl.appendChild(voiceBox);

  const loading = document.createElement('div');
  loading.className = 'cv-panel-note';
  loading.textContent = 'アーカイブから読み込み中…';
  bodyEl.appendChild(loading);

  // --- この配信での発言一覧(本体アーカイブから・クリック時だけ一度読む) ---
  //   ★時間の上限つき(2026-12-06 実ページ: 記録が混むと「アーカイブから読み込み中…」のまま止まった)。
  //     時間切れのときは直近に描いた記録の行で出す(何も出ないより良い)。
  let rawRows = [];
  let partial = false;
  const shownRows = shownRowsOfCurrentLive(() => _liveId, () => _lastCanonicalRows.concat(_tailRows));
  try {
    const archive = await runStorageOpWithTimeout(
      () => readCanonicalComments(_liveId),
      USER_DETAIL_READ_TIMEOUT_MS
    );
    rawRows = archive.rows;
    partial = !archive.complete;
  } catch {
    partial = true;
  }
  if (panelSerial !== _panelSerial) return; // 待つ間に別の人や別のパネルへ替わった
  if (partial) rawRows = combineCanonicalComeviewRows(rawRows, shownRows());

  const { rows, total, noneShown } = extractUserCommentRows(rawRows, ukey, USER_SPEECH_ROWS_MAX);
  loading.remove();
  const countNote = document.createElement('div');
  countNote.className = 'cv-panel-note';
  countNote.textContent = partial
    ? rows.length ? `読み込めた発言のうち ${rows.length} 件を表示しています` : '記録を読み込めませんでした。もう一度開いてください'
    : total ? `この配信での発言 全 ${total} 件${total > rows.length ? `(新しい ${rows.length} 件を表示)` : ''}`
    : noneShown ? '表示できる発言はありません' : buildNoSpeechNote(row);
  bodyEl.appendChild(countNote);
  const frag = document.createDocumentFragment();
  for (const r of rows) {
    const line = document.createElement('div');
    line.className = 'cv-panel-row';
    const no = document.createElement('span');
    no.className = 'cv-panel-no';
    no.textContent = r.no != null ? `#${r.no}` : '·';
    line.appendChild(no);
    const tx = document.createElement('span');
    tx.className = 'cv-panel-text';
    tx.textContent = r.text;
    line.appendChild(tx);
    const tm = document.createElement('span');
    tm.className = 'cv-panel-time';
    tm.textContent = formatComeviewTime(r.capturedAt);
    line.appendChild(tm);
    frag.appendChild(line);
  }
  bodyEl.appendChild(frag);
  bodyEl.scrollTop = bodyEl.scrollHeight;
}

/** NG 管理パネル(サムネ・名前・ID セット+解除ボタン)。 */
function showNgPanel() {
  const bodyEl = openPanel('🚫 非表示にした人');
  if (!bodyEl) return;
  if (!_ngList.length) {
    const note = document.createElement('div');
    note.className = 'cv-panel-note';
    note.textContent = '非表示中のユーザーはいません';
    bodyEl.appendChild(note);
    return;
  }
  for (const e of [..._ngList].reverse()) {
    const line = document.createElement('div');
    line.className = 'cv-panel-row';
    const uid = e.key.startsWith('u:') ? e.key.slice(2) : '';
    const avatarUrl = resolveComeviewAvatarUrl({ avatar: '', userId: uid });
    if (avatarUrl) {
      const av = document.createElement('img');
      av.className = 'cv-ng-avatar';
      av.src = avatarUrl;
      av.alt = '';
      if (avatarUrl.startsWith('data:image/svg+xml') && uid) {
        upgradeAnonymousAvatarImage(av, uid, 64);
      }
      showFaceOnError(av, uid);
      line.appendChild(av);
    }
    const nm = document.createElement('span');
    nm.className = 'cv-panel-text';
    nm.textContent =
      e.name || resolveComeviewDisplayName({ userId: uid, name: '' }, {}, '') || e.key;
    line.appendChild(nm);
    if (uid) {
      const idSpan = document.createElement('span');
      idSpan.className = 'cv-panel-time';
      idSpan.textContent = uid;
      line.appendChild(idSpan);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cv-panel-unng';
    btn.textContent = '解除';
    btn.addEventListener('click', () => {
      setNgList(removeComeviewNgEntry(_ngList, e.key));
      line.remove();
    });
    line.appendChild(btn);
    bodyEl.appendChild(line);
  }
}

// ── 一覧描画: POP の応援タイムラインと同一パイプライン ─────────────
/**
 * コメント本体を POP の readAllCommentsForLive と同じ決まりで読む:
 *   IDB と チャンク/main を lib/mergeCommentDbRowsWithLocal.js で重ね(同じコメントは chrome.storage の行)、テールを足す。
 * @param {string} lv
 * @returns {ReturnType<typeof readCanonicalCommentsWithTotal>}
 */
async function readCanonicalComments(lv) {
  return readCanonicalCommentsWithTotal(lv, 0);
}

/** 昔 IndexedDB を使った配信の IndexedDB の全件(もう書かれないので、件数と最新の行が同じあいだ使い回す) */
const _canonicalDbCache = { key: '', rows: [] };
/** 1分ごとの読み直しで、前に読んだ小分けを storage から写し直さない */
const _reuseChunks = createChunkReuse();

/**
 * readCanonicalComments と同じ行を、新しい側 recent 件だけ返す(recent=0 なら全件)。
 *   total は「全件を読んだときの行数」と同じ数(重ねたあとの1件ずつの数・lib/comeviewCanonicalRead.js)。
 *   (2026-12-05 遅い PC 計測: 3万行を60秒ごとに1行ずつ読み直すと、CPU 4倍遅い PC では8秒の時間切れになり、
 *    件数がテールの分だけ「94 件」「0 件」へ落ちていた)
 * @param {string} lv
 * @param {number} recent
 * @returns {Promise<{ rows: Array<Record<string, unknown>>, total: number, complete: boolean }>}
 */
async function readCanonicalCommentsWithTotal(lv, recent) {
  // 読めた行だけでも戻るので、各読み口が最後まで進んだかを表示用に覚える。
  let dbComplete = true;
  let localComplete = false;
  let tailComplete = false;
  /** @param {(db: IDBDatabase) => Promise<any>} fn */
  const withDb = async (fn) => {
    if (!isCommentDbAvailable()) return null;
    dbComplete = false;
    const db = await openCommentDb();
    try {
      const result = await fn(db);
      dbComplete = true;
      return result;
    } finally {
      try {
        db.close();
      } catch {
        /* no-op */
      }
    }
  };
  const tKey = tailStorageKey(lv);
  const snapKey = watchSnapshotStorageKey(lv);
  let bag = {};
  const res = await readComeviewCanonicalRows(lv, recent, {
    readDbRecentWithCount: async (n) =>
      (await withDb((db) => readRecentCommentsWithCountForLive(db, lv, n))) || { rows: [], total: 0 },
    readDbAll: () => withDb((db) => readAllCommentsFromDb(db, lv)),
    readLocalRows: async () => {
      const result = await readChunkedComments(lv, commentsStorageKey(lv), _reuseChunks(lv, (keys) => chrome.storage.local.get(keys)));
      localComplete = result.complete;
      return result.rows;
    },
    readTail: async () => {
      bag = (await chrome.storage.local.get([tKey, snapKey])) || {};
      tailComplete = bag[tKey] == null || Array.isArray(bag[tKey]);
      return Array.isArray(bag[tKey]) ? bag[tKey] : [];
    },
    dbCache: _canonicalDbCache,
    fold: _foldMemo.normalize
  });
  let rows = res.rows;
  // 配信開始に vpos を足して保存した行は、読むときだけ vposBaseTime 基準の時刻に(lib/vposBase.js・保存は書き換えない)
  rows = correctBeginBasedVposRowsForSnapshot(rows, bag[snapKey], lv);
  return { rows, total: res.total, complete: dbComplete && localComplete && tailComplete };
}

function updateCommentCount() {
  const countEl = document.getElementById('cvCount');
  if (countEl) countEl.textContent = _canonicalReconciled ? `${_commentCount} 件` : _commentCount ? `一部 ${_commentCount} 件` : '—';
}

/**
 * 現在の全入力を時系列昇順へ統合する。共有 builder の asc+limit は古い側から
 * limit 件を返すため、ここでは全候補を通してから末尾120件へ絞る。
 */
function buildAllComeviewTimeline(comments, gifts) {
  // カードに出る有料の行を外す決まりは comeviewInstantRender.js の buildComeviewTimeline
  return buildComeviewTimeline(comments, gifts, TIMELINE_LIMIT, _profileCache);
}


/** v0.1.2369: コメントごとの話題(いま並んでいる本文から・このPCの中だけ)。 */
/** @type {(text: string) => string} */
let _topicOf = () => '';
/**
 * 2026-12-05: これから描く行も含めた本文で、話題の決め手を作り直す(描く前に1回)。
 *   以前は1行描くたびに「描き終えた行だけ」で作り直していたので、同じ話題でも先に描いた行には札が付かず、
 *   最後の行にだけ付いた(全サービスのコメビュで確認)。
 * @param {readonly any[]} [extraItems] まだ一覧に無い、これから描く行
 * @param {boolean} [replace] true なら extraItems だけで作る(全部作り直すとき)
 */
function primeComeviewTopics(extraItems = [], replace = false) {
  try {
    const items = replace ? [...extraItems] : [..._timelineItemsByKey.values(), ...extraItems];
    _topicOf = buildCommentTopicLabeler(items.filter((it) => it && it.kind !== 'gift').map((it) => String(it.text || '')));
  } catch { _topicOf = () => ''; }
}
function comeviewTopicOf() {
  return _topicOf;
}

function timelineRowHtml(item) {
  return buildTimelineRowHtml(item, {
    defaultAvatar: DEFAULT_TILE_IMG,
    now: Date.now(),
    showMeta: true,
    topicOf: comeviewTopicOf(),
    noteOf: noteForTimelineItem,
    influenceOf: influenceForTimelineItem
  });
}

function influenceForTimelineItem(item) {
  const marks = influenceMarks();
  if (_liveId) marks.setLiveId(_liveId);
  return marks.markFor(item);
}

function rememberTimelineElement(element, item, animate) {
  if (!(element instanceof HTMLElement)) return;
  for (const img of element.querySelectorAll('img.nl-tl-row__avatar, img.nl-tl-gift__avatar')) showFaceOnError(/** @type {HTMLImageElement} */ (img));
  if (!item?.key) return;
  element.dataset.cvKey = item.key;
  if (animate) element.classList.add('cv-row-in');
  _renderedKeys.add(item.key);
  _timelineItemsByKey.set(item.key, item);
}

function forgetTimelineElement(element) {
  if (!(element instanceof HTMLElement)) return;
  const key = element.dataset.cvKey || '';
  if (key) {
    _renderedKeys.delete(key);
    _timelineItemsByKey.delete(key);
  }
  if (_hoverRow === element) hideHoverBar();
}

/**
 * 過去の行を読んでいるときの場所を覚える。返す関数を描いた後に呼ぶと、読んでいた行を同じ高さへ戻す。
 *   読んでいた行が一覧から外れていたら、その下で残っている一番近い行に合わせる。
 * @param {HTMLElement} listEl
 */
function rememberReadingRow(listEl) {
  const listTop = listEl.getBoundingClientRect().top;
  /** @type {[string, number][]} */
  const seen = [];
  for (const el of listEl.querySelectorAll('[data-cv-key]')) {
    const { top, bottom } = el.getBoundingClientRect();
    if (bottom > listTop) seen.push([/** @type {HTMLElement} */ (el).dataset.cvKey || '', top - listTop]);
  }
  return () => {
    const rows = new Map(Array.from(listEl.querySelectorAll('[data-cv-key]'), (el) => [/** @type {HTMLElement} */ (el).dataset.cvKey, el]));
    const kept = seen.find(([key]) => rows.has(key));
    const row = kept && rows.get(kept[0]);
    if (row) listEl.scrollTop += row.getBoundingClientRect().top - listEl.getBoundingClientRect().top - kept[1];
  };
}

/*
 * ★整合(reconcile)を差分で描く。60秒ごとの全再構築が「ちらつき」の正体だった。
 *   (2026-09-03 ユーザー報告「りりーすしたものはちらちらしていました」)
 *
 *   旧: listEl.innerHTML = timeline.map(...) で 120行を毎回作り直す
 *       ⟹ 全 <img>(アバター)が破棄→再取得され、一瞬空白になる。
 *   新: 変化が無ければ【DOMを1バイトも触らない】= img が生き残る = ちらつかない。
 *
 * ★「全再構築を無くす」のではなく「変化が無いときは触らない」が目的。
 *   差分で表現できない形(順序入れ替え・間への挿入・上流の重複)は、判定関数が
 *   reorderNeeded=true を返すので、正直に従来の全再構築へ倒す(rebuildFullTimeline)。
 *
 * ★二重表示(v0.1.671/672)への防波堤: remove する要素は必ず forgetTimelineElement を
 *   通し、_renderedKeys と DOM を【同時に】動かす。_renderedKeys は :1639 の
 *   pickNewComeviewTimelineItems で「もう出したか」の唯一の判定に使われるため、
 *   DOM とズレると同じコメントが2行出る。
 */
function renderFullTimeline(timeline, forceBottom = false) {
  const listEl = document.getElementById('cvList');
  if (!listEl) return;
  const rows = Array.from(listEl.children).filter((element) =>
    element instanceof HTMLElement && element.matches('.nl-tl-row, .nl-tl-gift')
  );
  const domKeys = rows.map((element) => element.dataset.cvKey || '');
  const items = Array.isArray(timeline) ? timeline : [];
  if (_timeBasisChanged) {
    _timeBasisChanged = false;
    rebuildFullTimeline(listEl, items, forceBottom);
    return;
  }
  const diff = domKeys.every((k) => k) ? diffComeviewTimeline(domKeys, items) : null;

  // ★何も変わっていない = 触らない(ここが効くとちらつきが消える)。
  if (diff && !diff.reorderNeeded && diff.unchanged && items.length) return;

  // ★空になる場合は差分で描かない。空状態の <p>(「まだコメントもギフトもありません」)を
  //   出す責務は rebuildFullTimeline 側にあるので、そこへ倒す(空の白紙を作らない)。
  if (diff && !diff.reorderNeeded && items.length > 0) {
    const wasNearBottomD =
      forceBottom ||
      isComeviewNearBottom({
        scrollTop: listEl.scrollTop,
        clientHeight: listEl.clientHeight,
        scrollHeight: listEl.scrollHeight
      });
    const keepReading = wasNearBottomD ? null : rememberReadingRow(listEl);
    if (diff.removeKeys.length) {
      const drop = new Set(diff.removeKeys);
      for (const element of rows) {
        if (!drop.has(element.dataset.cvKey || '')) continue;
        forgetTimelineElement(element); // ★keys と DOM を同時に動かす
        element.remove();
      }
    }
    if (diff.appendItems.length) {
      // ★空状態の <p> を先に外す(appendTimelineItems:1471 と同じ扱い)。
      //   これが残ると「まだありません」の下に行が積まれる。
      const empty = listEl.querySelector('.nl-support-timeline__empty, #cvEmpty');
      if (empty) empty.remove();
      // ★追加は appendTimelineItems と同一手順(新しい描画パスを作らない)。
      const fragment = document.createDocumentFragment();
      primeComeviewTopics(diff.appendItems);
      for (const item of diff.appendItems) {
        const template = document.createElement('template');
        template.innerHTML = timelineRowHtml(item).trim();
        const element = template.content.firstElementChild;
        if (!element) continue;
        rememberTimelineElement(element, item, false);
        fragment.appendChild(element);
      }
      // ★足した行だけ・画面に入れる前に顔を差し替える(appendTimelineItems と同じ理由)。
      upgradeAnonymousAvatarImages(fragment);
      listEl.appendChild(fragment);
    }
    if (wasNearBottomD) {
      listEl.scrollTop = listEl.scrollHeight;
    } else {
      keepReading?.();
    }
    return;
  }

  rebuildFullTimeline(listEl, items, forceBottom);
}

/** ★従来の全再構築(差分で表現できないときのフォールバック)。挙動は据え置き。 */
function rebuildFullTimeline(listEl, timeline, forceBottom) {
  const wasNearBottom =
    forceBottom ||
    isComeviewNearBottom({
      scrollTop: listEl.scrollTop,
      clientHeight: listEl.clientHeight,
      scrollHeight: listEl.scrollHeight
    });
  const keepReading = wasNearBottom ? null : rememberReadingRow(listEl);

  hideHoverBar();
  _renderedKeys.clear();
  _timelineItemsByKey.clear();
  primeComeviewTopics(timeline, true);
  listEl.innerHTML = timeline.length
    ? timeline.map((item) => timelineRowHtml(item)).join('')
    : _canonicalReconciled
      ? '<p class="nl-support-timeline__empty">まだコメントもギフトもありません（記録ONで時系列にたまります）</p>'
      : '<p class="nl-support-timeline__empty">記録を読み込めませんでした。自動で再試行します</p>';

  const elements = Array.from(listEl.children).filter((element) =>
    element.matches('.nl-tl-row, .nl-tl-gift')
  );
  elements.forEach((element, index) =>
    rememberTimelineElement(element, timeline[index], false)
  );
  upgradeAnonymousAvatarImages(listEl);

  if (wasNearBottom) {
    listEl.scrollTop = listEl.scrollHeight;
  } else {
    keepReading?.();
  }
}

/** @param {import('../lib/supportActivityTimeline.js').TimelineItem} item @param {boolean} animate */
function timelineItemElement(item, animate) {
  const template = document.createElement('template');
  template.innerHTML = timelineRowHtml(item).trim();
  const element = template.content.firstElementChild;
  if (element) rememberTimelineElement(element, item, animate);
  return element;
}

/**
 * 過去分を、書かれた時刻の場所に入れる。一覧が埋まっていて、出ているどの行よりも古い行は出さない(件数には入っている)。
 *   Twitch の配信を途中から開くと過去のコメントが数分間届き続け、一番下に足していたので、
 *   いま来たコメントが画面の外へ押し出されて60秒ごとの描き直しまで見えなかった(2026-12-23)。
 * @param {HTMLElement} listEl
 * @param {import('../lib/supportActivityTimeline.js').TimelineItem[]} past 古い順
 */
function insertPastTimelineItems(listEl, past) {
  if (!past.length) return;
  const rows = [...listEl.querySelectorAll('[data-cv-key]')];
  const times = rows.map((el) => Number(_timelineItemsByKey.get(el.getAttribute('data-cv-key') || '')?.at) || 0);
  const places = placePastComeviewItems(times, past, TIMELINE_LIMIT);
  const fragment = document.createDocumentFragment();
  const placed = places.map(({ item, before }) => ({ element: timelineItemElement(item, false), before }));
  for (const { element } of placed) if (element) fragment.appendChild(element);
  upgradeAnonymousAvatarImages(fragment); // 顔の差し替えは画面に入れる前に(appendTimelineItems と同じ)
  for (const { element, before } of placed) if (element) listEl.insertBefore(element, rows[before] || null);
}

function appendTimelineItems(items) {
  const listEl = document.getElementById('cvList');
  if (!listEl || !items.length) return;
  const shouldFollow = isComeviewNearBottom({
    scrollTop: listEl.scrollTop,
    clientHeight: listEl.clientHeight,
    scrollHeight: listEl.scrollHeight
  });
  const empty = listEl.querySelector('.nl-support-timeline__empty, #cvEmpty');
  if (empty) empty.remove();

  const fragment = document.createDocumentFragment();
  primeComeviewTopics(items);
  // さかのぼって読み足した過去分は一番下に足さない(下で、書かれた時刻の場所に入れる)
  const { live, past } = splitPastComeviewItems(items);
  // 一度に TIMELINE_LIMIT 件より多く届いても、画面に残るのは新しい TIMELINE_LIMIT 件だけ(下で古い行を削る)。
  //   作ってすぐ削る行は作らない(読み上げには全件を回す=下の enqueueLiveVoiceItems(items))。
  for (const item of live.length > TIMELINE_LIMIT ? live.slice(live.length - TIMELINE_LIMIT) : live) {
    const element = timelineItemElement(item, true);
    if (element) fragment.appendChild(element);
  }
  // ★顔の差し替えは【足した行だけ】・【画面に入れる前】に行う(2026-12-05 遅い PC 計測)。
  //   以前は足すたびに一覧の全行(最大120)の画像を回り、1枚ごとに画像の幅を読んでいた。画面に入った直後に
  //   幅を読むと配置の計算をその場でやり直させるため、毎秒30件の流れで CPU 4倍遅くするとコメビュが常に
  //   固まっていた(計測: CPU 1倍・30秒でこの回り道だけ 3.2秒)。既に並んでいる行は足したときに済んでいる。
  //   顔の大きさは max(画像の元の幅, 表示幅, 64) で、コメビュの表示幅(36px)は 64 未満=画面に入れる前でも同じ大きさになる。
  upgradeAnonymousAvatarImages(fragment);
  listEl.appendChild(fragment);
  insertPastTimelineItems(listEl, past);
  enqueueLiveVoiceItems(items);

  const rows = listEl.querySelectorAll('[data-cv-key]');
  for (let i = 0; i < rows.length - TIMELINE_LIMIT; i += 1) {
    const oldest = rows[i];
    forgetTimelineElement(oldest);
    oldest.remove();
  }
  if (shouldFollow) listEl.scrollTop = listEl.scrollHeight;
}

function normalizePin(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = safeSlice(String(raw.text || '').trim(), 500);
  if (!text) return null;
  return {
    name: safeSlice(String(raw.name || '').trim(), 200),
    text,
    at: Number(raw.at) || 0
  };
}

function renderPin(raw) {
  const pinBar = document.getElementById('cvPinBar');
  if (!pinBar) return;
  const pin = normalizePin(raw);
  const sig = pin ? JSON.stringify(pin) : '';
  if (sig === _pinShownSig) return;
  _pinShownSig = sig;
  pinBar.textContent = '';
  if (!pin) {
    pinBar.style.display = 'none';
    return;
  }

  const icon = document.createElement('span');
  icon.className = 'cv-pin-icon';
  icon.textContent = '📌';
  pinBar.appendChild(icon);

  const body = document.createElement('div');
  body.className = 'cv-pin-body';
  if (pin.name) {
    const name = document.createElement('span');
    name.className = 'cv-pin-name';
    name.textContent = pin.name;
    body.appendChild(name);
  }
  const text = document.createElement('span');
  text.className = 'cv-pin-text';
  text.textContent = pin.text;
  body.appendChild(text);
  pinBar.appendChild(body);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'cv-pin-close';
  close.textContent = '✕';
  close.title = 'コメピタを解除';
  close.addEventListener('click', () => {
    if (!_liveId) return;
    renderPin(null);
    try {
      void chrome.storage.local.remove(comeviewPinStorageKey(_liveId));
    } catch {
      /* no-op */
    }
  });
  pinBar.appendChild(close);
  pinBar.style.display = '';
}

function savePin(row) {
  if (!_liveId) return;
  const pin = normalizePin({
    name: row.name,
    text: row.text,
    at: Date.now()
  });
  if (!pin) return;
  renderPin(pin);
  try {
    void chrome.storage.local.set({
      [comeviewPinStorageKey(_liveId)]: pin
    });
  } catch {
    /* no-op */
  }
}

async function performFullRefresh(forceBottom) {
  if (!_liveId) return;
  const lv = _liveId;
  if (!_canonicalReconciled) updateCommentCount();
  const tKey = tailStorageKey(lv);
  const giftKey = `nls_gift_events_${lv}`;
  const pinKey = comeviewPinStorageKey(lv);
  const snapKey = watchSnapshotStorageKey(lv);
  let bag = {};
  try {
    // v0.1.784 コメビュ凍結の根治: performFullRefresh は requestFullRefresh の while ループ内で
    //   _fullRefreshRunning=true を張る間に走る。共有 chrome.storage.local(単一 LevelDB)が複数
    //   watch タブの巨大 read-merge-write で stall すると、この get の await が【reject でなく
    //   永久 pending】になり得る(memory storage stall spiral と同根)。try/catch は reject しか
    //   拾えないため、pending だと performFullRefresh が settle せず _fullRefreshRunning が true に
    //   張り付き→processHotSnapshots が常に defer→新着コメントが永久に描画されない(=コメビュ凍結)。
    //   そこで storage read を有界化し、hang したら timeout で reject させ catch→return させる。
    //   次の timerTick(RECONCILE/hot poll)で自然に再試行され、stall が解ければ復帰する。
    bag = await runStorageOpWithTimeout(
      () => chrome.storage.local.get([
        tKey,
        giftKey,
        pinKey,
        snapKey,
        chunkIndexKey(lv),
        COMEVIEW_USER_NOTES_KEY,
        ...PROFILE_CACHE_KEYS
      ]),
      FULL_REFRESH_STORAGE_TIMEOUT_MS
    );
  } catch {
    if (_liveId === lv && !_commentCount) {
      _canonicalReconciled = false;
      updateCommentCount();
      if (!_renderedKeys.size) renderFullTimeline([], forceBottom);
    }
    return;
  }

  if (_liveId !== lv) return;
  const prevTailRows = _tailRows;
  const prevGiftRows = _giftRows;
  setWatchSnapshot(bag[snapKey]);
  _tailRows = fixTailTimes(Array.isArray(bag[tKey]) ? bag[tKey] : []);
  _giftRows = readStoredGiftEvents(bag[giftKey]);
  _userNotes = normalizeComeviewUserNotes(bag[COMEVIEW_USER_NOTES_KEY]);
  _profileCache = normalizeUserCommentProfileMap(profileRawFromBag(bag));
  renderPin(bag[pinKey]);

  // v0.1.784: 正本読み(IDB の件数・行 + chunk get + tail get)も
  //   同じ stall で hang し得る。readCanonicalComments 内の try/catch は reject しか拾わないため、
  //   ここでも有界化して hang を reject に変える。timeout 時は空扱いで描画は進める(テール合流で
  //   直近は出る)→ _fullRefreshRunning を解放することを最優先にする。
  let comments = [];
  /** 全件を読んだときの行数(IndexedDB は数えるだけ・行は新しい側だけ読む) */
  let canonicalTotal = 0;
  let canonicalReadDone = true; // 時間切れでテールだけなら false(その人たちだけ覚えても「初めて」は決めない)
  try {
    const res = await runStorageOpWithTimeout(
      () => readCanonicalCommentsWithTotal(lv, FULL_REFRESH_RECENT_DB_ROWS),
      FULL_REFRESH_STORAGE_TIMEOUT_MS
    );
    comments = res.rows;
    canonicalTotal = res.total;
    canonicalReadDone = res.complete;
  } catch {
    canonicalReadDone = false;
  }
  if (_liveId !== lv) return;
  if (_paused && !forceBottom) {
    // 読んでいる間に一時停止した: 描かずに、再開したら読み直す
    _tailRows = prevTailRows;
    _giftRows = prevGiftRows;
    _refreshAfterPause = true;
    return;
  }
  // v0.1.679: 正本(IDB)が最新テールよりわずかに遅れることがあるので、テールを
  //   重なりを除いて合流させる(整合リフレッシュで直近行が消えるのを防ぐ)。
  const readRows = comments.length;
  comments = comments.concat(pickCommentRowsNotIn(comments, _tailRows));
  canonicalTotal += comments.length - readRows;
  if (!canonicalReadDone && keepsShownOnPartialRead({ shown: _commentCount, shownComplete: _canonicalReconciled, readRows, total: canonicalTotal })) {
    // ★時間切れ(2026-12-05 遅い PC 計測): 一度でも全体を描けていれば、テールだけで描き直さない。
    //   テールだけで描くと件数が「94 件」「0 件」へ落ち、一覧も短くなる。前の件数と一覧を保ったまま
    //   新着は今までどおり差分で足し(下の flushDeferredHotSnapshots / 5秒ごとの確認)、次の整合で読み直す。
    // いま読んだテールは「描いた」扱いにせず、新着の差分として足す(前のテールに戻して後で比べる)
    if (!_deferredTailRows) _deferredTailRows = _tailRows;
    if (!_deferredGiftRows) _deferredGiftRows = _giftRows;
    _tailRows = prevTailRows;
    _giftRows = prevGiftRows;
    _lastReconcileAt = Date.now();
    return;
  }
  if (Object.keys(_profileCache).length) {
    comments = applyUserCommentProfileMapToEntries(comments, _profileCache).next;
  }
  const unfiltered = buildAllComeviewTimeline(comments, _giftRows);
  rememberUnfilteredTimeline(unfiltered, true);
  _lastCanonicalRows = comments;
  _countedRows = null;
  const timeline = keepLatestComeviewTimelineItems(
    filterVisibleComeviewTimeline(unfiltered, _ngKeys, _hiddenSigs),
    TIMELINE_LIMIT
  );
  _commentCount = canonicalTotal;
  _countAtRead = canonicalTotal;
  if (canonicalReadDone) _savedAtRead = savedRowCount(bag[chunkIndexKey(lv)]);
  _canonicalReconciled = canonicalReadDone;
  // v0.1.1804: 初回以外は、この全量描画で初めて出る新しいコメントも読む(下の既出登録より先に拾う)。
  const refreshVoiceItems = _initialVoicesPrimed
    ? pickRefreshVoiceItems(timeline, _seenCommentNos, Date.now(), VOICE_STALE_MS_NORMAL)
    : [];
  renderFullTimeline(timeline, forceBottom);
  // v0.1.679: 全量描画した行の識別子を「既出」に登録(以後の hot append が二重に足さない)。
  for (const item of timeline) {
    if (item.kind === 'gift') continue;
    rememberSeenCommentNo(commentNoOfComeviewRow(item));
  }

  // コメビュ起動直後に無音にならないよう、直近3件を読み上げる（primeEmit）
  const primes = _initialVoicesPrimed ? [] : timeline.slice(Math.max(0, timeline.length - 3));
  // 記録にもう居る人は「この配信で初めてのコメント」ではない(読み直し・途中から開いたあとも混雑中に読まない)。
  if (_liveId === lv) seedVoiceSpeakersInLive(_voiceFirstSpeakerState, lv, voiceSpeakerKeysOfRows(comments, [...refreshVoiceItems, ...primes]));
  if (_liveId === lv && canonicalReadDone) markVoiceSpeakersSeededInLive(_voiceFirstSpeakerState, lv);
  if (refreshVoiceItems.length) {
    _voiceDiag.refreshVoicedTotal = (Number(_voiceDiag.refreshVoicedTotal) || 0) + refreshVoiceItems.length;
    enqueueLiveVoiceItems(refreshVoiceItems);
  }
  if (!_initialVoicesPrimed) {
    _initialVoicesPrimed = true;
    if (primes.length) enqueueLiveVoiceItems(primes);
  }

  pickUnseenComeviewGifts(_giftRows, _seenGiftAtBySig);
  trimSeenGiftSigs();
  updateCommentCount();
  _lastReconcileAt = Date.now();
}

function requestFullRefresh(forceBottom = false) {
  // 一時停止中は一覧を動かさない。開いた直後と配信の切り替え(forceBottom)だけは描く
  if (_paused && !forceBottom) {
    _refreshAfterPause = true;
    return Promise.resolve();
  }
  _fullRefreshRequested = true;
  _fullRefreshForceBottom ||= forceBottom;
  if (_fullRefreshPromise) return _fullRefreshPromise;
  _fullRefreshPromise = (async () => {
    while (_fullRefreshRequested) {
      const nextForceBottom = _fullRefreshForceBottom;
      _fullRefreshRequested = false;
      _fullRefreshForceBottom = false;
      _fullRefreshRunning = true;
      try {
        await performFullRefresh(nextForceBottom);
      } finally {
        _fullRefreshRunning = false;
      }
      await flushDeferredHotSnapshots();
    }
  })().finally(() => {
    _fullRefreshPromise = null;
  });
  return _fullRefreshPromise;
}

/**
 * 新着を探すテールは最新 TAIL_MAX_ROWS 件まで(2026-12-05 遅い PC 計測)。
 *   ニコ生のテールは元からこの件数以下。YouTube 系は記録の更新の知らせが【全件】をテールとして渡してくるため、
 *   知らせのたびに全件(数万行)を前回と突き合わせ、全件から一覧を組み直していた。しかも開いた直後の全件読みの
 *   テール(最新 TAIL_MAX_ROWS 件)と食い違い、古い数千行を「新着」と数えて件数が実際より数千多く出て、
 *   数千行を一度に描いてから120行へ削っていた(1万行の記録で 1回 18秒止まった)。
 *   新着は必ず末尾に来るので、両方を末尾から同じ件数に揃えれば、本当に増えた行だけが新着になる。
 * @param {unknown} rows
 * @returns {any[]}
 */
function capComeviewHotTail(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return list.length > TAIL_MAX_ROWS ? list.slice(list.length - TAIL_MAX_ROWS) : list;
}

function processHotSnapshots(nextTail, nextGifts) {
  // テールの時刻も正本と同じく読むときだけ直す。前のテールも同じ基準で直してから比べる(基準が後から届いても全部を新着と数えない)
  const tail = fixTailTimes(capComeviewHotTail(nextTail));
  const gifts = readStoredGiftEvents(nextGifts);
  if (_paused || document.hidden || _fullRefreshRunning) {
    _deferredTailRows = tail;
    _deferredGiftRows = gifts;
    return;
  }

  // v0.1.679: スナップショット差分のあとに「経路を跨いだ既出」を遮断する。
  //   コメント=commentNo(テール/IDB/再キャプチャで唯一安定)・ギフト=内容sig±90秒。
  //   capturedAt 違いの再キャプチャ複製や、整合リフレッシュ済み行の再appendを防ぐ。
  const prevTail = fixTailTimes(_tailRows);
  const appendedToTail = pickAppendedComeviewSnapshotRows(prevTail, tail, 'comment');
  if (appendedToTail.length) _countedRows ||= createCountedCommentRows(_lastCanonicalRows);
  const addedComments = filterUnseenComeviewComments(_countedRows?.takeNew(appendedToTail) ?? [], _seenCommentNos);
  const addedGifts = pickUnseenComeviewGifts(
    pickAppendedComeviewSnapshotRows(_giftRows, gifts, 'gift'),
    _seenGiftAtBySig
  );
  trimSeenGiftSigs();
  _tailRows = tail;
  _giftRows = gifts;
  if (!addedComments.length && !addedGifts.length) return;
  for (const row of addedComments) rememberSeenCommentNo(commentNoOfComeviewRow(row));

  let profiledTail = tail;
  if (Object.keys(_profileCache).length) {
    profiledTail = applyUserCommentProfileMapToEntries(tail, _profileCache).next;
  }
  const appended = selectAppendedComeviewTimelineItems(
    buildAllComeviewTimeline(profiledTail, gifts),
    addedComments,
    addedGifts
  );
  const unseen = pickNewComeviewTimelineItems(appended, _renderedKeys);
  rememberUnfilteredTimeline(unseen, false);
  _commentCount += unseen.filter((item) => item.kind === 'comment').length;
  appendTimelineItems(
    filterVisibleComeviewTimeline(unseen, _ngKeys, _hiddenSigs)
  );
  updateCommentCount();
}

async function flushDeferredHotSnapshots() {
  if (!_deferredTailRows && !_deferredGiftRows) return;
  const tail = _deferredTailRows || _tailRows;
  const gifts = _deferredGiftRows || _giftRows;
  _deferredTailRows = null;
  _deferredGiftRows = null;
  processHotSnapshots(tail, gifts);
}

/** @param {any} index 本体の目次 */
const savedRowCount = (index) => Number(index?.total) || 0;

async function pollHotSnapshots() {
  if (_paused || document.hidden || !_liveId || _fullRefreshRunning) return;
  const lv = _liveId;
  const tKey = tailStorageKey(lv);
  const giftKey = `nls_gift_events_${lv}`;
  const indexKey = chunkIndexKey(lv);
  try {
    const bag = await chrome.storage.local.get([tKey, giftKey, indexKey]);
    if (_liveId !== lv) return;
    if (
      isFarBehindSavedRows({
        savedNow: savedRowCount(bag[indexKey]),
        savedAtRead: _savedAtRead,
        addedSinceRead: _commentCount - _countAtRead,
        shown: _commentCount
      })
    ) {
      await requestFullRefresh();
      return;
    }
    processHotSnapshots(
      Array.isArray(bag[tKey]) ? bag[tKey] : [],
      bag[giftKey]
    );
  } catch {
    /* 次の onChanged / poll で再試行 */
  }
}

async function timerTick() {
  if (_paused || document.hidden) return;
  if (Date.now() - _lastReconcileAt >= RECONCILE_INTERVAL_MS) {
    await requestFullRefresh();
    return;
  }
  await pollHotSnapshots();
}

function startTimer() {
  if (_timer != null) return;
  _timer = window.setInterval(() => void timerTick(), HOT_POLL_INTERVAL_MS);
}
function stopTimer() {
  if (_timer != null) {
    clearInterval(_timer);
    _timer = null;
  }
}

function hideHoverBar() {
  if (_hoverBar) {
    _hoverBar.classList.remove('is-visible');
    _hoverBar.style.display = 'none';
  }
  _hoverRow = null;
}

function actionDataForTimelineRow(element, item) {
  // 画面の名前はニックネームとラベルで上書きされることがあるので、元の表示名を使う(人のキーがずれない)
  const name =
    (item ? timelineDisplayName(item) : '') ||
    element.querySelector('.nl-tl-row__name, .nl-tl-gift__name')?.textContent?.trim() ||
    '';
  const userId =
    element.getAttribute('data-nl-uid') || String(item?.userId || '').trim();
  let text = '';
  if (item?.kind === 'gift') {
    const itemName = String(item.itemName || 'ギフト').trim();
    const point = Number(item.point) || 0;
    // ニコ生以外はそのサービス本来の単位(amountLabel)。pt は出さない
    const native = typeof item.amountLabel === 'string' ? item.amountLabel.trim() : null;
    text = native !== null
      ? native ? `${itemName}（${native}）` : itemName
      : point > 0 ? `${itemName}（${point.toLocaleString('ja-JP')}pt）` : itemName;
  } else {
    text =
      element.querySelector('.nl-tl-row__text')?.textContent?.trim() ||
      String(item?.text || '').trim();
  }
  return {
    id: String(item?.key || ''),
    no: item?.kind === 'comment' ? item.commentNo : null,
    name,
    text,
    userId,
    avatar: String(item?.avatarUrl || ''),
    selfPosted: item?.selfPosted === true,
    capturedAt: Number(item?.at) || null
  };
}

function positionHoverBar() {
  if (!_hoverBar || !_hoverRow || !_hoverRow.isConnected) {
    hideHoverBar();
    return;
  }
  const rect = _hoverRow.getBoundingClientRect();
  const width = _hoverBar.offsetWidth;
  const height = _hoverBar.offsetHeight;
  const left = Math.max(4, Math.min(window.innerWidth - width - 4, rect.right - width - 4));
  const top = Math.max(4, Math.min(window.innerHeight - height - 4, rect.top + 2));
  _hoverBar.style.left = `${left}px`;
  _hoverBar.style.top = `${top}px`;
}

function showHoverBar(row) {
  if (isObsMode() || !_hoverBar || !(row instanceof HTMLElement)) return;
  const key = row.dataset.cvKey || '';
  const item = _timelineItemsByKey.get(key);
  if (!item) return;
  _hoverRow = row;
  const userId = String(item.userId || '').trim();
  for (const button of _hoverBar.querySelectorAll('button[data-cv-action]')) {
    const action = button.dataset.cvAction;
    button.disabled = (action === 'block' || action === 'person') && !userId;
  }
  _hoverBar.style.display = 'flex';
  _hoverBar.classList.add('is-visible');
  positionHoverBar();
}

function createHoverBar() {
  if (isObsMode() || _hoverBar) return;
  const bar = document.createElement('div');
  bar.className = 'cv-hover-actions';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'コメント操作');
  const actions = [
    ['trash', 'この行を隠す'],
    ['block', 'この人を非表示'],
    ['person', 'この人の詳細'],
    ['copy', '名前と本文をコピー'],
    ['pin', 'コメピタ']
  ];
  for (const [action, label] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.cvAction = action;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = CV_ACTION_ICONS[action];
    bar.appendChild(button);
  }
  bar.addEventListener('mouseenter', () => {
    if (_hoverRow) bar.classList.add('is-visible');
  });
  bar.addEventListener('mouseleave', (event) => {
    if (
      _hoverRow &&
      event.relatedTarget instanceof Node &&
      _hoverRow.contains(event.relatedTarget)
    ) {
      return;
    }
    hideHoverBar();
  });
  bar.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest('button[data-cv-action]')
        : null;
    if (!button || button.disabled || !_hoverRow) return;
    event.preventDefault();
    event.stopPropagation();
    const key = _hoverRow.dataset.cvKey || '';
    const item = _timelineItemsByKey.get(key);
    if (!item) return;
    const row = actionDataForTimelineRow(_hoverRow, item);
    switch (button.dataset.cvAction) {
      case 'trash': {
        const sig = comeviewTimelineItemSignature(item);
        if (sig) _hiddenSigs.add(sig);
        const target = _hoverRow;
        forgetTimelineElement(target);
        target.remove();
        hideHoverBar();
        break;
      }
      case 'block':
        addNg(row);
        hideHoverBar();
        break;
      case 'person':
        void showUserDetail(row);
        hideHoverBar();
        break;
      case 'copy':
        void copyTextToClipboard(buildComeviewCopyText(row));
        hideHoverBar();
        break;
      case 'pin':
        savePin(row);
        hideHoverBar();
        break;
      default:
        break;
    }
  });
  document.body.appendChild(bar);
  _hoverBar = bar;
}

function wireStorageChanges() {
  /*
   * ★v0.1.1321: `if (!_liveId) return;` を撤去し、キーを【毎回 _liveId から引き直す】。
   *
   * ■ なぜ必要か(コメビュが立ち上がらない件の第2の穴)
   *   旧実装は起動時の `_liveId` からキーを closure で固定し、`_liveId` が
   *   空なら【何も配線せずに return】していた。
   *   ＝storage が混んで起動時に liveId を取れないと、**復帰役である
   *     onChanged 自体が張られず、永久に追いつけない**。
   *   ★この関数は「配信が変わったら追従する」ための復帰経路そのものなので、
   *     liveId が未確定のときこそ張っておく必要がある(順序を逆にしていた)。
   *
   * ■ 直し方: キーは listener の中で **その時点の _liveId** から作る。
   *   これで「起動時は空 → 後で switchToLiveId で決まる」でも正しく追従する。
   *   ★二重登録しないよう _storageChangesWired で1回に固定する
   *     (switchToLiveId は _liveId を書き換えるだけでよくなる)。
   */
  if (_storageChangesWired) return;
  _storageChangesWired = true;
  // 影響力の人数は読み出しの口(influenceMarks.js)が控えを見張り、変わったら知らせる
  influenceMarks().subscribe(() => refreshRenderedRowNotes());
  // 計器: コメビュの行の顔にも、人数の控えがある人の札が出ているか(influenceFaceAuditHook.js)
  addInfluenceFaceSource(() => {
    for (const el of document.querySelectorAll('[data-cv-key]')) {
      const item = _timelineItemsByKey.get(/** @type {HTMLElement} */ (el).dataset.cvKey || '');
      if (item) noteInfluenceFace(el, item);
    }
    return [];
  });
  onNegativeVisibilityChange(() => {
    dropHiddenVoiceItems();
    closePanel();
    rerenderVisibleFromCache();
    void requestFullRefresh();
  });
  bindMoodPrefsStorage();
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    // ★キーは固定しない(配信が変わっても同じ listener で追従できる)。
    const tKey = _liveId ? tailStorageKey(_liveId) : '';
    const giftKey = _liveId ? `nls_gift_events_${_liveId}` : '';
    const pinKey = _liveId ? comeviewPinStorageKey(_liveId) : '';
    const snapKey = _liveId ? watchSnapshotStorageKey(_liveId) : '';
    // 時刻の基準が後から届いた: 描き終えた行も直す(新着だけ直すと、前の行と10分ずれて並ぶ)
    if (snapKey && changes[snapKey] && setWatchSnapshot(changes[snapKey].newValue)) void requestFullRefresh();
    // 配信切替に追従(?lv= 明示窓は固定)。watch タブが別配信へ移ったら自動で新配信を読む。
    if (!_explicitLiveId && changes[KEY_LAST_WATCH_URL]) {
      const next = comeviewLiveIdFromUrl(changes[KEY_LAST_WATCH_URL].newValue);
      if (next && next !== _liveId && next !== _liveIdRaw) void switchToLiveId(next);
    }
    maybeReResolveComeviewReadId(changes);
    if (changes[KEY_LIVE_BROADCASTER_CTX]) {
      _broadcasterCtx = normalizeBroadcasterCtx(changes[KEY_LIVE_BROADCASTER_CTX].newValue);
    }
    if (pinKey && changes[pinKey]) renderPin(changes[pinKey].newValue);
    if (changes[COMEVIEW_USER_NOTES_KEY]) {
      _userNotes = normalizeComeviewUserNotes(
        changes[COMEVIEW_USER_NOTES_KEY].newValue
      );
      refreshRenderedRowNotes();
    }
    const changedProfiles = profileRawAfterChanges(_profileCache, changes);
    if (changedProfiles) _profileCache = normalizeUserCommentProfileMap(changedProfiles);
    if (changes[COMEVIEW_NG_STORAGE_KEY]) {
      const next = normalizeComeviewNgList(
        changes[COMEVIEW_NG_STORAGE_KEY].newValue
      );
      if (JSON.stringify(next) !== JSON.stringify(_ngList)) {
        _ngList = next;
        _ngKeys = new Set(next.map((entry) => entry.key));
        updateNgButton();
        rerenderVisibleFromCache();
        void requestFullRefresh();
      }
    }
    if (!isObsMode()) {
      applyVoiceSettings(Object.fromEntries(
        COMEVIEW_VOICE_SETTING_KEYS.filter((k) => changes[k]).map((k) => [k, changes[k].newValue])
      ));
    }
    if (!isObsMode() && changes[VOICE_READING_ENABLED_KEY]) {
      const nextEnabled = changes[VOICE_READING_ENABLED_KEY].newValue === true;
      if (!nextEnabled && _voiceReadingWanted) {
        disableVoiceReading({ persist: false });
        setVoiceStatus('');
      } else if (nextEnabled && !_voiceReadingWanted) {
        void enableVoiceReading({ persist: false });
      }
    }
    // ★キーが未確定(liveId未取得)のうちは本文の更新はしない(空キーで誤爆させない)。
    if ((tKey && changes[tKey]) || (giftKey && changes[giftKey])) {
      processHotSnapshots(
        changes[tKey]
          ? Array.isArray(changes[tKey].newValue)
            ? changes[tKey].newValue
            : []
          : _tailRows,
        changes[giftKey]
          ? Array.isArray(changes[giftKey].newValue)
            ? changes[giftKey].newValue
            : []
          : _giftRows
      );
    }
  });
}

function wireButtons() {
  if (!isObsMode()) {
    const updateBadge = createUpdateBadge(document);
    document.querySelector('.cv-toolbar')?.append(updateBadge.button, updateBadge.panel);
  }
  const btnVoice = document.getElementById('cvBtnVoice');
  if (btnVoice && !isObsMode()) {
    btnVoice.addEventListener('click', () => {
      if (_voiceReadingWanted) {
        disableVoiceReading();
        setVoiceStatus('');
      } else {
        setSoundMuted(false);
        void enableVoiceReading();
      }
    });
    _cvMute = mountMuteButton(btnVoice);
    watchSoundHush(({ quiet }) => {
      if (quiet && !_voiceHushed) stopVoicePlayback();
      _voiceHushed = quiet;
    });
  }
  // v0.1.699: 名前読みトグル(既定OFF・読み上げON時のみ表示)。
  const btnVoiceName = document.getElementById('cvBtnVoiceName');
  if (btnVoiceName && !isObsMode()) {
    btnVoiceName.addEventListener('click', () => {
      _voiceReadNameEnabled = !_voiceReadNameEnabled;
      updateVoiceToggle();
      try {
        void chrome.storage.local.set({ [VOICE_READ_NAME_KEY]: _voiceReadNameEnabled });
      } catch {
        /* no-op */
      }
    });
  }
  /*
   * ★別窓/OBS窓は「前回の大きさと位置」で開く(v0.1.1502)。
   *   従来は必ず 400x640 の決め打ちだったため、OBS のウィンドウキャプチャで
   *   配信画面に重ねる運用だと【開き直すたびに合わせ込みがやり直し】になっていた。
   *   ★保存が無い/壊れている場合は従来と同じ 400x640 に倒れる
   *     (判定は src/lib/comeviewWindowGeometry.js が正本)。
   */
  const openComeviewWindow = async (url) => {
    let saved = null;
    try {
      const bag = await chrome.storage.local.get(KEY_COMEVIEW_WINDOW_GEOMETRY);
      saved = bag?.[KEY_COMEVIEW_WINDOW_GEOMETRY] ?? null;
    } catch {
      // 読めなくても開く(既定サイズに倒れるだけ)。
    }
    const opts = buildComeviewWindowOptions(url, saved);
    try {
      chrome.windows.create(opts);
    } catch {
      window.open(url, '_blank', `width=${opts.width},height=${opts.height}`);
    }
  };
  const btnWin = document.getElementById('cvBtnWindow');
  if (btnWin) {
    btnWin.addEventListener('click', () => {
      void openComeviewWindow(
        chrome.runtime.getURL(`comeview.html?lv=${encodeURIComponent(_liveId)}`)
      );
    });
  }
  const btnObs = document.getElementById('cvBtnObs');
  if (btnObs) {
    btnObs.addEventListener('click', () => {
      void openComeviewWindow(
        chrome.runtime.getURL(`comeview.html?lv=${encodeURIComponent(_liveId)}&obs=1`)
      );
    });
  }
  const btnPause = document.getElementById('cvBtnPause');
  if (btnPause) {
    btnPause.addEventListener('click', () => {
      _paused = !_paused;
      btnPause.textContent = _paused ? '再開' : '一時停止';
      if (!_paused) {
        if (_refreshAfterPause || Date.now() - _lastReconcileAt >= RECONCILE_INTERVAL_MS) {
          _refreshAfterPause = false;
          void requestFullRefresh();
        } else {
          void flushDeferredHotSnapshots();
          void pollHotSnapshots();
        }
      }
    });
  }
  const btnNg = document.getElementById('cvBtnNg');
  if (btnNg) btnNg.addEventListener('click', () => showNgPanel());
  const btnPanelClose = document.getElementById('cvPanelClose');
  if (btnPanelClose) btnPanelClose.addEventListener('click', () => closePanel());

  // 行クリック→ユーザー詳細(POP のタイムラインと同じ data-nl-uid 属性を使う)。
  const listEl = document.getElementById('cvList');
  if (listEl) {
    listEl.addEventListener('mouseover', (event) => {
      const row =
        event.target instanceof Element
          ? event.target.closest('.nl-tl-row, .nl-tl-gift')
          : null;
      if (row && listEl.contains(row)) showHoverBar(row);
    });
    listEl.addEventListener('mouseleave', (event) => {
      if (
        _hoverBar &&
        event.relatedTarget instanceof Node &&
        _hoverBar.contains(event.relatedTarget)
      ) {
        return;
      }
      hideHoverBar();
    });
    listEl.addEventListener('scroll', () => hideHoverBar(), { passive: true });
    listEl.addEventListener('click', (ev) => {
      const t =
        ev.target instanceof Element ? ev.target.closest('[data-nl-uid]') : null;
      if (!t) return;
      ev.preventDefault();
      const uid = t.getAttribute('data-nl-uid') || '';
      if (!uid) return;
      const key = t instanceof HTMLElement ? t.dataset.cvKey || '' : '';
      const item = _timelineItemsByKey.get(key);
      if (item) {
        void showUserDetail(actionDataForTimelineRow(t, item));
        return;
      }
      let uname = t.getAttribute('data-nl-uname') || '';
      if (/^匿名\d{1,3}$/.test(uname)) uname = '';
      void showUserDetail({ name: uname, text: '', userId: uid });
    });
  }
  createHoverBar();
  window.addEventListener('resize', () => hideHoverBar(), { passive: true });
  /*
   * ★窓の形を覚える(v0.1.1502)。次に開くときこの大きさ/位置で開く。
   *   ★保存の可否は pickComeviewGeometryToSave が決める:
   *     最小化(0x0)や極端な値は【保存しない】= 次に潰れた窓が出る事故を防ぐ。
   *   ★resize は連続で飛ぶので 500ms 落ち着いてから1回だけ書く(storage を叩き続けない)。
   */
  let _geometrySaveTimer = 0;
  const saveWindowGeometry = () => {
    const next = pickComeviewGeometryToSave({
      width: window.outerWidth,
      height: window.outerHeight,
      left: window.screenX,
      top: window.screenY
    });
    if (!next) return; // ★最小化中などは覚えない
    try {
      void chrome.storage.local.set({ [KEY_COMEVIEW_WINDOW_GEOMETRY]: next });
    } catch {
      // 保存できなくても表示には影響しない。
    }
  };
  window.addEventListener(
    'resize',
    () => {
      if (_geometrySaveTimer) window.clearTimeout(_geometrySaveTimer);
      _geometrySaveTimer = window.setTimeout(saveWindowGeometry, 500);
    },
    { passive: true }
  );
  // ★閉じる直前にも1回(サイズを変えてすぐ閉じたときに取りこぼさない)。
  window.addEventListener('pagehide', saveWindowGeometry);
}

/** v0.1.1894: 無料の人の OBS 画面の隅の印(サポーターのコードを入れたら次に開いたとき消える)。 */
function applyCreditBadge() {
  void checkCreditBadge({ storage: chrome.storage.local }).then((show) => {
    const el = document.getElementById('cvCredit');
    if (el) el.hidden = !show;
  });
}

async function main() {
  updateCommentCount();
  if (isObsMode()) document.body.classList.add('is-obs');
  applyCreditBadge();
  const urlLiveId = resolveLiveIdFromUrl();
  _explicitLiveId = !!urlLiveId; // ?lv= 明示窓は配信切替に追従しない(固定窓)
  /*
   * ★v0.1.1321: 起動の順序を「まず操作できる画面を出す」に組み替えた。
   *
   * ■ 何が起きていたか(2026-08-11 実機・ユーザー報告「コメビュが立ち上がらない」)
   *   旧: liveId取得 → wireButtons → 読み上げ設定 → NG → **wireStorageChanges** → 全件読み
   *   起動経路の storage read は無制限に待つ実装だったため、backfill 中は最初の await で
   *   止まり、画面は cvLiveMeta が静的既定の「—」・本文「コメントを待っています…」で固着。
   *   ★さらに悪いことに、**復帰役の wireStorageChanges が3つの await の後ろ**にあった。
   *     ＝止まると「後から自動で追いつく」経路すら張られない=永久に立ち上がらない。
   *     (実際は storage が空くと自力で回復した＝壊れてはいなかったが、待たされていた)
   *
   * ■ 直し方(順序と有界化の両方)
   *   1) ボタン配線と **wireStorageChanges を最優先**で張る
   *      ＝storage が詰まっていても操作でき、liveId は後から onChanged で自動追従できる。
   *   2) 各 read は有界化(COMEVIEW_BOOT_READ_TIMEOUT_MS)＝待ち切らない。
   *   3) 設定系(読み上げ/NG)は **await しない**＝画面表示を人質にしない。
   *      取れ次第それぞれが自分で反映する(いずれも冪等)。
   */
  wireButtons();
  wireStorageChanges();
  _liveIdRaw = urlLiveId || (await resolveLiveIdFromStorage());
  _liveId = await resolveComeviewReadId(_liveIdRaw);
  // ★liveId が取れないのは「無い」ではなく「まだ来ていない」ことがある(storage混雑)。
  //   断定せず、待てば来ると伝える(onChanged が拾ったら switchToLiveId が上書きする)。
  paintCvLiveMeta();
  // 設定系は画面表示をブロックしない(失敗しても既定で動く)。
  void initializeVoiceReading();
  void loadBroadcasterCtxForVoice();
  void loadNgList();
  await requestFullRefresh(true);
  // パネルのタイムライン行クリックから ?user= 付きで開かれたら、詳細を自動で開く。
  const detailReq = resolveDetailRequestFromUrl();
  if (detailReq) {
    void showUserDetail({
      id: '',
      no: null,
      name: detailReq.name,
      text: '',
      userId: detailReq.userId,
      avatar: '',
      selfPosted: false,
      capturedAt: null
    });
  }
  startTimer();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopTimer();
    else {
      startTimer();
      if (Date.now() - _lastReconcileAt >= RECONCILE_INTERVAL_MS) {
        void requestFullRefresh();
      } else {
        void flushDeferredHotSnapshots();
        void pollHotSnapshots();
      }
    }
  });
}

void main();
