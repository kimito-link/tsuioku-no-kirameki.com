// yt-page-boot.js — 会場(yt-venue-inline.js・約800KB)を配信の視聴ページだけに載せる。
// ホームや検索で解析すると、タブが多い低スペックの PC でインストール直後に固まる。
import { needsYtVenue, showsVenueButton } from '../lib/youtube/ytVenueBoot.js';
import { watchPageUrl } from './watchPageUrl.js';
import { onPageMove } from './onPageMove.js';
import { startPageStallWatch } from '../lib/stallTrace.js';
import { readYtRelatedChipSnapshot } from '../lib/youtube/ytRelatedChipSnapshot.js';
import { ytRelatedVideosFromDom, countYtRelatedLiveVideos } from '../lib/youtube/ytRelatedVideos.js';
import { readYtVideoCommentThreadSnapshot } from '../lib/youtube/ytVideoCommentThreadSnapshot.js';
import { YT_COMMENT_FEED_MAX } from '../lib/youtube/ytCommentFeedStore.js';
import { YT_DOM_SCAN_CHUNK, ytPageExportSnapshotReady } from '../lib/youtube/ytVideoWatchMeta.js';
import { yieldToMainThread } from '../lib/bigRecordYield.js';
import { youtubeExportPageMatchesVideo } from '../lib/youtube/youtubeExportTabMatch.js';
import { KEY_VENUE_BUTTON_VISIBLE, YT_MERGED_KEY_PREFIX } from '../lib/storageKeys.js';
import { createVenueEntryBoot } from './venueEntryBoot.js';
import { igHomeVenueList } from './igHomeVenueList.js';
import { installWatchFrameCaptureListener } from '../lib/platform/watchFrameCapture.js';

/** @param {string} [href] */
function isYoutubeWatchPage(href) {
  try {
    const u = new URL(String(href || (typeof location !== 'undefined' ? location.href : '') || ''));
    if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return false;
    const path = u.pathname || '';
    return path === '/watch' || path.startsWith('/watch/') || path.startsWith('/live/') || path.startsWith('/shorts/');
  } catch {
    return false;
  }
}

// v0.1.2317: 横の欄の「📷 スクショ」の答え口(YouTube 以外の配信ページ。YouTube は content-chat の YT_CAPTURE_FRAME_IN_PAGE のまま)
if (typeof location !== 'undefined' && !/(^|\.)youtube\.com$/i.test(String(location.hostname || ''))) installWatchFrameCaptureListener();

// 書き出しタブからの一度きりの読み取り。新しい Observer・タイマー・通信は足さない。
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'YT_READ_PAGE_EXPORT_SNAPSHOT') return undefined;
    if (!isYoutubeWatchPage()) {
      try { sendResponse({ ok: false, reason: 'not-watch' }); } catch { /* 閉じたタブ */ }
      return false;
    }
    const wantedVideoId = String(msg.videoId || '').trim();
    if (!wantedVideoId || !youtubeExportPageMatchesVideo(typeof location !== 'undefined' ? location.href : '', wantedVideoId)) {
      try { sendResponse({ ok: false, reason: 'video-mismatch' }); } catch { /* 閉じたタブ */ }
      return false;
    }
    try {
      // スクレイプ直前にもう一度確認する（途中で次の動画へ移っていることがある）。
      if (!youtubeExportPageMatchesVideo(typeof location !== 'undefined' ? location.href : '', wantedVideoId)) {
        try { sendResponse({ ok: false, reason: 'video-mismatch' }); } catch { /* 閉じたタブ */ }
        return false;
      }
      // v0.1.2265: URL が B でも、画面の枠がまだ A のときは読まない(前の動画のコメントを付けない)
      const ready = ytPageExportSnapshotReady(document, wantedVideoId);
      if (ready.ok !== true) {
        try { sendResponse({ ok: false, reason: ready.reason }); } catch { /* 閉じたタブ */ }
        return false;
      }
      const relatedChipRaw = readYtRelatedChipSnapshot(document, {
        operatorChannelId: String(msg.operatorChannelId || ''),
        operatorChannelName: String(msg.operatorChannelName || ''),
        operatorHandle: String(msg.operatorHandle || ''),
        videoId: wantedVideoId,
      });
      const relatedLiveCount = countYtRelatedLiveVideos(ytRelatedVideosFromDom(document));
      const relatedChip = relatedChipRaw
        ? (relatedLiveCount > 0 ? { ...relatedChipRaw, liveCount: relatedLiveCount } : relatedChipRaw)
        : null;
      // 画面のコメントは 80 件ずつ読み、続きがあるときだけ手を返す。応答は読み終わりまで待つ。
      void (async () => {
        /** @type {any[]} */
        const commentThreads = [];
        const progress = { next: 0, done: false };
        while (!progress.done && commentThreads.length < YT_COMMENT_FEED_MAX) {
          const before = progress.next;
          const part = readYtVideoCommentThreadSnapshot(document, {
            videoId: wantedVideoId,
            limit: YT_COMMENT_FEED_MAX - commentThreads.length,
            start: progress.next,
            budget: YT_DOM_SCAN_CHUNK,
            progress,
          });
          if (part.length) commentThreads.push(...part);
          if (progress.done || part.length === 0 || progress.next === before) break;
          await yieldToMainThread();
        }
        try { sendResponse({ ok: true, relatedChip, commentThreads, videoId: wantedVideoId }); } catch { /* 閉じたタブ */ }
      })();
      return true;
    } catch (err) {
      try { sendResponse({ ok: false, reason: String(err && err.message || err) }); } catch { /* 閉じたタブ */ }
    }
    return false;
  });
}


const root = /** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : window);
if (!root.__NLS_YT_VENUE_BOOT_ASKED__) {
  let retries = 0;
  /** 載せるのに失敗したら、同じページのまま少しだけやり直す */
  const retry = () => {
    if ((retries += 1) <= 5) setTimeout(ask, 1000);
  };
  const ask = () => {
    if (root.__NLS_YT_VENUE_BOOT_ASKED__) return;
    if (!needsYtVenue(String(location.href || ''))) return;
    root.__NLS_YT_VENUE_BOOT_ASKED__ = true;
    if (!root.__nlStallWatch) {
      root.__nlStallWatch = startPageStallWatch({
        file: 'yt-page-boot.js',
        send: (summary) => {
          try {
            chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: root.__nlStallWatch.takeFresh() });
          } catch { /* 計器 */ }
        },
      });
    }
    try {
      chrome.runtime.sendMessage({ type: 'NLS_BOOT_ENGINE', file: 'dist/yt-venue-inline.js' }, (res) => {
        if (res && res.ok === true) return;
        root.__NLS_YT_VENUE_BOOT_ASKED__ = false;
        retry();
      });
    } catch {
      root.__NLS_YT_VENUE_BOOT_ASKED__ = false;
    }
  };
  const showEntry = createVenueEntryBoot({
    wanted: () => showsVenueButton(watchPageUrl()),
    settingKey: YT_MERGED_KEY_PREFIX + KEY_VENUE_BUTTON_VISIBLE,
    askEngine: () => { retries = 0; ask(); },
    list: igHomeVenueList,
  });
  ask();
  onPageMove(() => {
    showEntry();
    ask();
  });
}
