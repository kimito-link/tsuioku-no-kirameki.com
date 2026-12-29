import { chatSendWasPressed } from '../../src/lib/chat/chatSendConfirm.js';
import { moderationCommandOf } from '../../src/lib/moderationActions.js';
import { storeVideoRecordedCard, readVideoRecordedCard } from './videoRecordedCardStore.js';
// background-entry.js — YouTube Live コメントの IndexedDB 全件記録・配信要約・Offscreen 読み上げ管理 Service Worker
/* global chrome, setTimeout, clearTimeout */

// 開発版が、拡張のフォルダの新しい版に自分で入れ替わる(ニコ生版 v0.1.1802 と同じキットの写し)。
//   git pull で manifest の版が上がれば、2分以内に 🔄 を押したのと同じになる。
import { SELF_UPDATE_ALARM, checkForNewVersion, scheduleSelfUpdateCheck } from '../../src/extension/self-update.js';
import {
  VOICEVOX_BASE_URL,
  probeVoicevoxAlive,
  listVoicevoxStyleIds,
} from '../../src/lib/voicevoxClient.js';
import {
  YT_VOICE_MODES,
  YT_VOICE_AUTO_SELECT_QUEUE_THRESHOLD,
  YT_DEFAULT_STYLE_IDS,
  enqueueYtVoiceItem,
} from '../../src/lib/youtube/ytVoiceQueue.js';
import {
  createYtVoiceAssignLru,
  ytVoiceLruHasWrites,
  ytVoiceLruResolve,
  ytVoiceLruRestoreWrites,
  ytVoiceLruTakeWrites,
} from '../../src/lib/youtube/ytVoiceAssignLru.js';
import { YT_READ_CHUNK_ROWS_BACKGROUND } from '../../src/lib/youtube/ytChunkedRead.js';
import { createChatSaveLanes, createYtChatSaveBatches, mergeChatSaveResults, splitPastChatItems } from '../../src/lib/youtube/ytChatSaveBatch.js';
import { createYtUnwrittenChatRows } from '../../src/lib/youtube/ytUnwrittenChatRows.js';
import { mergeYtStreamSummary, prepareYtCommentsForIdb } from '../../src/lib/youtube/ytStreamStorePolicy.js';
import { classifyYtWatchContentKind, summarizeChannelRecordedLives, ytPlaybackCountForKind } from '../../src/lib/youtube/ytVideoWatchMeta.js';
import { peopleInChannelCommenterIndex } from '../../src/lib/youtube/ytChannelCommenterIndex.js';
import { buildYtVideoWatchCardModel } from '../../src/lib/youtube/ytVideoWatchCard.js';
import { compactVideoWatchCardForStorage } from '../../src/lib/videoWatch/videoWatchCardStorage.js';
import { recordedRowsOrAnyVideoCardRows, videoCommentRowsForStore } from '../../src/lib/videoWatch/videoCommentRows.js';
import {
  VIDEO_ARCHIVE_CAP,
  videoArchiveKey,
  videoArchiveKeyForYoutubeVideo,
  videoArchiveRowsFromRecordRows,
  videoArchiveFromCardWrap,
} from '../../src/lib/videoWatch/videoCommentArchive.js';
import { queueVideoCommentArchive, readVideoCommentArchive } from './ytVideoCommentArchive.js';
import {
  estimateYoutubeSupportSpendJpy,
  estimateStreamerTakeHomeJpy,
  formatEstimatedViewerSpendDisplay,
  formatStreamerTakeHomeDisplay,
} from '../../src/lib/estimatedViewerSpend.js';
import { KEY_YT_CHANNEL_COMMENTERS, KEY_YT_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, VIDEO_WATCH_CARD_KEYS } from '../../src/lib/storageKeys.js';
import { YT_CHAT_STORAGE_FLUSH_MS } from '../../src/lib/youtube/ytLiveRowOrder.js';
import {
  appendYtStreamCommentsIdb,
  resetYtCommentsDb,
  getYtStreamCommentsByVideoId,
  getYtStreamCommentsSince,
  deleteYtCommentsByPks,
  readAllYtCommentKeys,
  deleteYtCommentPksAcrossVideos,
  getYtCommentsByPks,
  markYtStreamCommentsDeletedIdb,
  markYtStreamCommentsDeletedByChannelIdb,
} from './ytIdbStore.js';
import { createYtViewerSampler } from '../../src/lib/youtube/ytViewerSampler.js';
import { YT_CHAT_DELETED_ROWS, ytChatDeletedHintKey, ytMergeChatDeletedHint, ytPersonKeyOfRow } from '../../src/lib/youtube/ytChatDeleted.js';
import { runSwitchLeakCleanupJob } from '../../src/lib/youtube/ytSwitchLeakCleanup.js';
import { pickYtCrossVideoDuplicates } from '../../src/lib/youtube/ytCrossVideoDuplicates.js';
// ニコ生版の background にある、会場とコメビュの受け口(VOICEVOX 中継・読み手の取り合い・窓を開く)の写し
import './background-nico-relay.js';
import {
  OTHER_SERVICE_DIAG_KEYS,
  OTHER_SERVICE_WATCH_TAB_PATTERNS,
  summarizeOtherServiceTabs,
  pickOtherServiceDiags
} from '../../src/lib/mcpDiagDumpServices.js';

globalThis.__nlsMcpDiagServices = {
  OTHER_SERVICE_DIAG_KEYS,
  OTHER_SERVICE_WATCH_TAB_PATTERNS,
  summarizeOtherServiceTabs,
  pickOtherServiceDiags
};

/** 最後に「記録できた」を残した時刻(書きすぎないよう30秒に1回) */
let lastIngestDiagAt = 0;
import { parseYtVideoIdFromUrl } from '../../src/lib/youtube/ytPageMeta.js';
import { videoIdentityFromUrl } from '../../src/lib/videoWatch/videoIdentity.js';
import { isTtFeedUrl } from '../../src/lib/tiktok/ttFeedVideo.js';
import { isRecordingConsentPending } from '../../src/extension/recordingConsentGate.js';
import { readYtRecordingEnabled, ytRecordingStorageKey } from '../../src/lib/youtube/ytRecordingSetting.js';
import { STORAGE_MIRROR_WAIT_MS, createStorageMirror, waitAtMost } from '../../src/lib/storageMirror.js';
import { normalizeCaptureErrorCode } from '../../src/lib/captureErrors.js';
import { platformOfStreamKey, isStreamTabToReload, STREAM_PLATFORM_TAB_URLS } from '../../src/lib/platform/streamPlatform.js';
import { isWwApiUrl } from '../../src/lib/whowatch/wwParse.js';
import { createMxGiftImageResolver } from '../../src/lib/mixch/mxGiftImages.js';
import { pickJapaneseVoices, lightVoiceToneFor } from '../../src/lib/voiceLightFallback.js';
import { LIGHT_VOICE_START_TIMEOUT_MS } from '../../src/lib/voiceLightSpeaker.js';
import { ytLeaderboardSig } from '../../src/lib/youtube/ytLeaderboardSig.js';
import { normalizeSubBoardPayload, subBoardSig, SUB_BOARD_KEY_PREFIX } from '../../src/lib/platform/platformSubBoard.js';
import { ytVoiceAssignPersistDecision, YT_VOICE_ASSIGN_PERSIST_MS } from '../../src/lib/youtube/ytVoiceAssignPersist.js';
import { decideActiveVideoIdWrite } from '../../src/lib/youtube/ytActiveVideoId.js';
import {
  slimSummaryForStorage,
  storageJsonBytes,
  summaryStorageKey,
  verifiedBeforeRetire,
} from '../../src/lib/youtube/ytSplitPersist.js';
import { createSummaryChromeWriter } from '../../src/lib/youtube/summaryChromeWriter.js';
import { capStallPage, freshStallRows } from '../../src/lib/stallTrace.js';
import {
  appendStallRows,
  deleteVoicePeople,
  putSummary,
  putVoicePeople,
  readAllSummaries,
  readAllVoices,
} from '../../src/lib/youtube/ytSplitPersistStore.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { followerSamplesExportEntry } from '../../src/lib/platform/followerSampleStore.js';
import {
  fetchFollowerEndSample,
  followerEndEventFromTabChange,
  followerEndReadForEvent,
  normalizeFollowerEndArm,
  stillOnFollowerLive,
} from '../../src/lib/platform/followerEndRead.js';
import { swStaleDecision } from '../../src/lib/swStaleCheck.js';
import { pruneYtDerivedCaches } from '../../src/lib/youtube/ytDerivedCachePrune.js';
import { shouldRunDerivedCachePrune } from '../../src/lib/derivedCachePrune.js';
import { buildYtRecordWriteError, isYtRecordWriteError, ytStorageWriteErrorKey } from '../../src/lib/youtube/ytRecordWriteError.js';
import { withoutRecordedJewelGifts } from '../../src/lib/youtube/ytJewelGift.js';
import { serveYtHiddenTicks } from '../../src/extension/ytHiddenTimers.js';

serveYtHiddenTicks(chrome);
/** @type {Map<string, string>} 配信 → 最後に書いた公式ランキングの指紋(0.1.1959) */
const lastLeaderboardSig = new Map();
/** @type {Map<string, string>} 配信キー → 前に置いた2つめの順位表の印 */
const lastSubBoardSig = new Map();

const mxGiftImages = createMxGiftImageResolver({
  fetchJson: async (url) => {
    const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`http_${res.status}`);
    return res.json();
  },
  storageGet: async (key) => (await chrome.storage.local.get(key))?.[key],
  storageSet: (bag) => chrome.storage.local.set(bag),
});

// 本体に同梱したとき(scripts/youtube-build.mjs の本体向け束・2026-11-05): 本体の background.js が importScripts で読む。
//   パネルの開き方・offscreen・自分で入れ替わる仕組みは本体のものを使う(ここで触ると本体の動きが変わる)。
/* global NL_YT_MERGED */
const YT_MERGED = typeof NL_YT_MERGED !== 'undefined' && NL_YT_MERGED === true;
/** 横の欄の「記録を ON / OFF」(OFF＝見るだけ・保存しない)。読めなければ ON(ytRecordingSetting.js) */
const ytRecordingOn = () => readYtRecordingEnabled(() => chatSaveSettings.get(), YT_MERGED);
/** コメントを保存するたびに要る設定。chrome.storage が返ってこなくなっても保存を止めないよう、手元の控えを使う(storageMirror.js) */
const chatSaveSettings = createStorageMirror([ytRecordingStorageKey(YT_MERGED), 'yt_voice_settings'], (keys) => chrome.storage.local.get(keys));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') chatSaveSettings.apply(changes);
});

// 2026-12-15「100年後も安全」: 横の欄・会場(ニコ生版の写し)が配信ごとに書く写し・計器(応援レーンの鏡 1つ最大 512KB など)は、
//   ニコ生版の掃除(視聴ページの content)に当たらず、見た配信の数だけ増え続けていた。コメントが届く口から 10 分に1回だけ、
//   今の配信を守って古い分を消す(src/lib/youtube/ytDerivedCachePrune.js)。コメントの記録・配信のまとめは対象外。
let ytDerivedPruneAt = 0;
let ytDerivedPruneBusy = false;
/** 掃除の続き(上限 400 件より多いとき、次の回は前の回に読んだ最後のキーの次から・2026-12-24) */
const ytDerivedPruneSweep = { after: /** @type {string|null} */ (null) };
/** @param {string} videoId コメントが届いた配信(守る) */
function maybePruneYtDerivedCaches(videoId) {
  const now = Date.now();
  if (ytDerivedPruneBusy || !shouldRunDerivedCachePrune(ytDerivedPruneAt, now)) return;
  ytDerivedPruneAt = now;
  ytDerivedPruneBusy = true;
  const protectedLiveIds = [videoId, activeVideoMem].filter(Boolean).map((v) => computePseudoLvForVideoId(String(v)));
  void pruneYtDerivedCaches(chrome.storage.local, { merged: YT_MERGED, protectedLiveIds, nowMs: now, sweep: ytDerivedPruneSweep })
    .catch(() => [])
    .finally(() => {
      ytDerivedPruneBusy = false;
    });
}

// 2026-12-15: コメントの記録(IndexedDB)がやり直しても書けない(容量の上限など)とき、横の欄の「保存に失敗しました」の帯へ出す
//   (src/lib/youtube/ytRecordWriteError.js)。書けたら記録係が書いた印だけを消す(画面が書いた別の失敗は残す)。
/** 記録係の印が残っているかもしれない(起動直後は分からないので1回は確かめる) */
let ytRecordWriteErrorMaybeShown = true;
/** 帯の印を最後に書いた時刻(束ごとに書き直すと、そのたびに画面が描き直すので 30 秒に1回まで) */
let ytRecordWriteErrorAt = 0;
/** @param {unknown} err */
/** 帯の書き込み。消すのは必ずこれが終わってから @type {Promise<unknown>} */
let ytRecordWriteErrorSaved = Promise.resolve();
function noteYtRecordWriteFailed(err) {
  ytRecordWriteErrorMaybeShown = true;
  const now = Date.now();
  if (now - ytRecordWriteErrorAt < 30_000 && now >= ytRecordWriteErrorAt) return;
  ytRecordWriteErrorAt = now;
  ytRecordWriteErrorSaved = Promise.resolve(chrome.storage.local.set({ [ytStorageWriteErrorKey(YT_MERGED)]: buildYtRecordWriteError(err) })).catch(() => {});
}
function noteYtRecordWriteOk() {
  if (!ytRecordWriteErrorMaybeShown) return;
  ytRecordWriteErrorMaybeShown = false;
  ytRecordWriteErrorAt = 0;
  const key = ytStorageWriteErrorKey(YT_MERGED);
  void ytRecordWriteErrorSaved
    .then(() => chrome.storage.local.get(key))
    .then((bag) => (isYtRecordWriteError(bag?.[key]) ? chrome.storage.local.remove(key) : undefined))
    .catch(() => {});
}

// パネルを閉じていても同接を1分ごとに記録する(マーケの同接推移カーブ・ytViewerSampler.js)
const ytViewerSampler = createYtViewerSampler({ merged: YT_MERGED });


/** v0.1.2303: 動画ごとの最後のコメント・投稿者の控え(content が同じ読み取りの中身を省いたときに使う・3 本まで) */
/** @type {Map<string, { videoAuthors: any[], videoComments: any[], version: number }>} */
const videoListsByVideo = new Map();
let lastVideoCardSig = '';
/** v0.1.2329: いまの動画のカードを書いたタブ(同じタブで曲送りしたら、別の窓が前に出ていても書き続ける) @type {number | null} */
let videoCardOwnerTabId = null;

/**
 * 通常動画のカードを書いて会場へ渡す。ライブのコメント保存とは別経路。
 * @param {{ videoId: string, title?: string, viewCount?: number | null, channelId?: string, handle?: string, facts?: any, videoAuthors?: any[], videoComments?: any[], listsVersion?: number, commentFeed?: any, pageSignals?: any, related?: any[], sourceUrl?: string, head?: any }} parts
 */
function publishVideoWatchCard(parts) {
  const videoId = String(parts?.videoId || '').trim();
  if (!videoId) return;
  // v0.1.2303: 中身が前回と同じなら書かない(コメントが1万件あると札が数 MB になる。5秒ごとに書き直さない)。
  //   配信の記録(recorded・livePeople・chatRecorded の件数)の変化は 60 秒ごとの書き直しで拾う。
  //   「全部読む」の読み込み中は 15 秒に 1 回まで(札が大きくなるので、毎回書くと低スペック機で重い)。終わったら最後の分を書く。
  const loadingAll = !!(parts.commentFeed && parts.commentFeed.loading === true && parts.commentFeed.mode === 'all');
  const sig = JSON.stringify([
    videoId, parts.title || '', parts.viewCount ?? null, parts.chatRecorded > 0, parts.facts || null,
    loadingAll ? `loading:${Math.floor(Date.now() / 15_000)}` : (parts.listsVersion || 0),
    loadingAll ? null : (parts.commentFeed || null), parts.pageSignals || null, Math.floor(Date.now() / 60_000),
    (parts.related || []).map((/** @type {any} */ r) => r?.videoId).join(','), parts.head || null, // v0.1.2308: 関連動画・頭が変わったら書く
  ]);
  if (lastVideoCardSig === sig) return;
  lastVideoCardSig = sig;
  void (async () => {
    try {
      if (await isRecordingConsentPending()) {
        lastVideoCardSig = ''; // 同意のあとすぐ書けるようにする
        return;
      }
      const bag = await chrome.storage.local.get([STORAGE_KEYS.STREAM_SUMMARIES, KEY_YT_CHANNEL_COMMENTERS]);
      const recorded = summarizeChannelRecordedLives(bag?.[STORAGE_KEYS.STREAM_SUMMARIES], parts.channelId || '', parts.handle || '');
      const livePeople = peopleInChannelCommenterIndex(bag?.[KEY_YT_CHANNEL_COMMENTERS], parts.channelId || '');
      const spendModel = estimateYoutubeSupportSpendJpy(
        (parts.videoAuthors || []).reduce((/** @type {Record<string, number>} */ acc, a) => {
          const cur = String(a?.currency || '').trim().toUpperCase();
          const n = Number(a?.amount);
          if (cur && Number.isFinite(n) && n > 0) acc[cur] = (acc[cur] || 0) + n;
          return acc;
        }, {}),
      );
      const amounts = spendModel
        ? (parts.videoAuthors || []).reduce((/** @type {Record<string, number>} */ acc, a) => {
            const cur = String(a?.currency || '').trim().toUpperCase();
            const n = Number(a?.amount);
            if (cur && Number.isFinite(n) && n > 0) acc[cur] = (acc[cur] || 0) + n;
            return acc;
          }, {})
        : {};
      const card = buildYtVideoWatchCardModel({
        videoId,
        title: parts.title || '',
        viewCount: parts.viewCount,
        chatRecorded: parts.chatRecorded,
        recorded,
        videoAuthors: parts.videoAuthors || [],
        videoComments: parts.videoComments || [],
        facts: parts.facts || {},
        ...(parts.commentFeed ? { commentFeed: parts.commentFeed } : {}),
        livePeople,
        spend: formatEstimatedViewerSpendDisplay(spendModel),
        takeHome: formatStreamerTakeHomeDisplay('youtube', estimateStreamerTakeHomeJpy('youtube', { amounts })),
        sourceUrl: parts.sourceUrl || '',
        related: parts.related || [],
        head: parts.head || null,
        channelId: parts.channelId || '',
        handle: parts.handle || '',
      });
      const stored = compactVideoWatchCardForStorage(card);
      await chrome.storage.local.set({
        [KEY_YT_VIDEO_WATCH_CARD]: { videoId, at: Date.now(), card: stored, pageSignals: parts.pageSignals || null, ...(parts.commentFeed ? { commentFeed: parts.commentFeed } : {}) },
      });
    } catch {
      /* カードが書けなくても視聴は続く */
    }
  })();
}

/**
 * v0.1.2319(りんく 12-01「記録が — のまま」): 動画のカードの置き場は1つ(yt_video_watch_card_v1)。
 *   裏のタブ・別ウィンドウの YouTube 動画(コメント欄を開いていない)が、見ている動画のカードを上書きし、
 *   横の欄が別の動画の「記録 —・再生数」を出したり、消えたりしていた(実測: 裏の jNQXAC9IVRw が 5 秒おきに上書き)。
 *   書けるのは「いちばん最近前に出した通常ウィンドウの前面タブ」だけ。タブ以外から(内部・テスト)は今までどおり書く。
 *   いつもの見回りの知らせ(YT_STREAM_META)に乗るだけ。タイマー・Observer・通信は足さない。
 * @param {chrome.runtime.MessageSender | undefined} sender
 * @returns {Promise<boolean>}
 */
async function senderIsFrontVideoTab(sender) {
  const tab = sender?.tab;
  if (!tab || typeof tab.id !== 'number') return true;
  if (tab.active !== true) return false;
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    return !win || win.id == null || tab.windowId == null || win.id === tab.windowId;
  } catch {
    return true;
  }
}

/** @param {string} videoId */
function clearVideoWatchCardIfSame(videoId) {
  const vid = String(videoId || '').trim();
  if (!vid) return;
  void (async () => {
    try {
      const bag = await chrome.storage.local.get(KEY_YT_VIDEO_WATCH_CARD);
      if (bag?.[KEY_YT_VIDEO_WATCH_CARD]?.videoId === vid) {
        await chrome.storage.local.remove(KEY_YT_VIDEO_WATCH_CARD);
      }
    } catch {
      /* 消えなくても配信の記録は続く */
    }
  })();
}

const STORAGE_KEYS = Object.freeze({
  STREAM_SUMMARIES: 'yt_stream_summaries',
  ACTIVE_VIDEO_ID: 'yt_active_video_id',
  VOICE_SETTINGS: 'yt_voice_settings',
  VOICE_ASSIGNMENTS: 'yt_voice_assignments',
  VOICE_QUEUE: 'yt_voice_queue',
  VOICE_STATE: 'yt_voice_state',
});

// ★読み上げはニコ生版と同じくコメビュ(comeview.html の「読み上げ」)が担う。YouTube 版に元からあった
//   この裏方の読み上げ(offscreen)も動くと、同じコメントが二重に読まれる(2026-11-04 りんくの実機で確認)。
//   なので裏方は止めておく(仕組みは残す)。
const BACKGROUND_READER_ENABLED = false;

const DEFAULT_VOICE_SETTINGS = Object.freeze({
  enabled: true,
  mode: YT_VOICE_MODES.ALL,
  broadcasterNameOverride: '',
  /** VOICEVOX が追いつかない間 PC の声で読むか: 'auto'(既定) / 'off'(VOICEVOX だけで読む) */
  lightVoice: 'auto',
  availableStyleIds: Array.from(YT_DEFAULT_STYLE_IDS),
});

/**
 * ★v0.1.1968: 人ごとの声の割り当て(yt_voice_assignments・数百KB)の控え。束ごとに storage から読み書きすると
 *   onChanged で全ページへ新旧の値が配られ横の欄が数分止まった(PC 実測)。控えを正にし、変わったときだけ
 *   最短30秒に1回書く(src/lib/youtube/ytVoiceAssignPersist.js)。
 * ★2026-12-15: 来た人を全員覚え続けていた(人数に比例して重く、終わりが無い)。最近来た人だけ上限つきで覚え、
 *   それより前の人はハッシュの声にする(src/lib/youtube/ytVoiceAssignLru.js)。書くのは変わった人と忘れた人だけ。
 * @type {import('../../src/lib/youtube/ytVoiceAssignLru.js').YtVoiceLru | null}
 */
let voiceAssignMem = null;
/**
 * ★v0.1.1970 計器: 30秒の間引きが混んだ配信で効いていない(PC 実測 240秒で46回・間隔1〜14秒)原因を切り分ける。
 *   bootAt が書き込みのたびに変わっていれば service worker の作り直し(控えが毎回空になる)。
 *   SW の devtools から globalThis.__ytVoiceAssignDiag で読む。yt_diag_sw_boot には起動の回数と直近の時刻を残す。
 */
/* global NL_BUILD_ID */
/** このバンドルの build id(esbuild の define・無ければ空) */
const SW_RUNNING_BUILD_ID = typeof NL_BUILD_ID !== 'undefined' ? String(NL_BUILD_ID) : '';
const voiceAssignDiag = { bootAt: Date.now(), now: 0, later: 0, flush: 0, memMissReads: 0, gaps: /** @type {number[]} */ ([]) };
try {
  /** @type {any} */ (globalThis).__ytVoiceAssignDiag = voiceAssignDiag;
  void chrome.storage.local.get('yt_diag_sw_boot').then((bag) => {
    const prev = bag?.yt_diag_sw_boot || {};
    const recent = Array.isArray(prev.recent) ? prev.recent.slice(-19) : [];
    recent.push(voiceAssignDiag.bootAt);
    return chrome.storage.local.set({ yt_diag_sw_boot: { count: (Number(prev.count) || 0) + 1, recent, buildId: SW_RUNNING_BUILD_ID } });
  }).catch(() => {});
  // ★v0.1.1972: 古い中身のまま動いていたら1回だけ読み込み直す(src/lib/swStaleCheck.js)
  void (async () => {
    let diskText = null;
    try {
      const res = await fetch(chrome.runtime.getURL('dist/yt-background.js'), { cache: 'no-store' });
      diskText = res.ok ? await res.text() : null;
    } catch {
      diskText = null;
    }
    const bag = await chrome.storage.local.get('yt_diag_sw_stale').catch(() => ({}));
    const prev = bag?.yt_diag_sw_stale || {};
    const now = Date.now();
    const decision = swStaleDecision({
      runningBuildId: SW_RUNNING_BUILD_ID,
      diskText,
      isStore: Boolean(chrome.runtime.getManifest()?.update_url),
      lastReloadAt: Number(prev.lastReloadAt) || 0,
      now,
    });
    const next = { at: now, decision, running: SW_RUNNING_BUILD_ID, lastReloadAt: decision === 'reload' ? now : Number(prev.lastReloadAt) || 0, reloads: (Number(prev.reloads) || 0) + (decision === 'reload' ? 1 : 0) };
    await chrome.storage.local.set({ yt_diag_sw_stale: next }).catch(() => {});
    if (decision === 'reload') chrome.runtime.reload();
  })().catch(() => {});
} catch {
  /* 計器は失敗しても記録を止めない */
}
let voiceAssignDirty = false;
let voiceAssignWrittenAt = 0;
/** @type {ReturnType<typeof setTimeout> | null} */
let voiceAssignTimer = null;
function scheduleVoiceAssignFlush() {
  if (voiceAssignTimer) return;
  const wait = Math.max(1000, YT_VOICE_ASSIGN_PERSIST_MS - (Date.now() - voiceAssignWrittenAt));
  voiceAssignTimer = setTimeout(() => {
    voiceAssignTimer = null;
    void runSerialized(async () => {
      if (!voiceAssignDirty || !voiceAssignMem) return;
      voiceAssignDirty = false;
      voiceAssignDiag.flush++;
      if (voiceAssignWrittenAt) voiceAssignDiag.gaps = [...voiceAssignDiag.gaps.slice(-19), Date.now() - voiceAssignWrittenAt];
      voiceAssignWrittenAt = Date.now();
      await persistChangedVoices();
    }).catch(() => {
      voiceAssignDirty = true;
    });
  }, wait);
}

/** 並列メッセージによる storage / IndexedDB 競合を防ぐ直列化キュー */
const runSerialized = createSerialJobs();
/** コメントの保存だけの列。chrome.storage を待つ仕事(まとめ・声・取り込み)の後ろに並ばせない(2026-12-25) */
const runChatSave = createSerialJobs();
const ytChatSaveBatches = createYtChatSaveBatches();
const chatSaveLanes = createChatSaveLanes(runChatSave);
/** 書けなかったコメント(配信ごと)。次の束の先頭に足すか、間隔を空けて書き直す(ytUnwrittenChatRows.js) */
const ytUnwrittenChatRows = createYtUnwrittenChatRows();

/** 書けなかったコメントを、次の束を待たずに書き直す(保存の列に並ぶ) @param {string} videoId */
function retryUnwrittenYtChatRows(videoId) {
  void chatSaveLanes.live(async () => {
    const rows = ytUnwrittenChatRows.take(videoId);
    if (!rows.length) return;
    try {
      const res = await appendYtStreamCommentsIdb(videoId, rows, { rejectOwnedElsewhere: true });
      noteYtRecordWriteOk();
      rememberYtCommentOwners(videoId, res);
      scheduleYtChatSummaryFlush({ videoId, itemCount: res.totalCount });
    } catch (err) {
      resetYtCommentsDb();
      ytUnwrittenChatRows.keep(videoId, rows, () => retryUnwrittenYtChatRows(videoId));
      noteYtRecordWriteFailed(err);
    }
  }).catch(() => {});
}

/**
 * 会場からの記録の読み出しは1つずつ。同時に走ると、保存の書き込みがその全部の順番待ちになる。
 * 1つが返ってこなくても、20秒で次へ進む(runSerialized と同じ)。頼んだ側には60秒で失敗を返す(固まった読み出しを待ち続けない)。
 * @type {Promise<unknown>}
 */
let streamReadChain = Promise.resolve();
/** @template T @param {() => Promise<T>} read @returns {Promise<T>} */
function readOneAtATime(read) {
  const started = streamReadChain.then(() => ({
    result: Promise.race([read(), new Promise((_, reject) => setTimeout(() => reject(new Error('read_timeout')), 60000))])
  }));
  streamReadChain = started.then(({ result }) => Promise.race([result.catch(() => {}), new Promise((r) => setTimeout(r, 20000))]));
  return started.then(({ result }) => result);
}

/** @type {Promise<void> | null} */
let creatingOffscreenPromise = null;

/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
/** @type {Record<string, any> | null} */
let summaryMem = null;
let summaryRetireStarted = false;
const summaryChromeWriter = createSummaryChromeWriter({
  write: (id, slim) => chrome.storage.local.set({ [summaryStorageKey(id)]: slim }),
});
let activeVideoMem = '';
let activeVideoSetAt = 0;

/**
 * 前面または見えているタブだけが、いま見ている配信の印を付ける。
 * 印だけを書き、配信のまとめ全体は書かない。
 * @param {any} sender
 * @param {string} videoId
 */
let claimBusy = false;
/** 保存の列から呼ぶとき用。待たない(chrome.tabs・chrome.storage が返ってこなくても保存を止めない)。前のが終わるか20秒たつまで次は頼まない。 */
function claimActiveVideoLater(sender, videoId) {
  if (claimBusy) return;
  claimBusy = true;
  void waitAtMost(claimActiveVideo(sender, videoId), 20_000).then(() => { claimBusy = false; });
}
async function claimActiveVideo(sender, videoId) {
  const nextId = String(videoId || '').trim();
  if (!nextId || nextId === 'live_default') return false;
  const tab = sender?.tab;
  const tabActive = tab?.active === true && typeof tab.id === 'number';
  /** @type {boolean | null} */
  let windowFocused = null;
  if (tabActive) {
    try {
      const focused = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      windowFocused = focused.some((t) => t.id === tab.id);
    } catch {
      windowFocused = null;
    }
  } else {
    windowFocused = false;
  }
  if (!activeVideoMem) {
    try {
      const bag = await chrome.storage.local.get(STORAGE_KEYS.ACTIVE_VIDEO_ID);
      activeVideoMem = String(bag?.[STORAGE_KEYS.ACTIVE_VIDEO_ID] || '');
    } catch {
      activeVideoMem = activeVideoMem || '';
    }
  }
  const now = Date.now();
  const decision = decideActiveVideoIdWrite({
    tabActive,
    windowFocused,
    currentId: activeVideoMem,
    nextId,
    lastSetAt: activeVideoSetAt,
    now,
  });
  if (!decision.write) return false;
  activeVideoMem = nextId;
  activeVideoSetAt = now;
  await chrome.storage.local.set({ [STORAGE_KEYS.ACTIVE_VIDEO_ID]: nextId });
  return true;
}
/** @type {{ t: number, key: string, bytes: number, ms: number }[]} */
const storageWriteRing = [];
/** @type {Record<string, { t: number, dur: number, file: string, domain: string, section: string }[]>} */
const stallByPage = {};

function noteStorageWrite(key, value, ms) {
  storageWriteRing.push({
    t: Date.now(),
    key: String(key || '').slice(0, 80),
    bytes: storageJsonBytes(value),
    ms: Math.max(0, Math.round(Number(ms) || 0)),
  });
  if (storageWriteRing.length > 50) storageWriteRing.splice(0, storageWriteRing.length - 50);
}

try {
  if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
    const origSet = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = (/** @type {any} */ items, /** @type {any} */ cb) => {
      const t0 = Date.now();
      const p = Promise.resolve(origSet(items)).then((res) => {
        const ms = Date.now() - t0;
        if (items && typeof items === 'object') {
          for (const [k, v] of Object.entries(items)) noteStorageWrite(k, v, ms);
        }
        return res;
      });
      if (typeof cb === 'function') {
        p.then((res) => cb(res), () => cb());
        return undefined;
      }
      return p;
    };
  }
} catch {
  /* 計器が包めなくても記録は続ける */
}

/**
 * 声の控えの書き出し待ち(変わった人・忘れた人)だけを IndexedDB へ書く。全員を比べ直さない。
 * 書けなかった分は書き出し待ちへ戻し、次の機会に書く。
 */
async function persistChangedVoices() {
  if (!voiceAssignMem || !ytVoiceLruHasWrites(voiceAssignMem)) return;
  const writes = ytVoiceLruTakeWrites(voiceAssignMem);
  try {
    if (Object.keys(writes.put).length) {
      const res = await putVoicePeople(writes.put);
      if (!verifiedBeforeRetire(res)) throw new Error('voice_put_unverified');
    }
    if (writes.remove.length) await deleteVoicePeople(writes.remove);
  } catch {
    ytVoiceLruRestoreWrites(voiceAssignMem, writes);
    voiceAssignDirty = true;
  }
}

/** 書き出し用に置いた人数の標本の署名。同じ標本では保存しない。 @type {Map<string, string>} */
const followerExportSig = new Map();

/**
 * 人数の標本だけを小さい鍵へ置く。配信要約の IndexedDB 書き込みはしない。
 * 書き出しが要約の読み込みを待っているとき、人数の取得で待たせない。
 * @param {string} videoId
 * @param {any} summary
 */
async function rememberFollowerSamplesForExport(videoId, summary) {
  const entry = followerSamplesExportEntry(videoId, summary);
  if (!entry) return;
  const last = /** @type {{ at?: number, count?: number, rounded?: boolean, raw?: string }} */ (entry.samples[entry.samples.length - 1] || {});
  const sig = `${entry.samples.length}:${last.at}:${last.count}:${last.rounded ? 1 : 0}:${last.raw || ''}`;
  if (followerExportSig.get(videoId) === sig) return;
  followerExportSig.set(videoId, sig);
  try {
    const prevBag = await chrome.storage.local.get(entry.profileKey);
    const prev = prevBag?.[entry.profileKey];
    const profile = prev && typeof prev === 'object' ? { ...prev } : {};
    if (entry.followerCount != null) {
      profile.followerCount = entry.followerCount;
      profile.capturedAt = entry.capturedAt;
    }
    await chrome.storage.local.set({
      [entry.key]: entry.samples,
      [entry.profileKey]: profile,
    });
  } catch {
    followerExportSig.delete(videoId);
  }
}

/** 読み込み中のまとめ(同時に呼ばれても1回だけ読み、全員が同じ入れ物を受け取る) @type {Promise<Record<string, any>> | null} */
let summaryMemLoading = null;
async function ensureSummaryMem() {
  if (summaryMem) return summaryMem;
  // 0.1.2104: 読み込みの途中で呼ばれた人に仮の空の入れ物を渡していた。そこへ書いた配信の情報(題・配信者・同接)は、
  //   読み終えた入れ物に差し替わった時点で消え、次の書き込みで保存からも消えていた(ふわっち e2e が時々30秒待つ・2026-11-12)。
  //   読み込みは1本にまとめ、読み終えるまで全員待たせる。
  if (!summaryMemLoading) {
    summaryMemLoading = loadSummaryMem().finally(() => {
      summaryMemLoading = null;
    });
  }
  return summaryMemLoading;
}

async function loadSummaryMem() {
  /** @type {Record<string, any>} */
  let mem = {};
  try {
    const fromDb = await readAllSummaries();
    if (fromDb && typeof fromDb === 'object') mem = fromDb;
  } catch {
    mem = {};
  }
  try {
    const bag = await chrome.storage.local.get(STORAGE_KEYS.STREAM_SUMMARIES);
    const old = bag?.[STORAGE_KEYS.STREAM_SUMMARIES];
    if (old && typeof old === 'object') {
      let stored = 0;
      let readBack = 0;
      for (const [vid, sum] of Object.entries(old)) {
        if (!sum || typeof sum !== 'object') continue;
        if (mem[vid]) {
          stored += 1;
          readBack += 1;
          continue;
        }
        const res = await putSummary(vid, /** @type {any} */ (sum));
        stored += res.stored;
        readBack += res.readBack;
        if (res.readBack >= res.stored && res.stored === 1) mem[vid] = sum;
      }
      if (verifiedBeforeRetire({ stored, readBack }) && stored > 0) {
        await chrome.storage.local.remove(STORAGE_KEYS.STREAM_SUMMARIES);
      }
    }
  } catch {
    /* 古い一覧が読めなくても、配信ごとの正本は残す */
  }
  if (!summaryRetireStarted) {
    summaryRetireStarted = true;
    setTimeout(() => {
      void (async () => {
        try {
          if (typeof chrome.storage.local.getKeys !== 'function') return;
          const keys = await chrome.storage.local.getKeys();
          const hit = (Array.isArray(keys) ? keys : []).filter((k) => /nls_comments_lv/.test(String(k))).slice(0, 3);
          await retireVerifiedPseudoCommentKeys(hit);
        } catch {
          /* 消せなくても記録は残る */
        }
      })();
    }, 5000);
  }
  summaryMem = mem;
  return summaryMem;
}

/**
 * @param {string} videoId
 * @param {any} summary
 */
/** 配信ごとの、まとめを IndexedDB に最後に書いた時刻 @type {Map<string, number>} */
const summaryIdbAt = new Map();
const YT_SUMMARY_IDB_MIN_GAP_MS = 30_000;

async function publishOneSummary(videoId, summary) {
  const id = String(videoId || '').trim();
  if (!id || !summary) return;
  const mem = await ensureSummaryMem();
  const justEnded = !!summary.endedAt && !mem[id]?.endedAt;
  mem[id] = summary;
  const now = Date.now();
  // 0.1.2084: IndexedDB への書き込みは1配信あたり30秒に1回まで(終わった配信はすぐ)。
  //   同じ origin の記録(数百MB)ごと LevelDB の整理が走るので、数秒ごとに書くと書き直しが膨らむ(実測 20分で約420MB)。
  //   いまのまとめはメモリ(summaryMem)が正本で、画面にはすぐ届く。
  if (justEnded || now - (summaryIdbAt.get(id) || 0) >= YT_SUMMARY_IDB_MIN_GAP_MS) {
    summaryIdbAt.set(id, now);
    try {
      await putSummary(id, summary);
    } catch {
      /* IndexedDB が書けなくても、画面への小さい知らせは続ける */
    }
  }
  const slim = slimSummaryForStorage(summary);
  if (!slim || !summaryStorageKey(id)) return;
  await summaryChromeWriter.publish(id, slim);
}

/**
 * 疑似 lv の巨大なコメント鍵は、IndexedDB の件数を読み戻してから消す。
 * @param {string[]} keys
 */
async function retireVerifiedPseudoCommentKeys(keys) {
  const list = Array.isArray(keys) ? keys : [];
  for (const key of list) {
    const m = /(?:^|:)nls_comments_(lv\d+)/.exec(String(key || ''));
    if (!m) continue;
    const lv = m[1];
    let matched = '';
    const mem = summaryMem || {};
    for (const vid of Object.keys(mem)) {
      if (computePseudoLvForVideoId(vid) === lv) {
        matched = vid;
        break;
      }
    }
    if (!matched) continue;
    const bag = await chrome.storage.local.get(key);
    const rows = bag?.[key];
    const storageCount = Array.isArray(rows) ? rows.length : 0;
    let idbCount = 0;
    try {
      const items = await getYtStreamCommentsByVideoId(matched);
      idbCount = Array.isArray(items) ? items.length : 0;
    } catch {
      continue;
    }
    if (!verifiedBeforeRetire({ stored: storageCount, readBack: idbCount })) continue;
    await chrome.storage.local.remove(key);
  }
}

/**
 * コメントの束ごとに配信一覧を書き直すと、画面側が全件を組み立て直して固まる。
 * 最初の1回はすぐ書き、そのあとは間隔を空けてまとめる。書く直前に一覧を読み直す。
 * @type {Map<string, { chatFilterLabel: string, itemCount: number, voiceQueue: any[] | null, voiceState: any | null, assignments: any | null }>}
 */
const pendingChatFlush = new Map();
/** @type {ReturnType<typeof setTimeout> | 0} */
let chatFlushTimer = 0;
let chatFlushNotBefore = 0;

/**
 * @param {{ videoId: string, chatFilterLabel?: string, itemCount: number, voiceQueue: any[] | null, voiceState: any | null, assignments: any | null }} patch
 */
function scheduleYtChatSummaryFlush(patch) {
  const prev = pendingChatFlush.get(patch.videoId);
  pendingChatFlush.set(patch.videoId, {
    chatFilterLabel: patch.chatFilterLabel || prev?.chatFilterLabel || '',
    itemCount: patch.itemCount,
    voiceQueue: patch.voiceQueue || prev?.voiceQueue || null,
    voiceState: patch.voiceState || prev?.voiceState || null,
    assignments: patch.assignments || prev?.assignments || null,
  });
  if (chatFlushTimer) return;
  const wait = Math.max(0, chatFlushNotBefore - Date.now());
  chatFlushTimer = setTimeout(() => {
    chatFlushTimer = 0;
    chatFlushNotBefore = Date.now() + YT_CHAT_STORAGE_FLUSH_MS;
    void runSerialized(async () => {
      const batch = [...pendingChatFlush.entries()];
      pendingChatFlush.clear();
      if (!batch.length) return;
      const summaries = await ensureSummaryMem();
      /** @type {Record<string, any>} */
      const updates = {};
      for (const [videoId, row] of batch) {
        summaries[videoId] = mergeYtStreamSummary(
          summaries[videoId],
          {
            videoId,
            chatFilterLabel: row.chatFilterLabel || undefined,
            itemCount: row.itemCount,
          },
          Date.now(),
        );
        await publishOneSummary(videoId, summaries[videoId]);
        if (row.voiceQueue) updates[STORAGE_KEYS.VOICE_QUEUE] = row.voiceQueue;
        if (row.voiceState) updates[STORAGE_KEYS.VOICE_STATE] = row.voiceState;
        if (row.assignments) await persistChangedVoices();
      }
      if (Object.keys(updates).length) await chrome.storage.local.set(updates);
    });
  }, wait);
}

/** 仕事を1つずつ順に走らせる列を作る。 @returns {(fn: () => any) => Promise<any>} */
function createSerialJobs() {
  let chain = Promise.resolve();
  return (fn) => {
    // 1つの仕事が返ってこなくても(保存の待ちが固まる等)、後ろの仕事を止めない。20秒で次へ進む。
    const guarded = () =>
      Promise.race([
        Promise.resolve().then(fn),
        new Promise((_, reject) => setTimeout(() => reject(new Error('job_timeout')), 20000)),
      ]);
    const next = /** @type {Promise<any>} */ (chain.then(guarded, guarded));
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };
}

/**
 * サイドパネルを閉じていても VOICEVOX 再生を継続するための Offscreen Document を起動・維持する。
 * @returns {Promise<boolean>}
 */
async function ensureOffscreenDocument() {
  try {
    if (YT_MERGED) return false; // offscreen は1つだけ=本体のもの(YouTube の読み上げはコメビュが担う)
    if (!chrome?.offscreen?.createDocument) return false;
    if (chrome.runtime?.getContexts) {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
      });
      if (Array.isArray(contexts) && contexts.length > 0) {
        return true;
      }
    } else if (typeof chrome.offscreen.hasDocument === 'function') {
      const has = await chrome.offscreen.hasDocument();
      if (has) return true;
    }

    if (!creatingOffscreenPromise) {
      creatingOffscreenPromise = chrome.offscreen
        .createDocument({
          url: 'offscreen.html',
          reasons: ['AUDIO_PLAYBACK'],
          justification:
            'サイドパネルを閉じていても VOICEVOX によるチャット読み上げ音声を再生し続けるため',
        })
        .catch((err) => {
          const msg = String(err?.message || err || '');
          if (!msg.includes('Only a single offscreen')) {
            throw err;
          }
        })
        .finally(() => {
          creatingOffscreenPromise = null;
        });
    }
    await creatingOffscreenPromise;
    return true;
  } catch {
    return false;
  }
}

/**
 * Offscreen Document へ読み上げキュー消化の合図を送る。
 */
async function nudgeOffscreenDrain() {
  const ready = await ensureOffscreenDocument();
  if (!ready) return;
  try {
    chrome.runtime.sendMessage({ type: 'YT_OFFSCREEN_DRAIN' }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // ignore
  }
}

/**
 * 送信元タブ URL から videoId (`v=`) を抽出するフォールバック。
 * @param {any} sender
 * @returns {string}
 */
function extractVideoIdFromSender(sender) {
  // 上の枠の sender.url は読み込んだときの URL のまま。動画を移ったあとは前の動画になるので、タブの今の URL を使う
  if (sender?.frameId === 0) return parseYtVideoIdFromUrl(String(sender.tab?.url || sender.url || ''));
  return parseYtVideoIdFromUrl(String(sender?.url || '')) || parseYtVideoIdFromUrl(String(sender?.tab?.url || ''));
}

/**
 * PC に入っている日本語の声(chrome.tts・Windows では Haruka / Ayumi / Ichiro など)。
 * @returns {Promise<{ name: string, lang: string }[]>}
 */
async function getJapaneseTtsVoices() {
  if (!chrome?.tts?.getVoices) return [];
  const raw = await new Promise((resolve) => {
    try {
      chrome.tts.getVoices((vs) => resolve(Array.isArray(vs) ? vs : []));
    } catch {
      resolve([]);
    }
  });
  return pickJapaneseVoices(
    /** @type {any[]} */ (raw).map((v) => ({
      name: String(v.voiceName || ''),
      voiceURI: String(v.voiceName || ''),
      lang: String(v.lang || ''),
      localService: v.remote === false, // ネットの声はコメントを外へ送るので使わない(pickJapaneseVoices)
    })),
  );
}

/**
 * 1件を PC の声で読み、読み終わる(か打ち切る)まで待つ。人ごとの声・高さ・速さは lightVoiceToneFor。
 * @param {string} text
 * @param {string} userKey
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
async function speakLightTts(text, userKey) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, reason: 'empty' };
  const voices = await getJapaneseTtsVoices();
  if (!voices.length) return { ok: false, reason: 'no-voice' };
  const tone = lightVoiceToneFor(userKey, voices.length);
  const voice = voices[tone.voiceIndex % voices.length];
  return new Promise((resolve) => {
    let started = false;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: started, reason: started ? '' : 'not-started' });
    };
    const giveUp = () => {
      try {
        chrome.tts.stop();
      } catch {
        // no-op
      }
      finish();
    };
    // 読み終わりの見積もりは鳴り始めてから数える(voiceLightSpeaker.js と同じ)
    let timer = setTimeout(giveUp, LIGHT_VOICE_START_TIMEOUT_MS);
    try {
      chrome.tts.speak(
        t,
        {
          voiceName: voice.name,
          lang: voice.lang || 'ja-JP',
          pitch: tone.pitch,
          rate: tone.rate,
          enqueue: false,
          onEvent: (ev) => {
            if (ev.type === 'start') {
              started = true;
              clearTimeout(timer);
              timer = setTimeout(giveUp, t.length * 400 + 5000);
            } else if (['end', 'interrupted', 'cancelled', 'error'].includes(ev.type)) {
              if (ev.type === 'end') started = true;
              finish();
            }
          },
        },
        () => {
          if (chrome.runtime.lastError) finish();
        },
      );
    } catch {
      finish();
    }
  });
}

/**
 * サイドパネルのコメントを、その配信を開いているタブのチャット欄へ渡して送信させる。
 * @param {string} videoId
 * @param {string} text
 */
async function relayCommentToChatFrame(videoId, text) {
  const video = await relayToVideoCommentTab(videoId, text);
  if (video) return video;
  return relayToChatFrame(videoId, { type: 'YT_SEND_COMMENT_TO_FRAME', videoId, text });
}

/**
 * 2026-12-19: 動画・録画を開いているタブなら、チャット欄でなくその動画のコメント欄へ書く(ページ側は venue-inline-entry.js →
 *   videoCommentPost.js)。ライブ中の YouTube などページが「動画ではない」と答えたら null(チャット欄へ送る従来の道へ)。
 * @param {string} videoKey 動画の身元の鍵(videoIdentityFromUrl の key・YouTube は動画 id)
 * @param {string} text
 * @returns {Promise<{ ok: boolean, reason?: string } | null>}
 */
async function relayToVideoCommentTab(videoKey, text) {
  if (!videoKey) return null;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return null;
  }
  const hits = tabs
    .filter((t) => typeof t.id === 'number' && (videoIdentityFromUrl(String(t.url || ''))?.key === videoKey || (videoKey.startsWith('ttvid:') && isTtFeedUrl(t.url))))
    .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
  for (const t of hits) {
    try {
      const res = await chrome.tabs.sendMessage(/** @type {number} */ (t.id), { type: 'NL_POST_VIDEO_COMMENT', videoKey, text }, { frameId: 0 });
      if (res && res.reason !== 'not-video') return res;
    } catch {
      // そのタブに会場の入口がまだ無い(読み込み中)
    }
  }
  return null;
}

/**
 * BAN・タイムアウト(Twitch・Kick のチャットのコマンド)/ その人のコメントのメニューを開く(YouTube)。
 * 相手のサービスと、いま開いている配信のサービスが違えば何もしない(別のサービスのチャットにコマンドを打たない)。
 * @param {string} videoId 配信キー
 * @param {string} action
 * @param {any} target moderationActions の ModerationTarget
 */
async function relayModeration(videoId, action, target) {
  const plat = platformOfStreamKey(videoId);
  const platformId = plat ? plat.id : 'youtube';
  if (!target || typeof target !== 'object' || String(target.platform || '') !== platformId) return { ok: false, reason: 'unsupported' };
  if (action === 'menu') {
    if (plat || !String(target.name || '').trim()) return { ok: false, reason: 'unsupported' };
    return relayToChatFrame(videoId, { type: 'YT_MODERATE_MENU_TO_FRAME', videoId, name: String(target.name).slice(0, 100) });
  }
  const text = moderationCommandOf(target, /** @type {any} */ (action));
  if (!text || !plat) return { ok: false, reason: 'unsupported' };
  return relayToChatFrame(videoId, { type: 'YT_MODERATE_TO_FRAME', videoId, text, moderation: true });
}

/**
 * その配信を開いているタブのチャット欄へ1通渡す(コメント送信・0.1.113 スーパーチャットの窓を開く)。
 * @param {string} videoId
 * @param {Record<string, unknown>} payload
 */
async function relayToChatFrame(videoId, payload) {
  // Twitch/Kick の配信(配信キー tw.<login>.… / kk.<slug>.…)は、そのチャンネルを開いているタブへ(tw-/kick-content-entry.js が受ける)
  const plat = platformOfStreamKey(videoId);
  const twLogin = plat ? plat.loginOfStreamKey(videoId) : '';
  if (plat && twLogin) {
    if (payload.type !== 'YT_SEND_COMMENT_TO_FRAME' && payload.type !== 'YT_MODERATE_TO_FRAME') return { ok: false, reason: 'unsupported' };
    const twTabs = (await chrome.tabs.query({ url: [plat.tabUrl] }))
      .filter((t) => plat.channelFromUrl(String(t.url || '')) === twLogin)
      .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
    if (!twTabs.length) return { ok: false, reason: 'no-tab' };
    let lastTw = { ok: false, reason: 'no-chat-frame' };
    for (const t of twTabs) {
      if (typeof t.id !== 'number') continue;
      try {
        const res = await chrome.tabs.sendMessage(t.id, { ...payload, type: plat.sendType }, { frameId: 0 });
        if (chatSendWasPressed(res)) return res; // 押したあとに別のタブで送り直すと二重に流れる
        if (res) lastTw = res;
      } catch {
        // そのタブに入口がまだ無い(読み込み中)
      }
    }
    return lastTw;
  }
  const tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/*'] });
  const scored = tabs
    .map((t) => {
      const vid = parseYtVideoIdFromUrl(String(t.url || ''));
      let score = 0;
      if (videoId && vid === videoId) score += 10;
      if (String(t.url || '').includes('/live_chat')) score += 2;
      if (t.active) score += 1;
      return { t, score };
    })
    .filter((x) => x.score >= (videoId ? 10 : 1))
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { ok: false, reason: 'no-tab' };
  let last = { ok: false, reason: 'no-chat-frame' };
  for (const { t } of scored) {
    if (typeof t.id !== 'number') continue;
    try {
      const res = await chrome.tabs.sendMessage(t.id, payload);
      if (chatSendWasPressed(res)) return res;
      if (res) last = res;
    } catch {
      // そのタブにチャット欄が無い
    }
  }
  return last;
}

function setupSidePanelBehavior() {
  try {
    if (YT_MERGED) return; // 本体はボタンを押したら自分で開く(openPanelOnActionClick は false のまま)
    if (chrome?.sidePanel?.setPanelBehavior) {
      chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

setupSidePanelBehavior();
ensureOffscreenDocument();
/**
 * 拡張を更新すると、開いている YouTube のタブの中の古いプログラム(content script)は切れて、
 * 記録も人数も黙って止まる(2026-11-03 実機: 記録 975 のまま30分止まった)。
 * ニコ生版の reloadExistingWatchTabs と同じく、更新のときに視聴タブを読み込み直す。
 * @param {string} reason
 */
async function reloadExistingYtWatchTabs(reason) {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/watch*', 'https://www.youtube.com/live/*'] });
  } catch {
    return;
  }
  // 他のサービス(Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・TikTok・ABEMA)の配信ページも同じく止まる
  //   (2026-11-09 実機: 更新前から開いていた SHOWROOM のタブが記録 0 のまま)。配信ページの形の URL だけ読み込み直す
  try {
    const others = await chrome.tabs.query({ url: [...STREAM_PLATFORM_TAB_URLS] });
    for (const t of others) if (isStreamTabToReload(t.url)) tabs.push(t);
  } catch {
    // no-op
  }
  let reloaded = 0;
  for (const tab of tabs) {
    if (typeof tab.id !== 'number') continue;
    try {
      await chrome.tabs.reload(tab.id);
      reloaded += 1;
    } catch {
      // no-op
    }
  }
  try {
    await chrome.storage.local.set({ yt_last_auto_tab_reload: { at: Date.now(), reason, tabCount: tabs.length, reloaded } });
  } catch {
    // no-op
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  setupSidePanelBehavior();
  ensureOffscreenDocument();
  if (details && details.reason === 'update') void reloadExistingYtWatchTabs('update');
});
chrome.runtime.onStartup?.addListener(() => {
  ensureOffscreenDocument();
});

if (!YT_MERGED) try {
  scheduleSelfUpdateCheck();
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === SELF_UPDATE_ALARM) void checkForNewVersion().catch(() => {});
  });
} catch {
  // alarms が使えない環境では従来どおり手で 🔄
}

// ★0.1.1904(2026-11-06 りんく実機「前の配信の人が混ざる」): コメントの id → そのコメントが記録された配信。
//   1件のコメントは1つの配信にしか無い。別の配信として送られてきたら(チャット欄が前の配信のまま残っていたとき)入れない。
//   正本は IndexedDB の索引(ytIdbStore.js by_id)。これは保存より先に会場へ届けるときに使う手元の控え(最新 20,000 件)。
/** @type {Map<string, string>} */
const ytCommentOwnerById = new Map();
const YT_COMMENT_OWNER_CAP = 20000;
/** @param {string} id @param {string} vid */
function noteYtCommentOwner(id, vid) {
  if (!id || !vid) return;
  ytCommentOwnerById.delete(id);
  ytCommentOwnerById.set(id, vid);
  if (ytCommentOwnerById.size > YT_COMMENT_OWNER_CAP) {
    const first = ytCommentOwnerById.keys().next().value;
    if (first) ytCommentOwnerById.delete(first);
  }
}
let ytOwnerRejectTotal = 0;
/** @param {string} videoId @param {{ newlyAdded?: any[], rejected?: Array<{ id: string, owner: string }> }} res */
function rememberYtCommentOwners(videoId, res) {
  for (const r of res?.newlyAdded || []) noteYtCommentOwner(String(r?.id || ''), videoId);
  const rej = res?.rejected || [];
  if (!rej.length) return;
  for (const r of rej) noteYtCommentOwner(r.id, r.owner);
  ytOwnerRejectTotal += rej.length;
  // 計器: 別の配信のコメントとして入れなかった数(どの配信に・どの配信のものが来たか)。見た目は変えない。
  void chrome.storage.local
    .set({ yt_diag_owner_reject: { at: Date.now(), total: ytOwnerRejectTotal, last: { to: videoId, from: rej[0].owner, n: rej.length } } })
    .catch(() => {});
}

const KEY_BACKFILL_STATE = 'yt_backfill_state';
/** 読み方の版。上げると、前の読み方で済み・打ち切りにした配信(1週間以内)も読み直す。2 = 「全部」とジュエルのギフトを読む(2026-12-25)。3 = 最後まで読めたときだけ済みにする(2026-12-28) */
const BACKFILL_READER = 3;
/** @param {Record<string, any>} state @param {string} vid */
const backfillStateOf = (state, vid) => (state[vid]?.reader === BACKFILL_READER ? state[vid] : {});
/**
 * 次に埋める配信を1つ選ぶ。終わって2分以上たち、まだ埋め終わっていない配信。
 * アーカイブの処理が終わるまでチャットが出ないので、出ていなければ15分あけて試し直す(最大48回=約12時間)。
 * 走っている途中で止まったもの(running のまま10分)も試し直す。
 * @param {Record<string, any>} summaries
 * @param {Record<string, any>} state
 * @param {number} now
 */
function pickBackfillVideo(summaries, state, now) {
  let best = '';
  let bestEnded = 0;
  for (const [vid, sum] of Object.entries(summaries)) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    // 終わった時刻が分かっている配信。分からなくても、20分以上コメントが来ていない配信は終わったかもしれないので
    //   試す(まだ配信中なら、読みに行った側がアーカイブのチャットが無いと返し、15分あけて試し直す)。
    const endedAt = Number(sum?.endedAt || 0) || (now - Number(sum?.updatedAt || now) > 20 * 60_000 ? Number(sum.updatedAt) : 0);
    if (!(endedAt > 0) || now - endedAt < 120_000) continue;
    if (now - endedAt > 7 * 24 * 3600_000) continue; // 1週間より前の配信は追わない
    const st = backfillStateOf(state, vid);
    if (st.status === 'done') continue;
    if (Number(st.tries || 0) >= 48) continue;
    const wait = st.status === 'running' ? 600_000 : 900_000;
    if (st.lastTryAt && now - Number(st.lastTryAt) < wait) continue;
    if (endedAt > bestEnded) {
      best = vid;
      bestEnded = endedAt;
    }
  }
  return best;
}

/**
 * 最後まで読み終えたのに「アーカイブのチャットを読めた」印が無い配信(PR #2378 で付け始めた。それより前に読み終えた分には無い)。取り込みはもう走らないので、ここで付ける。
 * @param {Record<string, any>} summaries
 * @param {Record<string, any>} state
 */
const backfilledWithoutMark = (summaries, state) =>
  Object.keys(state).filter((vid) => backfillStateOf(state, vid).status === 'done' && Number(summaries[vid]?.itemCount) > 0 && summaries[vid].chatReplay !== true);

// 0.1.37 一回きりの片付け(りんく 2026-11-04 OK): 0.1.35 までは、配信を切り替えた瞬間にチャット欄に残っていた
//   前の配信のコメントが新しい配信の記録に入っていた。実機で分かった1件(初音ミク ZcCrxy_B4fg → DaiGo GRvNsGECdtc・
//   11:30:53 の最初の1秒に23件)だけを、見分けの条件(ytSwitchLeakCleanup.js)に当てはまる分に限って消す。
const SWITCH_LEAK_CLEANUPS = [{ key: 'yt_cleanup_switch_leak_GRvNsGECdtc', target: 'GRvNsGECdtc', prev: 'ZcCrxy_B4fg' }];
async function runSwitchLeakCleanups() {
  for (const job of SWITCH_LEAK_CLEANUPS) {
    try {
      await runSwitchLeakCleanupJob(job, {
        get: (k) => chrome.storage.local.get(k),
        set: (o) => chrome.storage.local.set(o),
        readComments: getYtStreamCommentsByVideoId,
        deleteByPks: deleteYtCommentsByPks,
        onTotal: async (vid, total) => {
          const summaries = await ensureSummaryMem();
          if (!summaries[vid]) return;
          summaries[vid] = { ...summaries[vid], itemCount: total };
          await publishOneSummary(vid, summaries[vid]);
        },
      });
    } catch {
      // 失敗したら印を付けず、次に起きたときにもう一度
    }
  }
}
void runSwitchLeakCleanups();

// 0.1.1907 一回きりの片付け(りんく 2026-11-06「消して」): 0.1.1903 までに、チャット欄が前の配信のまま残って
//   別の配信の記録にも入ってしまったコメントを消す。同じ id が2つ以上の配信にあれば、先に記録した1件だけ残す
//   (ytCrossVideoDuplicates.js)。消した記録は控え(yt_cleanup_cross_video_v1_removed)に全部残すので、あとで戻せる。
//   0.1.1904 からは入口で同じ id を入れないので、片付けたものは戻ってこない。
// ★v2(0.1.1915・2026-11-07 実データで83件残り): アーカイブから埋めた行を本物として優先する決め方に変えたので、もう1回だけ片付ける。
//   v1 の結果と控え(yt_cleanup_cross_video_v1・_removed)はそのまま残す。
const KEY_CROSS_VIDEO_CLEANUP = 'yt_cleanup_cross_video_v2';
async function runCrossVideoCleanupOnce() {
  try {
    const done = await chrome.storage.local.get(KEY_CROSS_VIDEO_CLEANUP);
    if (done && done[KEY_CROSS_VIDEO_CLEANUP]) return;
    const rows = await readAllYtCommentKeys();
    const pick = pickYtCrossVideoDuplicates(rows);
    const deleting = new Set(pick.deletePks);
    for (const r of rows) {
      if (r.id && r.videoId && !deleting.has(r.pk)) noteYtCommentOwner(r.id, r.videoId);
    }
    let removedCount = 0;
    if (pick.deletePks.length) {
      const vids = Object.keys(pick.byVideo);
      // ★消す前に控えを取る(消したあとに止まっても、控えは必ず残っている)。控えは足していく。
      const toRemove = await getYtCommentsByPks(pick.deletePks);
      const backupKey = `${KEY_CROSS_VIDEO_CLEANUP}_removed`;
      const prevBackup = (await chrome.storage.local.get(backupKey))?.[backupKey];
      const prevRows = Array.isArray(prevBackup?.rows) ? prevBackup.rows : [];
      const seenPk = new Set(prevRows.map((/** @type {any} */ x) => String(x?.pk || '')));
      await chrome.storage.local.set({
        [backupKey]: { at: Date.now(), rows: prevRows.concat(toRemove.filter((x) => !seenPk.has(String(x?.pk || '')))) },
      });
      const { totals, removed } = await deleteYtCommentPksAcrossVideos(pick.deletePks, vids);
      removedCount = removed.length;
      await runSerialized(async () => {
        const summaries = await ensureSummaryMem();
        for (const [vid, total] of Object.entries(totals)) {
          if (!summaries[vid]) continue;
          summaries[vid] = { ...summaries[vid], itemCount: total };
          await publishOneSummary(vid, summaries[vid]);
        }
      });
    }
    await chrome.storage.local.set({
      [KEY_CROSS_VIDEO_CLEANUP]: { at: Date.now(), scanned: rows.length, removed: removedCount, byVideo: pick.byVideo, pairs: pick.pairs },
    });
  } catch (err) {
    // 失敗したら印を付けず、次に起きたときにもう一度(途中まで消えていても、残りを次で消す・二度消しは起きない)
    try {
      void chrome.storage.local.set({ [`${KEY_CROSS_VIDEO_CLEANUP}_error`]: { at: Date.now(), error: String(err).slice(0, 200) } });
    } catch {
      /* no-op */
    }
  }
}
void runCrossVideoCleanupOnce();

const KEY_HANDLE_ICONS = 'yt_handle_icons';
let handleIconsBusy = false;
/** @param {string[]} handles */
async function resolveHandleIcons(handles) {
  if (handleIconsBusy || !handles.length) return;
  handleIconsBusy = true;
  try {
    if (await isRecordingConsentPending()) return;
    const bag = await chrome.storage.local.get(KEY_HANDLE_ICONS);
    const map = (bag && bag[KEY_HANDLE_ICONS]) || {};
    let changed = false;
    for (const h of handles) {
      const k = h.toLowerCase();
      const cur = map[k];
      if (cur && (cur.icon || Date.now() - Number(cur.at || 0) < 86400000)) continue;
      let icon = '';
      try {
        const res = await fetch(`https://www.youtube.com/${encodeURIComponent(h).replace(/^%40/, '@')}`, { credentials: 'omit' });
        if (res.ok) {
          const html = await res.text();
          const m = html.match(/<meta property="og:image" content="([^"]+)"/);
          const u = m ? m[1].replace(/&amp;/g, '&') : '';
          if (/^https:\/\/yt\d?\.(ggpht|googleusercontent)\.com\//.test(u)) icon = u;
        }
      } catch {
        /* 取れなければ次の日にもう一度 */
      }
      map[k] = { icon, at: Date.now() };
      changed = true;
    }
    if (changed) await chrome.storage.local.set({ [KEY_HANDLE_ICONS]: map });
  } finally {
    handleIconsBusy = false;
  }
}

/** 記録の終わりの人数。ページが閉じる fetch は消えるので、裏方がタブの閉じ・移動・配信の終わりで1回読む。 */
const FOLLOWER_END_SESSION_KEY = 'nls_follower_end_watch';
/** @type {Map<number, import('../../src/lib/platform/followerEndRead.js').FollowerEndArm>} */
const followerEndArms = new Map();
/** @type {Set<string>} */
const followerEndDone = new Set();
/** @type {Promise<void> | null} */
let followerEndLoaded = null;

function loadFollowerEndWatch() {
  if (!followerEndLoaded) {
    followerEndLoaded = (async () => {
      try {
        const bag = await chrome.storage.session.get(FOLLOWER_END_SESSION_KEY);
        const saved = bag?.[FOLLOWER_END_SESSION_KEY];
        const arms = saved && typeof saved === 'object' ? saved.arms : null;
        if (arms && typeof arms === 'object') {
          for (const [id, arm] of Object.entries(arms)) {
            const n = normalizeFollowerEndArm(arm, Number(id));
            if (n) followerEndArms.set(n.tabId, n);
          }
        }
        const done = saved && typeof saved === 'object' ? saved.done : null;
        if (Array.isArray(done)) for (const key of done) followerEndDone.add(String(key));
      } catch {
        /* session が無ければ、この起動の間だけ覚える */
      }
    })();
  }
  return followerEndLoaded;
}

async function persistFollowerEndWatch() {
  /** @type {Record<string, unknown>} */
  const arms = {};
  for (const [id, arm] of followerEndArms) arms[String(id)] = arm;
  try {
    await chrome.storage.session.set({
      [FOLLOWER_END_SESSION_KEY]: { arms, done: [...followerEndDone] },
    });
  } catch {
    /* 覚えられなくても、この起動の間は読む */
  }
}

/** ページを離れた知らせのあと、更新で同じ配信に戻ったかを見るまでの待ち */
const FOLLOWER_END_LEAVE_RECHECK_MS = 700;

/**
 * URL が見えるあいだは、まだその配信のページにいるか。見えない(about:blank)・タブが無いときは離れた。
 * @param {import('../../src/lib/platform/followerEndRead.js').FollowerEndArm} arm
 */
async function tabStillOnFollowerLive(arm) {
  try {
    const tab = await chrome.tabs.get(arm.tabId);
    const url = tab && typeof tab.url === 'string' ? tab.url : '';
    if (!url) return false;
    return stillOnFollowerLive(arm, url);
  } catch {
    return false;
  }
}

/**
 * @param {{ type: 'removed' | 'url' | 'stream-end' | 'leave' | 'unseen-url', tabId?: number, url?: string, videoKey?: string, arm?: import('../../src/lib/platform/followerEndRead.js').FollowerEndArm | null }} event
 */
async function onFollowerEndTabEvent(event) {
  await loadFollowerEndWatch();
  const pick = () => followerEndReadForEvent([...followerEndArms.values()], followerEndDone, event);
  let arm = pick();
  if (!arm) return;
  // 配信ページのままの読み込み(URL が欠けるだけの変化・更新の途中)では、1回の枠を使わない。
  if (event.type === 'leave' || event.type === 'unseen-url') {
    if (await tabStillOnFollowerLive(arm)) {
      if (event.type !== 'leave') return;
      await new Promise((resolve) => setTimeout(resolve, FOLLOWER_END_LEAVE_RECHECK_MS));
      arm = pick();
      if (!arm || (await tabStillOnFollowerLive(arm))) return;
    }
  }
  followerEndDone.add(arm.videoKey);
  if (event.type !== 'stream-end') followerEndArms.delete(arm.tabId);
  const sample = await fetchFollowerEndSample(arm, { fetch: globalThis.fetch.bind(globalThis), now: () => Date.now() });
  await persistFollowerEndWatch();
  if (!sample) return;
  await runSerialized(async () => {
    const summaries = await ensureSummaryMem();
    summaries[arm.videoKey] = mergeYtStreamSummary(
      summaries[arm.videoKey],
      { videoId: arm.videoKey, followerSample: sample },
      sample.at,
    );
    await rememberFollowerSamplesForExport(arm.videoKey, summaries[arm.videoKey]);
  });
}

// v0.1.2310: 録画(Twitch・Kick・ツイキャス・TikTok など)とニコ動の動画は、ページの入口が書いた動画のカードの行を、
//   書かれるたびに記録の箱へ足していく(カードは 200 行まで・控えは動画全体で 20,000 件まで)。マーケHTML がその全部を読む。
//   新しい通信・タイマー・Observer なし(storage の知らせを受けるだけ)。
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const k of [KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD]) {
      const wrap = changes?.[k]?.newValue;
      if (!wrap || wrap.card?.recordKey) continue;
      const got = videoArchiveFromCardWrap(wrap, { nowMs: Date.now() });
      if (got) void queueVideoCommentArchive(got.key, got.rows);
    }
  });
} catch {
  /* 控えられなくても視聴・ライブの記録は続く */
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'YT_GET_STREAM_SUMMARIES') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    ensureSummaryMem()
      .then((summaries) => sendResponse({ ok: true, summaries }))
      .catch(() => sendResponse({ ok: false, summaries: {} }));
    return true;
  }

  // v0.1.2354: 会場(ページの中の content script)からの「DOM を読み直して」を、同じタブの動画ページの入口へ返す。
  //   content script どうしは runtime.sendMessage で直接届かないため。横の欄が送るのと同じ合図・同じタブだけ。
  if (message.type === 'NLS_VIDEO_WATCH_REREAD') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const tabId = sender.tab?.id;
    if (typeof tabId !== 'number') return false;
    try {
      const p = chrome.tabs.sendMessage(tabId, { type: 'NLS_VIDEO_WATCH_REREAD', key: String(message.key || ''), ...(message.more === true ? { more: true } : {}), ...(message.autoMore === true ? { autoMore: true } : {}) });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* 入口がまだ無いタブ */ }
    return false;
  }

  if (message.type === 'YT_READ_VIDEO_RECORDED_CARD') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    readVideoRecordedCard(String(message.key || '')).then(wrap => sendResponse({ ok: true, wrap })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'YT_STORE_VIDEO_WATCH_CARD') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    storeVideoRecordedCard(message, sender).then(result => sendResponse({ ok: true, ...result })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'YT_READ_VIDEO_COMMENT_ARCHIVE') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const key = String(message.key || '');
    readVideoCommentArchive(key)
      .then((rows) => sendResponse({ ok: true, rows }))
      .catch(() => sendResponse({ ok: false, rows: [] }));
    return true;
  }

  if (message.type === 'YT_GET_FOLLOWER_SAMPLES') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const lv = String(message.liveId || '').trim().toLowerCase();
    ensureSummaryMem()
      .then((summaries) => {
        let samples = /** @type {unknown[]} */ ([]);
        /** @type {number | null} */
        let endedAt = null;
        if (lv && summaries) {
          for (const [vid, sum] of Object.entries(summaries)) {
            if (computePseudoLvForVideoId(vid).toLowerCase() !== lv) continue;
            const rows = /** @type {{ followerSamples?: unknown }} */ (sum)?.followerSamples;
            if (Array.isArray(rows) && rows.length) samples = rows;
            // 書き出しは、終わって10分を過ぎてから読んだ人数を増えた人数に使わない(読む側の判定)
            const end = Number(/** @type {{ endedAt?: unknown }} */ (sum)?.endedAt);
            if (Number.isFinite(end) && end > 0) endedAt = end;
            break;
          }
        }
        sendResponse({ ok: true, samples, endedAt });
      })
      .catch(() => sendResponse({ ok: false, samples: [] }));
    return true;
  }

  if (message.type === 'NLS_STALL_SUMMARY') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const page = String(message.page || 'page').slice(0, 80);
    const incoming = Array.isArray(message.events) ? message.events.slice(-50) : [];
    // 0.1.2084: 前に受け取った分は数えない・書かない。新しい分が無ければ何も書かない
    const rows = freshStallRows(stallByPage[page] || [], incoming);
    if (!rows.length) return false;
    stallByPage[page] = capStallPage(stallByPage[page] || [], rows);
    const sum = message.summary && typeof message.summary === 'object' ? message.summary : {};
    // IndexedDB に残すのは 100ms 以上の固まりだけ(同じ origin の大きい記録ごと書き直しが走るため、小さい揺れは残さない)
    const heavy = rows.filter((r) => (Number(r?.dur) || 0) >= 100);
    if (heavy.length) void appendStallRows(page, heavy).catch(() => {});
    const minuteAgo = Date.now() - 60_000;
    const recent = storageWriteRing.filter((w) => w.t >= minuteAgo);
    const bytes = recent.reduce((n, w) => n + (Number(w.bytes) || 0), 0);
    const maxWrite = storageWriteRing.reduce((m, w) => (w.bytes > m.bytes ? w : m), { bytes: 0, key: '' });
    void chrome.storage.local.set({
      nls_stall_summary_v1: {
        v: 1,
        at: Date.now(),
        page,
        n: Number(sum.n) || 0,
        max: Number(sum.max) || 0,
        over100: Number(sum.over100) || 0,
        over50: Number(sum.over50) || 0,
        lastFile: String(sum.lastFile || '').slice(0, 80),
        lastDomain: String(sum.lastDomain || '').slice(0, 80),
        lastSection: String(sum.lastSection || '').slice(0, 40),
        writeN: recent.length,
        writeBytesPerMin: bytes,
        writeMaxBytes: Number(maxWrite.bytes) || 0,
        writeMaxKey: String(maxWrite.key || '').slice(0, 80),
      },
    }).catch(() => {});
    return false;
  }

  // v0.1.2310: マーケHTML(動画・録画)が、記録の箱に控えた全部のコメントを読む(videoCommentArchive.js)。控えが無ければ空
  if (message.type === 'YT_VIDEO_COMMENT_ARCHIVE_GET') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    readVideoCommentArchive(videoArchiveKey(String(message.liveId || '')))
      .then((items) => sendResponse({ ok: true, items }))
      .catch(() => sendResponse({ ok: false, items: [] }));
    return true;
  }

  // 視聴ページの中の会場(venue-inline.js)は拡張の IndexedDB を読めないので、ここで読んで渡す
  if (message.type === 'YT_GET_STREAM_COMMENTS') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const vid = String(message.videoId || '');
    const after = Number(message.afterRecordedAt || 0);
    (async () => {
      const kind = String((await ensureSummaryMem())?.[vid]?.contentKind || '');
      if (after > 0) return kind === 'video' ? [] : readOneAtATime(() => getYtStreamCommentsSince(vid, after, YT_READ_CHUNK_ROWS_BACKGROUND));
      const items = kind === 'video' ? [] : await readOneAtATime(() => getYtStreamCommentsByVideoId(vid, YT_READ_CHUNK_ROWS_BACKGROUND));
      // ライブは記録の行だけ。live_replay は記録があればそれを使い、空なら下で動画カードへ落とす
      if (kind === 'live' || (items.length && kind !== 'video')) return items;
      // v0.1.2322: ニコ動のページの会場も同じ頼みで来るので、動画のカードの置き場は全部(VIDEO_WATCH_CARD_KEYS)を見る
      const bag = await chrome.storage.local.get([...VIDEO_WATCH_CARD_KEYS]).catch(() => null);
      return recordedRowsOrAnyVideoCardRows(items, VIDEO_WATCH_CARD_KEYS.map((k) => bag?.[k]), vid, kind);
    })()
      .then((items) => sendResponse({ ok: true, items: Array.isArray(items) ? items : [] }))
      .catch((err) => sendResponse({ ok: false, items: [], error: String(err && err.message || err) }));
    return true;
  }

  // 視聴ページの中の会場が、拡張の中の画像・音をネットワークを通さずに使うため(ytLocalAssetUrls.js)。
  //   YouTube のページから chrome-extension:// を直接読むと、ページの見張り(connection-allowlist)がエラー一覧に積もる。
  if (message.type === 'YT_GET_EXT_ASSET') {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const rel = String(message.path || '');
    if (!/^(?:images|sound)\/[\w\-./]+\.(?:png|jpe?g|gif|webp|svg|mp3|ogg|wav)$/i.test(rel) || rel.includes('..')) {
      sendResponse({ ok: false });
      return false;
    }
    (async () => {
      const res = await fetch(chrome.runtime.getURL(rel));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + 0x8000)));
      return { ok: true, b64: btoa(bin), mime: res.headers.get('content-type') || '' };
    })()
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
    return true;
  }

  if (message.type === 'YT_CAPTURE_FRAME') {
    (async () => {
      const want = String(message.videoId || '');
      const tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/*'] });
      const sorted = tabs
        .filter((t) => !String(t.url || '').includes('/live_chat'))
        .sort((a, b) => {
          const sa = (parseYtVideoIdFromUrl(String(a.url || '')) === want ? 10 : 0) + (a.active ? 1 : 0);
          const sb = (parseYtVideoIdFromUrl(String(b.url || '')) === want ? 10 : 0) + (b.active ? 1 : 0);
          return sb - sa;
        });
      /** @type {any} */
      let lastFail = null;
      for (const t of sorted) {
        if (typeof t.id !== 'number') continue;
        try {
          const res = await chrome.tabs.sendMessage(t.id, { type: 'YT_CAPTURE_FRAME_IN_PAGE' }, { frameId: 0 });
          if (!res) continue;
          if (res.ok) return res;
          lastFail = res;
        } catch {
          // そのタブに content script が無い
        }
      }
      const code = normalizeCaptureErrorCode(lastFail ? lastFail.errorCode || lastFail.reason : 'no_tab');
      return { ok: false, reason: code, errorCode: code };
    })()
      .then((res) => sendResponse(res))
      .catch((err) => {
        const code = normalizeCaptureErrorCode(err);
        sendResponse({ ok: false, reason: code, errorCode: code });
      });
    return true;
  }

  if (message.type === 'YT_SPEAK_LIGHT') {
    const payload = message.payload || {};
    speakLightTts(String(payload.text || ''), String(payload.userKey || ''))
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }

  if (message.type === 'YT_REPORT_VOICE_ENGINE') {
    runSerialized(async () => {
      const payload = message.payload || {};
      const data = await chrome.storage.local.get([STORAGE_KEYS.VOICE_STATE]);
      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      const overloaded = payload.overloaded === true;
      await chrome.storage.local.set({
        [STORAGE_KEYS.VOICE_STATE]: {
          ...prevState,
          engineOverloaded: overloaded,
          lightVoiceActive: payload.lightActive === true,
          // 一度でも混雑したら「読み上げが遅い PC」として GPU の案内を出し続ける(ニコ生版 KEY_VOICE_WEAK_PC と同じ考え)
          weakPcSeen: prevState.weakPcSeen === true || overloaded,
          updatedAt: Date.now(),
        },
      });
      return { ok: true };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_OPEN_SUPERCHAT') {
    const videoId = String(message.videoId || '');
    relayToChatFrame(videoId, { type: 'YT_OPEN_SUPERCHAT_IN_FRAME', videoId })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }

  // 2026-12-08: 横の欄の BAN・タイムアウト。コマンドの文はここで正本(moderationActions.js)から作る(横の欄の文をそのまま打たない)
  if (message.type === 'YT_MODERATE') {
    relayModeration(String(message.videoId || ''), String(message.action || ''), message.target)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }

  if (message.type === 'YT_SEND_COMMENT') {
    relayCommentToChatFrame(String(message.videoId || ''), String(message.text || ''))
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }

  // ふわっちの視聴ページが API を直接読めなかったとき(CORS 等)の代わり。ふわっちのページから・API の決まった形の URL だけ
  //   (council/whowatch-support-PLAN.md・どちらで読めたかは計器 yt_diag_ww_chat の via に出る)
  if (message.type === 'YT_WW_API_GET') {
    const url = String(message.url || '');
    const from = String(sender?.tab?.url || sender?.url || '');
    if (!isWwApiUrl(url) || !/^https:\/\/(?:www\.)?whowatch\.tv\//.test(from)) {
      sendResponse({ ok: false, reason: 'bad-url' });
      return false;
    }
    fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then(async (res) => (res.ok ? { ok: true, json: await res.json() } : { ok: false, reason: `http_${res.status}` }))
      .then((r) => sendResponse(r))
      .catch((err) => sendResponse({ ok: false, reason: String(err).slice(0, 80) }));
    return true;
  }

  // ミクチャのギフトの絵(資源の置き場は CORS が無いのでページから読めない・2026-11-08 PC 実測)。ミクチャのページから・番号だけ
  if (message.type === 'YT_MX_GIFT_IMAGES') {
    const from = String(sender?.tab?.url || sender?.url || '');
    if (!/^https:\/\/mixch\.tv\//.test(from)) {
      sendResponse({ ok: false, reason: 'bad-origin' });
      return false;
    }
    mxGiftImages(Array.isArray(message.ids) ? message.ids : [])
      .then((images) => sendResponse({ ok: true, images }))
      .catch((err) => sendResponse({ ok: false, reason: String(err).slice(0, 80) }));
    return true;
  }

  if (message.type === 'YT_STREAM_META') {
    runSerialized(async () => {
      const payload = message.payload || {};
      const videoId = String(payload.videoId || extractVideoIdFromSender(sender) || '').trim();
      if (!videoId) return { ok: false };

      const summaries = await ensureSummaryMem();
      summaries[videoId] = mergeYtStreamSummary(
        summaries[videoId],
        {
          videoId,
          title: payload.title ? String(payload.title) : undefined,
          broadcasterName: payload.broadcasterName ? String(payload.broadcasterName) : undefined,
          broadcasterChannelId: payload.broadcasterChannelId
            ? String(payload.broadcasterChannelId)
            : undefined,
          broadcasterIconUrl: payload.broadcasterIconUrl
            ? String(payload.broadcasterIconUrl)
            : undefined,
          broadcasterHandle: payload.broadcasterHandle ? String(payload.broadcasterHandle) : undefined,
          concurrentViewers:
            typeof payload.concurrentViewers === 'number' ? payload.concurrentViewers : undefined,
          slotViewCount: typeof payload.slotViewCount === 'number' ? payload.slotViewCount : undefined,
          slotCommentCount: typeof payload.slotCommentCount === 'number' ? payload.slotCommentCount : undefined,
          slotLikeCount: typeof payload.slotLikeCount === 'number' ? payload.slotLikeCount : undefined,
          slotHypeCount: typeof payload.slotHypeCount === 'number' ? payload.slotHypeCount : undefined,
          slotHypeRank: typeof payload.slotHypeRank === 'number' ? payload.slotHypeRank : undefined,
          relatedLiveCount: typeof payload.relatedLiveCount === 'number' ? payload.relatedLiveCount : undefined,
          isLive: payload.isLive === true ? true : payload.isLive === false ? false : undefined,
          isLiveContent: payload.isLiveContent === true ? true : payload.isLiveContent === false ? false : undefined,
          // そのサービス特有の公式の数字(イベント順位など)。付いていないときは前のまま(src/lib/platform/platformStats.js)
          ...(Object.prototype.hasOwnProperty.call(payload, 'platformStats') ? { platformStats: payload.platformStats ?? null } : {}),
          viewersRead: payload.viewersRead === false ? false : undefined,
          sourceUrl: payload.sourceUrl ? String(payload.sourceUrl) : undefined,
          // 別の動画と同じ開始時刻は、ページ内の移動で前の動画の欄を読んだもの→使わない
          startedAt:
            typeof payload.startedAt === 'number' &&
            !Object.entries(summaries).some(([vid, s]) => vid !== videoId && Number(s?.startedAt) === payload.startedAt)
              ? payload.startedAt
              : undefined,
          startedAtApprox: payload.startedAtApprox === true,
          endedAt: typeof payload.endedAt === 'number' ? payload.endedAt : undefined,
          ...(payload.followerSample && typeof payload.followerSample === 'object' ? { followerSample: payload.followerSample } : {}),
          contentKind: (payload.contentKind === 'live' || payload.contentKind === 'live_replay' || payload.contentKind === 'video' || payload.contentKind === 'unknown')
            ? classifyYtWatchContentKind({
                url: payload.sourceUrl ? String(payload.sourceUrl) : '',
                concurrentViewers: typeof payload.concurrentViewers === 'number' ? payload.concurrentViewers : null,
                isLive: payload.isLive === true ? true : payload.isLive === false ? false : payload.contentKind === 'live' ? true : payload.contentKind === 'video' ? false : null,
                isLiveContent:
                  payload.isLiveContent === true ? true : payload.isLiveContent === false ? false : payload.contentKind === 'live_replay' ? true : payload.contentKind === 'video' ? false : null,
                hasLiveChat: payload.contentKind === 'live',
                hasLiveChatReplay: payload.contentKind === 'live_replay',
                existingItemCount: summaries[videoId]?.itemCount,
              }) || payload.contentKind
            : undefined,
        },
        Date.now(),
      );

      // 人数だけの知らせは要約の保存を走らせない。書き出しの読み込みを止めない。
      const followerOnly = !!(
        payload.followerSample
        && !payload.title
        && payload.concurrentViewers == null
        && payload.endedAt == null
        && !Object.prototype.hasOwnProperty.call(payload, 'platformStats')
      );
      if (followerOnly) {
        await rememberFollowerSamplesForExport(videoId, summaries[videoId]);
        return { ok: true, videoId };
      }
      await publishOneSummary(videoId, summaries[videoId]);
      await rememberFollowerSamplesForExport(videoId, summaries[videoId]);
      // 裏の ABEMA タブは claimActive:false(#608)。要約は更新し、いま見ている配信は奪わない。
      if (payload.claimActive !== false) await claimActiveVideo(sender, videoId);
      void ytViewerSampler.maybeSample(videoId, payload.concurrentViewers, summaries[videoId]);
      // 公式の印が両方「配信ではない」ときに動画へ戻すのも、上の mergeYtStreamSummary が決める
      const kind = String(summaries[videoId]?.contentKind || payload.contentKind || '');
      if (kind === 'video' || kind === 'live_replay') {
        // v0.1.2303: 前回と同じ読み取りは中身を省いて届く(1万件を5秒ごとに送らない)。控えが無ければ送り直してもらう
        let lists = videoListsByVideo.get(videoId) || null;
        if (Array.isArray(payload.videoAuthors) || Array.isArray(payload.videoComments)) {
          lists = {
            videoAuthors: Array.isArray(payload.videoAuthors) ? payload.videoAuthors : [],
            videoComments: Array.isArray(payload.videoComments) ? payload.videoComments : [],
            version: (lists?.version || 0) + 1,
          };
          videoListsByVideo.delete(videoId);
          videoListsByVideo.set(videoId, lists);
          while (videoListsByVideo.size > 3) videoListsByVideo.delete(videoListsByVideo.keys().next().value);
          // v0.1.2310: 通常動画のコメントは全部(最大 20,000 件)を記録の箱に控える。マーケHTML が 200 件で止まらないように
          //   (videoCommentArchive.js)。アーカイブ(live_replay)はチャットの記録があるので控えない
          if (kind === 'video' && lists.videoComments.length) {
            const archiveKey = videoArchiveKeyForYoutubeVideo(videoId);
            const now = Date.now();
            const rows = videoArchiveRowsFromRecordRows(
              videoCommentRowsForStore(lists.videoComments, { videoId, platform: 'youtube', nowMs: now, cap: VIDEO_ARCHIVE_CAP }),
              { nowMs: now },
            );
            void queueVideoCommentArchive(archiveKey, rows);
          }
        } else if (payload.videoListsSame === true && !lists) {
          return { ok: true, videoId, needLists: true };
        }
        const feed = payload.videoCommentFeed && typeof payload.videoCommentFeed === 'object' ? payload.videoCommentFeed : null;
        // v0.1.2319: 裏のタブ・別ウィンドウの動画は、見ている動画のカードを上書きしない(控え・記録の箱は上で更新済み)
        // v0.1.2329(りんく PC 実測): mix の曲送りの直後に別の窓を前に出すと、新しい曲のカードが書けず、横の欄がライブの形(記録 0)のままだった。
        //   カードを書いていた同じタブ(そのタブの中で前面)なら、続けて書く。別のタブ・裏のタブは今までどおり書かない
        const senderTabId = typeof sender?.tab?.id === 'number' ? sender.tab.id : null;
        const ownsCard = senderTabId != null && senderTabId === videoCardOwnerTabId && sender?.tab?.active === true;
        if (ownsCard || await senderIsFrontVideoTab(sender)) {
          if (senderTabId != null) videoCardOwnerTabId = senderTabId;
          publishVideoWatchCard({
            videoId,
            chatRecorded: kind === 'live_replay' ? summaries[videoId]?.itemCount || 0 : 0,
            title: summaries[videoId]?.title || payload.title || '',
            viewCount: ytPlaybackCountForKind(kind, typeof payload.slotViewCount === 'number' ? payload.slotViewCount : summaries[videoId]?.slotViewCount),
            channelId: summaries[videoId]?.broadcasterChannelId || payload.broadcasterChannelId || '',
            handle: summaries[videoId]?.broadcasterHandle || payload.broadcasterHandle || '',
            sourceUrl: payload.sourceUrl ? String(payload.sourceUrl) : summaries[videoId]?.sourceUrl || '',
            facts: {
              commentTotal: typeof payload.slotCommentCount === 'number' ? payload.slotCommentCount : summaries[videoId]?.slotCommentCount,
              publishDate: typeof payload.slotPublishDate === 'string' ? payload.slotPublishDate : '',
              length: typeof payload.slotLengthSec === 'number' ? payload.slotLengthSec : null,
              likes: typeof payload.slotLikeCount === 'number' ? payload.slotLikeCount : null,
              hype: typeof payload.slotHypeCount === 'number' ? payload.slotHypeCount : null,
              hypeRank: typeof payload.slotHypeRank === 'number' ? payload.slotHypeRank : null,
              followers: typeof payload.followerSample?.count === 'number'
                ? payload.followerSample.count
                : (Array.isArray(summaries[videoId]?.followerSamples) && summaries[videoId].followerSamples.length
                  ? summaries[videoId].followerSamples[summaries[videoId].followerSamples.length - 1]?.count ?? null
                  : null),
            },
            videoAuthors: lists ? lists.videoAuthors : [],
            videoComments: lists ? lists.videoComments : [],
            listsVersion: lists ? lists.version : 0,
            commentFeed: feed,
            pageSignals: payload.pageSignals && typeof payload.pageSignals === 'object' ? payload.pageSignals : null,
            related: Array.isArray(payload.related) ? payload.related.slice(0, 40) : [],
            head: {
              pageTitle: String(payload.pageTitle || '').slice(0, 200),
              channelName: String(summaries[videoId]?.broadcasterName || payload.channelName || '').slice(0, 100),
              channelIconUrl: String(summaries[videoId]?.broadcasterIconUrl || payload.broadcasterIconUrl || payload.channelIconUrl || '').slice(0, 500),
              subscribersText: String(payload.subscribersText || '').slice(0, 40),
              description: String(payload.description || '').slice(0, 3000),
            },
          });
        }
      } else if (kind === 'live') {
        clearVideoWatchCardIfSame(videoId);
      }
      return { ok: true, videoId };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_HANDLE_ICONS') {
    // 顔の分からない人(YouTube のギフトだけ送った人など・@名前 しか分からない)の顔を、チャンネルのページの
    // og:image(チャンネルのアイコン)から引いて yt_handle_icons に覚える。1回に5人まで・失敗は1日おいて再挑戦。
    const handles = (Array.isArray(message.handles) ? message.handles : [])
      .map((h) => String(h || '').trim())
      .filter((h) => /^@[^\s/?#]{1,100}$/.test(h));
    void resolveHandleIcons(handles.slice(0, 5));
    return false;
  }
  if (message.type === 'YT_LEADERBOARD') {
    // YouTube の「トップファン」の順位。配信ごとに最新の1つだけ置く(ニコ生版の「ギフト貢献度」の欄に出す)
    const payload = message.payload || {};
    const videoId = String(payload.videoId || extractVideoIdFromSender(sender) || '').trim();
    // そのサービスの2つめの公式ランキング(Twitch・Kick のギフトサブの順位など)は別のキーへ(src/lib/platform/platformSubBoard.js)
    if (payload.slot === 'sub') {
      const b = normalizeSubBoardPayload(payload);
      if (!videoId || !b) return false;
      const subSig = subBoardSig(b);
      if (lastSubBoardSig.get(videoId) === subSig) return false;
      lastSubBoardSig.set(videoId, subSig);
      if (lastSubBoardSig.size > 200) lastSubBoardSig.delete(lastSubBoardSig.keys().next().value);
      void chrome.storage.local
        .set({ [`${SUB_BOARD_KEY_PREFIX}${videoId}`]: { videoId, capturedAt: Date.now(), ...b } })
        .catch(() => lastSubBoardSig.delete(videoId));
      return false;
    }
    const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, 100) : [];
    if (!videoId || !rows.length) return false;
    // Twitch の公式ランキングは期間がチャンネルごとに違う(累計・今月・今週・今日)。見出しに出すので一緒に置く
    const period = ['ALLTIME', 'MONTH', 'WEEK', 'DAY', 'LEVEL', 'STREAM'].includes(String(payload.period || '')) ? String(payload.period) : '';
    // 0.1.1959: 中身が前回と同じなら書かない(TikTok・SHOWROOM は同じ表を決まった間隔で送ってくる。書くたびに横の欄が描き直していた)
    const sig = ytLeaderboardSig(rows, period);
    if (lastLeaderboardSig.get(videoId) === sig) return false;
    lastLeaderboardSig.set(videoId, sig);
    if (lastLeaderboardSig.size > 200) lastLeaderboardSig.delete(lastLeaderboardSig.keys().next().value);
    void chrome.storage.local
      .set({ [`yt_leaderboard_${videoId}`]: { videoId, capturedAt: Date.now(), rows, ...(period ? { period } : {}) } })
      .catch(() => lastLeaderboardSig.delete(videoId));
    return false;
  }

  // ---- 配信が終わったあと、アーカイブのチャットから記録の抜けを埋める(0.1.41・りんく 2026-11-04 OK) ----
  //   ニコ生版は公式のギフト履歴が配信の最初から返るのでさかのぼれるが、YouTube は配信中に前の分を取る窓口が無い。
  //   終わるとアーカイブのチャット(リプレイ)に全部残るので、YouTube のタブ(content)が裏で読んで送ってくる。
  if (message.type === 'YT_BACKFILL_NEXT') {
    runSerialized(async () => {
      // 記録 OFF の間はアーカイブの取り込みも始めない(OFF＝保存しない)
      if (!(await ytRecordingOn())) return { videoId: '' };
      const data = await chrome.storage.local.get(KEY_BACKFILL_STATE);
      const summaries = await ensureSummaryMem();
      const state = data[KEY_BACKFILL_STATE] || {};
      const now = Date.now();
      for (const done of backfilledWithoutMark(summaries, state)) {
        summaries[done] = mergeYtStreamSummary(summaries[done], { videoId: done, chatReplay: true }, now);
        await publishOneSummary(done, summaries[done]);
      }
      const vid = pickBackfillVideo(summaries, state, now);
      if (!vid) return { videoId: '' };
      const prev = backfillStateOf(state, vid);
      state[vid] = { ...prev, reader: BACKFILL_READER, status: 'running', lastTryAt: now, tries: Number(prev.tries || 0) + 1 };
      await chrome.storage.local.set({ [KEY_BACKFILL_STATE]: state });
      return { videoId: vid, endedAt: Number(summaries[vid]?.endedAt || 0), resume: prev.resume || null };
    })
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ videoId: '' }));
    return true;
  }
  if (message.type === 'YT_BACKFILL_ITEMS') {
    runSerialized(async () => {
      if (!(await ytRecordingOn())) return { added: 0, recording: false };
      const payload = message.payload || {};
      const videoId = String(payload.videoId || '').trim();
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      if (!videoId || !incoming.length) return { added: 0 };
      // 記録した時刻=書かれた時刻にする(時刻の順に並び、コメビュの読み上げは古いものとして読まない)
      let items = incoming
        .filter((x) => x && x.id)
        .map((x) => ({ ...x, recordedAt: Number(x.postedAtMs) > 0 ? Number(x.postedAtMs) : Date.now() }));
      // ★0.1.1915: アーカイブはその配信自身のチャット=本物。別の配信に紛れ込んでいた同じコメントは消して取り戻す
      //   (それまでは入口の確認が無く、同じコメントが2つの配信に残っていた・2026-11-07 実データ83件)。
      //   保存の列で行う(ギフトの照らし合わせと書き込みの間に、配信中の保存を挟まない)
      const res = await runChatSave(async () => {
        if (items.some((x) => x.kind === 'yt_gift')) items = withoutRecordedJewelGifts(items, await getYtStreamCommentsByVideoId(videoId));
        return items.length ? appendYtStreamCommentsIdb(videoId, items, { claimFromOthers: true }) : null;
      });
      if (!res) return { added: 0 };
      // まだ書いていないまとめの件数が古ければ、いまの件数にそろえる
      const waitingFlush = pendingChatFlush.get(videoId);
      if (waitingFlush) waitingFlush.itemCount = res.totalCount;
      rememberYtCommentOwners(videoId, { newlyAdded: res.newlyAdded });
      // ライブ／取り込み中に索引や行動ボードを storage へ書くと、横の欄の全体更新が走って内訳がちらつく。ライブでは書かない。
      const reclaimed = Array.isArray(res.reclaimed) ? res.reclaimed : [];
      for (const r of reclaimed) noteYtCommentOwner(r.id, videoId);
      /** @type {Record<string, number>} */
      let otherTotals = {};
      if (reclaimed.length) {
        // 消した行の控え(片付けと同じ所に足す・あとで戻せる)
        const backupKey = `${KEY_CROSS_VIDEO_CLEANUP}_removed`;
        const prev = (await chrome.storage.local.get(backupKey))?.[backupKey];
        const prevRows = Array.isArray(prev?.rows) ? prev.rows : [];
        const seen = new Set(prevRows.map((/** @type {any} */ x) => String(x?.pk || '')));
        const add = reclaimed.map((r) => r.row).filter((x) => x && !seen.has(String(x.pk || '')));
        await chrome.storage.local.set({ [backupKey]: { at: Date.now(), rows: prevRows.concat(add) } });
        const fromVids = [...new Set(reclaimed.map((r) => r.from))];
        otherTotals = (await deleteYtCommentPksAcrossVideos([], fromVids)).totals;
        // 計器: アーカイブが別の配信から取り戻した数
        void chrome.storage.local
          .set({ yt_diag_backfill_reclaim: { at: Date.now(), to: videoId, n: reclaimed.length, from: fromVids.slice(0, 5) } })
          .catch(() => {});
      }
      const summaries = await ensureSummaryMem();
      if (summaries[videoId] && (res.newlyAdded.length || summaries[videoId].chatReplay !== true)) {
        summaries[videoId] = mergeYtStreamSummary(summaries[videoId], { videoId, itemCount: res.totalCount, chatReplay: true }, Date.now());
        await publishOneSummary(videoId, summaries[videoId]);
      }
      for (const [v, total] of Object.entries(otherTotals)) {
        if (!summaries[v]) continue;
        summaries[v] = { ...summaries[v], itemCount: total };
        await publishOneSummary(v, summaries[v]);
      }
      return { added: res.newlyAdded.length, total: res.totalCount };
    })
      .then((res) => sendResponse(res))
      .catch((err) => {
        resetYtCommentsDb(); // 切れたつながりのままだと、送り直しも全部失敗する
        sendResponse({ added: 0, error: String(err) });
      });
    return true;
  }
  // 長い配信を途中まで読んだ所。タブを閉じても次はここから読む。読めている間は、ほかのタブが同じ配信を読み始めない(lastTryAt)
  if (message.type === 'YT_BACKFILL_PROGRESS') {
    runSerialized(async () => {
      const { videoId, resume } = message.payload || {};
      const state = (await chrome.storage.local.get(KEY_BACKFILL_STATE))[KEY_BACKFILL_STATE] || {};
      if (!state[videoId]) return;
      state[videoId] = { ...state[videoId], resume, lastTryAt: Date.now(), tries: 1 };
      await chrome.storage.local.set({ [KEY_BACKFILL_STATE]: state });
    })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'YT_BACKFILL_DONE') {
    runSerialized(async () => {
      const payload = message.payload || {};
      const videoId = String(payload.videoId || '').trim();
      if (!videoId) return;
      const data = await chrome.storage.local.get(KEY_BACKFILL_STATE);
      const state = data[KEY_BACKFILL_STATE] || {};
      state[videoId] = {
        ...(state[videoId] || {}),
        status: String(payload.status || 'error'),
        finishedAt: Date.now(),
        added: Number(payload.added || 0),
        calls: Number(payload.calls || 0),
        reason: String(payload.reason || '').slice(0, 200),
      };
      if (payload.status === 'done') delete state[videoId].resume;
      await chrome.storage.local.set({ [KEY_BACKFILL_STATE]: state });
    })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  // 2026-12-15: チャット欄で消されたコメントに印を付ける(行は消さず、読み出しで外す・ytChatDeleted.js)。保存と同じ列で、先に届いた保存のあとに
  if (message.type === 'YT_CHAT_DELETED') {
    const p = message.payload || {};
    const vid = String(p.videoId || extractVideoIdFromSender(sender) || '').trim();
    const ids = Array.isArray(p.ids) ? p.ids.map(String).slice(0, 500) : [];
    // 人ごとの削除(非表示・タイムアウト・ブロック)は、もう記録したその人の行すべて(ytChatRemoval.js)
    const channelIds = Array.isArray(p.channelIds) ? p.channelIds.map(String).filter((c) => /^UC[\w-]{22}$/.test(c)).slice(0, 50) : [];
    const tabId = sender?.tab?.id;
    ytChatSaveBatches.seal();
    chatSaveLanes.remove(async () => {
      if (!vid || (!ids.length && !channelIds.length)) return 0;
      /** @type {any[]} */
      const hidden = [];
      const now = Date.now();
      const marked = (await markYtStreamCommentsDeletedIdb(vid, ids, now, hidden)) + (await markYtStreamCommentsDeletedByChannelIdb(vid, channelIds, now, hidden));
      if (hidden.length) {
        const pks = hidden.map((row) => String(row.pk));
        // 「記録 N 件」の速い数のための控え(行を読まずに数える数から引く・ytIdbStore.countYtStreamComments)
        try {
          const key = ytChatDeletedHintKey(vid);
          // 保存と同じ列なので、返ってこなければ待つのをやめる。控えの読み書きは1つずつ(後から着いた古い控えで戻さない)
          await waitAtMost(
            runSerialized(async () => {
              const bag = await chrome.storage.local.get(key);
              await chrome.storage.local.set({ [key]: ytMergeChatDeletedHint(bag?.[key], pks, Date.now(), hidden.map(ytPersonKeyOfRow)) });
            }),
            STORAGE_MIRROR_WAIT_MS,
          );
        } catch {
          /* 控えが書けなくても印は付いている(速い数が多めに出るだけ) */
        }
        // 開いている画面(横の欄・別窓の会場・コメビュ)と、この視聴ページの中の会場へ、もう出している行から外すよう知らせる
        const notice = { type: YT_CHAT_DELETED_ROWS, videoId: vid, pks };
        try {
          void Promise.resolve(chrome.runtime.sendMessage(notice)).catch(() => {});
          if (typeof tabId === 'number') void Promise.resolve(chrome.tabs.sendMessage(tabId, notice, { frameId: 0 })).catch(() => {});
        } catch {
          /* 届かなくても画面はときどきの全件の読み直し(30秒〜5分ごと)で外れる */
        }
      }
      return marked;
    })
      .then((marked) => sendResponse({ ok: true, marked }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (message.type === 'YT_CHAT_ITEMS') {
    // 2026-11-05 りんく「もっとリアルタイムに」: 同じタブの視聴ページの会場へ、保存より先にそのまま届ける。
    //   保存(下の runSerialized)は他の仕事と1列に並ぶので、そこを待つと吹き出しが数秒遅れていた(PC 実測 中央値3.9秒)。
    //   届けるのは保存と同じ形(pk・recordedAt 付き)。あとで保存から来る同じ行は pk/id で同じ行として扱われる。
    try {
      const tabId = sender?.tab?.id;
      const p0 = message.payload || {};
      const vidNow = String(p0.videoId || extractVideoIdFromSender(sender) || '').trim();
      if (typeof tabId === 'number' && vidNow && Array.isArray(p0.items) && p0.items.length) {
        // 別の配信の記録に入っていると分かっているコメントは、保存より先に会場へ届けない(保存の側でも入れない)
        // 保存には絵文字の配列を残さない。会場へ先に届ける行だけ残し、名前を文字で出さない。
        const recs = prepareYtCommentsForIdb(vidNow, p0.items, Date.now(), { keepEmotes: true }).filter((r) => {
          const owner = ytCommentOwnerById.get(String(r?.id || ''));
          return !owner || owner === vidNow;
        });
        if (recs.length) {
          void Promise.resolve(chrome.tabs.sendMessage(tabId, { type: 'YT_LIVE_ROWS', videoId: vidNow, items: recs }, { frameId: 0 })).catch(() => {});
        }
      }
    } catch {
      /* 直接届けられなくても、保存からいつもどおり届く */
    }
    try {
      maybePruneYtDerivedCaches(String(message.payload?.videoId || extractVideoIdFromSender(sender) || '').trim());
    } catch {
      /* 片付けの失敗で記録を止めない */
    }
    const payload = message.payload || {};
    const videoId =
      String(payload.videoId || extractVideoIdFromSender(sender) || '').trim() || 'live_default';
    const chatFilterLabel = String(payload.chatFilterLabel || '').trim();
    // 列の順番を待っている同じ配信の束があれば、それに足して1回で保存する(ytChatSaveBatch.js)
    const batchKey = JSON.stringify([videoId, sender?.tab?.id ?? '', chatFilterLabel, payload.claimActive ?? true]);
    /** @param {(job: () => Promise<any>) => Promise<any>} lane @returns {(take: () => any[]) => Promise<any>} */
    const saveOn = (lane) => (take) => lane(async () => {
      const incoming = take();

      // 横の欄で記録を OFF にしている間は保存しない(会場へ先に届けた行はそのまま見える=「見るだけ」)。
      //   どの配信を見ているかだけは今までどおり覚える(横の欄が今の配信を見失わないように)。
      if (!(await ytRecordingOn())) {
        if (payload.claimActive !== false) claimActiveVideoLater(sender, videoId);
        return { ok: true, addedCount: 0, totalCount: 0, videoId, recording: false };
      }

      if (!voiceAssignMem) {
        try {
          const fromDb = await readAllVoices();
          if (fromDb && Object.keys(fromDb).length) {
            voiceAssignMem = createYtVoiceAssignLru(fromDb);
            if (!voiceAssignWrittenAt) voiceAssignWrittenAt = Date.now();
          }
        } catch {
          /* 読めなければ、下の古い塊から読む */
        }
      }

      // 設定は手元の控えから。chrome.storage を束ごとに読むのは、読み上げをここで行う版と、古い声の塊を移す最初の1回だけ
      const saveSettings = await chatSaveSettings.get();
      const extraKeys = [
        ...(BACKGROUND_READER_ENABLED ? [STORAGE_KEYS.STREAM_SUMMARIES, STORAGE_KEYS.VOICE_QUEUE, STORAGE_KEYS.VOICE_STATE] : []),
        ...(voiceAssignMem ? [] : [STORAGE_KEYS.VOICE_ASSIGNMENTS]),
      ];
      const data = (extraKeys.length ? await waitAtMost(chrome.storage.local.get(extraKeys), STORAGE_MIRROR_WAIT_MS) : null) || {};

      const summaries = data[STORAGE_KEYS.STREAM_SUMMARIES] || {};
      const prevSummary = summaries[videoId] || null;

      const settings = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(saveSettings[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      if (!voiceAssignMem) {
        voiceAssignDiag.memMissReads++;
        // storage から読んだ直後=storage と控えは同じ。service worker が作り直されても、その直後の束で
        // すぐ書かないよう「いま書いた」扱いにする(作り直しが続くと書き込みが束ごとに戻るため・v0.1.1970)
        if (!voiceAssignWrittenAt) voiceAssignWrittenAt = Date.now();
      }
      if (!voiceAssignMem && data[STORAGE_KEYS.VOICE_ASSIGNMENTS]) {
        const legacyAssignments = data[STORAGE_KEYS.VOICE_ASSIGNMENTS];
        voiceAssignMem = createYtVoiceAssignLru(legacyAssignments);
        try {
          const migrated = await putVoicePeople(legacyAssignments);
          if (verifiedBeforeRetire(migrated)) {
            await waitAtMost(chrome.storage.local.remove(STORAGE_KEYS.VOICE_ASSIGNMENTS), STORAGE_MIRROR_WAIT_MS);
          }
        } catch {
          /* 読み戻せなければ古い塊は残す */
        }
      }
      if (!voiceAssignMem) voiceAssignMem = createYtVoiceAssignLru({});
      const voiceLru = voiceAssignMem;
      let voiceQueue = Array.isArray(data[STORAGE_KEYS.VOICE_QUEUE])
        ? data[STORAGE_KEYS.VOICE_QUEUE]
        : [];
      const prevVoiceState = data[STORAGE_KEYS.VOICE_STATE] || {};
      let voiceState = {
        ...prevVoiceState,
        effectiveMode: prevVoiceState.effectiveMode || settings.mode,
        autoSwitched: Boolean(prevVoiceState.autoSwitched),
        updatedAt: Date.now(),
      };

      const broadcasterName =
        String(settings.broadcasterNameOverride || '').trim() ||
        String(prevSummary?.broadcasterName || '').trim();

      // 各コメントに投稿者ごとの決定論的な VOICEVOX styleId を付与(前に書けなかった行は付与済みのまま先頭に)
      const enrichedIncoming = ytUnwrittenChatRows.take(videoId);
      const receivedAt = Date.now();
      for (const rawItem of incoming) {
        if (!rawItem || !rawItem.id) continue;
        const voice = ytVoiceLruResolve(voiceLru, rawItem.channelId || rawItem.name || 'anonymous', settings.availableStyleIds, Date.now(), {
          remember: rawItem.skipVoice !== true,
        });

        enrichedIncoming.push({
          ...rawItem,
          voiceUserKey: voice.userKey,
          voiceStyleId: voice.styleId,
          pitchOffset: voice.pitchOffset,
          speedOffset: voice.speedOffset,
          // まとめて保存する束でも届いた順に並ぶよう、1行ずつずらす(prepareYtCommentsForIdb と同じ刻み)
          recordedAt: receivedAt + enrichedIncoming.length * 0.001,
        });
      }

      // IndexedDB へ全件保存（間引きなし・重複 pk のみスキップ）
      // 失敗したら、つながりを開き直して1回だけやり直す(切れたつながりで黙って保存できなくなるのを防ぐ)
      let idbResult;
      try {
        idbResult = await appendYtStreamCommentsIdb(videoId, enrichedIncoming, { rejectOwnedElsewhere: true });
      } catch (err) {
        resetYtCommentsDb();
        try {
          idbResult = await appendYtStreamCommentsIdb(videoId, enrichedIncoming, { rejectOwnedElsewhere: true });
        } catch (err2) {
          void chrome.storage.local.set({
            yt_ingest_diag: { at: Date.now(), ok: false, videoId, error: String(err2 || err).slice(0, 200) },
          });
          noteYtRecordWriteFailed(err2 || err);
          // 画面はもう束を持っていない。捨てずに覚え、次の束か書き直しで書く(同じ行は pk で二重にならない)
          ytUnwrittenChatRows.keep(videoId, enrichedIncoming, () => retryUnwrittenYtChatRows(videoId));
          throw err2;
        }
      }
      noteYtRecordWriteOk();
      rememberYtCommentOwners(videoId, idbResult);
      // ライブでは視聴者の行動ボード／投稿者索引を storage に書かない（横の欄のちらつき防止）。
      // ライブ配信では視聴者の行動ボードを storage に書かない（0.1.2235 のちらつき対策。書く関数は 0.1.2244 で外した）。
      if (Date.now() - lastIngestDiagAt > 30000) {
        lastIngestDiagAt = Date.now();
        void chrome.storage.local.set({
          yt_ingest_diag: { at: Date.now(), ok: true, videoId, received: incoming.length, added: idbResult.newlyAdded.length },
        });
      }

      // 新規追加されたコメントだけを読み上げキューへ投入
      let enqueuedAny = false;
      if (BACKGROUND_READER_ENABLED && settings.enabled) {
        for (const newItem of idbResult.newlyAdded) {
          const prevLen = voiceQueue.length;
          const enq = enqueueYtVoiceItem(voiceQueue, newItem, {
            mode: settings.mode,
            broadcasterName,
            availableStyleIds: settings.availableStyleIds,
            // 声は上で控えから決めた分を使う(この1人分だけ渡す・割り当て全体は渡さない)
            assignments: newItem.voiceUserKey
              ? { [newItem.voiceUserKey]: { styleId: newItem.voiceStyleId, pitchOffset: newItem.pitchOffset, speedOffset: newItem.speedOffset } }
              : {},
          });
          voiceQueue = enq.queue;
          if (voiceQueue.length > prevLen) {
            enqueuedAny = true;
          }
          voiceState = {
            ...voiceState,
            effectiveMode: enq.effectiveMode,
            autoSwitched: enq.autoSwitched,
            updatedAt: Date.now(),
          };
        }
      }

      // 声の割り当ては控えを正にし、変わったときだけ最短30秒に1回書く(v0.1.1968)
      if (ytVoiceLruHasWrites(voiceLru)) voiceAssignDirty = true;
      const assignWrite = ytVoiceAssignPersistDecision({ dirty: voiceAssignDirty, lastWrittenAt: voiceAssignWrittenAt, now: Date.now() });
      let assignNow = false;
      if (assignWrite === 'now') {
        assignNow = true;
        voiceAssignDirty = false;
        voiceAssignDiag.now++;
        if (voiceAssignWrittenAt) voiceAssignDiag.gaps = [...voiceAssignDiag.gaps.slice(-19), Date.now() - voiceAssignWrittenAt];
        voiceAssignWrittenAt = Date.now();
      } else if (assignWrite === 'later') {
        voiceAssignDiag.later++;
        scheduleVoiceAssignFlush();
      }
      // コメント本文は IndexedDB に全件残す。配信一覧の要約は束ごとに書かず、間隔を空けてまとめる。
      // 読み上げが止まっているときは、声の列を毎回書き直さない(書くたびに画面が組み立て直される)。
      if (payload.claimActive !== false) claimActiveVideoLater(sender, videoId);
      scheduleYtChatSummaryFlush({
        videoId,
        chatFilterLabel,
        itemCount: idbResult.totalCount,
        voiceQueue: BACKGROUND_READER_ENABLED ? voiceQueue : null,
        voiceState: BACKGROUND_READER_ENABLED ? voiceState : null,
        assignments: assignNow,
      });
      if (BACKGROUND_READER_ENABLED && settings.enabled && (enqueuedAny || voiceQueue.length > 0)) {
        nudgeOffscreenDrain();
      }
      return {
        ok: true,
        addedCount: idbResult.newlyAdded.length,
        totalCount: idbResult.totalCount,
        videoId,
      };
    });
    const { live, past } = splitPastChatItems(payload.items);
    const saves = [];
    if (live.length || !past.length) saves.push(ytChatSaveBatches.add(batchKey, live, saveOn(chatSaveLanes.live)));
    if (past.length) saves.push(ytChatSaveBatches.add(`past:${batchKey}`, past, saveOn(chatSaveLanes.past)));
    Promise.all(saves)
      .then((parts) => sendResponse(mergeChatSaveResults(parts)))
      .catch((err) => {
        if (err?.message === 'job_timeout') noteYtRecordWriteFailed(err); // 書き込みが返ってこない。横の欄の「保存に失敗しました」に出す
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }

  if (message.type === 'YT_SHIFT_VOICE_QUEUE') {
    runSerialized(async () => {
      const data = await chrome.storage.local.get([
        STORAGE_KEYS.VOICE_SETTINGS,
        STORAGE_KEYS.VOICE_QUEUE,
      ]);
      const settings = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(data[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      const queue = Array.isArray(data[STORAGE_KEYS.VOICE_QUEUE])
        ? data[STORAGE_KEYS.VOICE_QUEUE]
        : [];
      if (!BACKGROUND_READER_ENABLED || !settings.enabled || queue.length === 0) {
        return { ok: true, entry: null, remaining: queue.length, enabled: BACKGROUND_READER_ENABLED && Boolean(settings.enabled) };
      }
      const [entry, ...rest] = queue;
      await chrome.storage.local.set({ [STORAGE_KEYS.VOICE_QUEUE]: rest });
      return {
        ok: true,
        entry,
        remaining: rest.length,
        enabled: true,
        lightVoice: settings.lightVoice === 'off' ? 'off' : 'auto',
      };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_REPORT_VOICEVOX_STATUS') {
    runSerialized(async () => {
      const payload = message.payload || {};
      const online = Boolean(payload.online);
      const reason = String(payload.reason || (online ? 'ok' : 'unreachable'));
      const availableStyleIds =
        Array.isArray(payload.availableStyleIds) && payload.availableStyleIds.length > 0
          ? payload.availableStyleIds
          : null;

      const data = await chrome.storage.local.get([
        STORAGE_KEYS.VOICE_SETTINGS,
        STORAGE_KEYS.VOICE_STATE,
        STORAGE_KEYS.VOICE_QUEUE,
      ]);
      const currentSettings = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(data[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      if (availableStyleIds) {
        currentSettings.availableStyleIds = availableStyleIds;
      }
      const queue = Array.isArray(data[STORAGE_KEYS.VOICE_QUEUE])
        ? data[STORAGE_KEYS.VOICE_QUEUE]
        : [];
      const isOverThreshold =
        currentSettings.enabled !== false &&
        currentSettings.mode === YT_VOICE_MODES.ALL &&
        queue.length >= YT_VOICE_AUTO_SELECT_QUEUE_THRESHOLD;

      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      const nextState = {
        ...prevState,
        effectiveMode: isOverThreshold ? YT_VOICE_MODES.SELECT : currentSettings.mode,
        autoSwitched: isOverThreshold,
        voicevoxOnline: online,
        voicevoxReason: reason,
        availableStyleCount: currentSettings.availableStyleIds.length,
        voicevoxCheckedAt: Date.now(),
        updatedAt: Date.now(),
      };

      await chrome.storage.local.set({
        [STORAGE_KEYS.VOICE_SETTINGS]: currentSettings,
        [STORAGE_KEYS.VOICE_STATE]: nextState,
      });
      return { ok: true, state: nextState };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_REPORT_VOICE_SPOKEN') {
    runSerialized(async () => {
      const payload = message.payload || {};
      const data = await chrome.storage.local.get([STORAGE_KEYS.VOICE_STATE]);
      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      const nextState = {
        ...prevState,
        lastSpokenSummary: String(payload.lastSpokenSummary || ''),
        lastSpokenAt: Date.now(),
        updatedAt: Date.now(),
      };
      await chrome.storage.local.set({
        [STORAGE_KEYS.VOICE_STATE]: nextState,
      });
      return { ok: true };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_RECHECK_VOICEVOX') {
    runSerialized(async () => {
      await ensureOffscreenDocument();
      const probe = await probeVoicevoxAlive({ baseUrl: VOICEVOX_BASE_URL });
      const online = Boolean(probe.ok);
      const reason = probe.ok ? 'ok' : probe.reason === 'timeout' ? 'timeout' : 'unreachable';
      let styles = [];
      if (online) {
        styles = await listVoicevoxStyleIds({ baseUrl: VOICEVOX_BASE_URL });
      }
      const data = await chrome.storage.local.get([
        STORAGE_KEYS.VOICE_SETTINGS,
        STORAGE_KEYS.VOICE_STATE,
        STORAGE_KEYS.VOICE_QUEUE,
      ]);
      const currentSettings = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(data[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      if (styles.length > 0) {
        currentSettings.availableStyleIds = styles;
      }
      const queue = Array.isArray(data[STORAGE_KEYS.VOICE_QUEUE])
        ? data[STORAGE_KEYS.VOICE_QUEUE]
        : [];
      const isOverThreshold =
        currentSettings.enabled !== false &&
        currentSettings.mode === YT_VOICE_MODES.ALL &&
        queue.length >= YT_VOICE_AUTO_SELECT_QUEUE_THRESHOLD;

      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      const nextState = {
        ...prevState,
        effectiveMode: isOverThreshold ? YT_VOICE_MODES.SELECT : currentSettings.mode,
        autoSwitched: isOverThreshold,
        voicevoxOnline: online,
        voicevoxReason: reason,
        availableStyleCount: currentSettings.availableStyleIds.length,
        voicevoxCheckedAt: Date.now(),
        updatedAt: Date.now(),
      };
      await chrome.storage.local.set({
        [STORAGE_KEYS.VOICE_SETTINGS]: currentSettings,
        [STORAGE_KEYS.VOICE_STATE]: nextState,
      });
      if (online && currentSettings.enabled && queue.length > 0) {
        nudgeOffscreenDrain();
      }
      return { ok: true, online, reason, state: nextState };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_UPDATE_VOICE_SETTINGS') {
    runSerialized(async () => {
      const patch = message.payload || {};
      const data = await chrome.storage.local.get([
        STORAGE_KEYS.VOICE_SETTINGS,
        STORAGE_KEYS.VOICE_QUEUE,
        STORAGE_KEYS.VOICE_STATE,
      ]);
      const current = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(data[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      const next = {
        ...current,
        ...patch,
      };
      const queue = Array.isArray(data[STORAGE_KEYS.VOICE_QUEUE])
        ? data[STORAGE_KEYS.VOICE_QUEUE]
        : [];
      const nextQueue = next.enabled === false ? [] : queue;
      const isOverThreshold =
        next.enabled !== false &&
        next.mode === YT_VOICE_MODES.ALL &&
        nextQueue.length >= YT_VOICE_AUTO_SELECT_QUEUE_THRESHOLD;

      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      const updates = {
        [STORAGE_KEYS.VOICE_SETTINGS]: next,
        [STORAGE_KEYS.VOICE_STATE]: {
          ...prevState,
          effectiveMode: isOverThreshold ? YT_VOICE_MODES.SELECT : next.mode,
          autoSwitched: isOverThreshold,
          availableStyleCount: Array.isArray(next.availableStyleIds)
            ? next.availableStyleIds.length
            : prevState.availableStyleCount || YT_DEFAULT_STYLE_IDS.length,
          updatedAt: Date.now(),
        },
      };
      if (next.enabled === false) {
        updates[STORAGE_KEYS.VOICE_QUEUE] = [];
      }
      await chrome.storage.local.set(updates);
      if (next.enabled && nextQueue.length > 0) {
        nudgeOffscreenDrain();
      }
      return { ok: true, settings: next };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_CLEAR_VOICE_QUEUE') {
    runSerialized(async () => {
      const data = await chrome.storage.local.get([
        STORAGE_KEYS.VOICE_SETTINGS,
        STORAGE_KEYS.VOICE_STATE,
      ]);
      const settings = {
        ...DEFAULT_VOICE_SETTINGS,
        ...(data[STORAGE_KEYS.VOICE_SETTINGS] || {}),
      };
      const prevState = data[STORAGE_KEYS.VOICE_STATE] || {};
      await chrome.storage.local.set({
        [STORAGE_KEYS.VOICE_QUEUE]: [],
        [STORAGE_KEYS.VOICE_STATE]: {
          ...prevState,
          effectiveMode: settings.mode,
          autoSwitched: false,
          updatedAt: Date.now(),
        },
      });
      return { ok: true };
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'YT_FOLLOWER_END_ARM' || message.type === 'YT_FOLLOWER_END_NOW' || message.type === 'YT_FOLLOWER_END_LEAVE') {
    const arm = normalizeFollowerEndArm(message, sender?.tab?.id);
    if (!arm) {
      sendResponse({ ok: false });
      return false;
    }
    void (async () => {
      await loadFollowerEndWatch();
      followerEndArms.set(arm.tabId, arm);
      if (message.type === 'YT_FOLLOWER_END_NOW') {
        await onFollowerEndTabEvent({ type: 'stream-end', tabId: arm.tabId, videoKey: arm.videoKey });
      } else if (message.type === 'YT_FOLLOWER_END_LEAVE') {
        // ページが閉じる瞬間。登録が消えていても、知らせ自身の部屋番号で1回読む。
        await onFollowerEndTabEvent({ type: 'leave', tabId: arm.tabId, videoKey: arm.videoKey, arm });
      } else {
        await persistFollowerEndWatch();
      }
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void onFollowerEndTabEvent({ type: 'removed', tabId });
});
chrome.tabs.onUpdated.addListener((tabId, info) => {
  const ev = followerEndEventFromTabChange(info);
  if (!ev) return;
  void onFollowerEndTabEvent(ev.type === 'url' ? { type: 'url', tabId, url: ev.url } : { type: 'unseen-url', tabId });
});
