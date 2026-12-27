// content-boot.js — 記録エンジン(content.js・約1.5MB)を、配信の視聴フレームだけに載せる。
// トップや広告の iframe で解析すると、低スペックの PC で Chrome が固まる。
import { needsNicoEngineFrame, shouldPollNicoEngine, needsNicoVideoWatchFrame } from '../lib/nicoEngineBoot.js';
import { startPageStallWatch } from '../lib/stallTrace.js';
import { onPageMove } from './onPageMove.js';
import { needsYtVenue, showsVenueButton } from '../lib/youtube/ytVenueBoot.js';
import { isNicoLiveWatchUrl } from '../lib/broadcastUrl.js';
import { KEY_VENUE_BUTTON_VISIBLE } from '../lib/storageKeys.js';
import { createVenueEntryBoot } from './venueEntryBoot.js';
import { pageVenueList } from './listVenue.js';
import { installOrphanErrorQuiet } from '../lib/orphanErrorQuiet.js';

installOrphanErrorQuiet();

const root = /** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : window);
if (!root.__NLS_BOOT_ASKED__) {
  const hasPanel = () => {
    try {
      return !!(
        document.querySelector('.ga-ns-comment-panel') ||
        document.querySelector('.comment-panel')
      );
    } catch {
      return false;
    }
  };
  const isTop = () => {
    try {
      return window.self === window.top;
    } catch {
      return true;
    }
  };
  const ask = () => {
    if (root.__NLS_BOOT_ASKED__) return;
    if (!needsNicoEngineFrame(String(location.href || ''), { isTop: isTop(), hasCommentPanel: hasPanel() })) return;
    root.__NLS_BOOT_ASKED__ = true;
    if (!root.__nlStallWatch) {
      root.__nlStallWatch = startPageStallWatch({
        file: 'content-boot.js',
        send: (summary) => {
          try {
            chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: root.__nlStallWatch.takeFresh() });
          } catch { /* 計器 */ }
        },
      });
    }
    try {
      chrome.runtime.sendMessage({ type: 'NLS_BOOT_ENGINE', file: 'dist/content.js' }, (res) => {
        if (!res || res.ok !== true) root.__NLS_BOOT_ASKED__ = false;
      });
    } catch {
      root.__NLS_BOOT_ASKED__ = false;
    }
  };
  const askVideoWatch = () => {
    if (root.__NLS_VIDEO_WATCH_ASKED__) return;
    if (!needsNicoVideoWatchFrame(String(location.href || ''), isTop())) return;
    root.__NLS_VIDEO_WATCH_ASKED__ = true;
    try {
      chrome.runtime.sendMessage({ type: 'NLS_BOOT_ENGINE', file: 'dist/nico-video-watch.js' }, (res) => {
        if (!res || res.ok !== true) root.__NLS_VIDEO_WATCH_ASKED__ = false;
      });
    } catch {
      root.__NLS_VIDEO_WATCH_ASKED__ = false;
    }
  };
  /*
   * v0.1.2322(りんく 12-01「ニコニコ動画だと会場モードがでてない」): ニコニコ動画の通常動画にも「🏟 会場モード」のボタン。
   *   会場は YouTube・録画の動画と同じ視聴ページの中の会場(yt-venue-inline.js・席はニコ動のカード)で、判定は ytVenueBoot.js の1つ。
   *   上の枠だけ・1回だけ頼む(記録エンジン content.js は今まで通り載せない)。
   */
  const askVideoVenue = () => {
    if (root.__NLS_YT_VENUE_BOOT_ASKED__ || !isTop()) return;
    if (!needsYtVenue(String(location.href || ''))) return;
    root.__NLS_YT_VENUE_BOOT_ASKED__ = true;
    try {
      chrome.runtime.sendMessage({ type: 'NLS_BOOT_ENGINE', file: 'dist/yt-venue-inline.js' }, (res) => {
        if (!res || res.ok !== true) root.__NLS_YT_VENUE_BOOT_ASKED__ = false;
      });
    } catch {
      root.__NLS_YT_VENUE_BOOT_ASKED__ = false;
    }
  };
  const tickVideoWatch = () => {
    try { document.dispatchEvent(new CustomEvent('nlsb-nico-video-tick')); } catch { /* 入口がまだでも落とさない */ }
  };
  const askAll = () => {
    ask();
    askVideoWatch();
    askVideoVenue();
  };
  askAll();
  if (isTop()) {
    const isLive = () => isNicoLiveWatchUrl(location.href) && !/\/embed\//.test(location.pathname);
    const showEntry = createVenueEntryBoot({
      wanted: () => isLive() || showsVenueButton(location.href),
      settingKey: KEY_VENUE_BUTTON_VISIBLE,
      ignoresSetting: () => !isLive() && !pageVenueList.here(), // ニコ動の会場はこの設定を見ない(venue-inline-entry.js と同じ)
      askEngine: askAll,
      list: pageVenueList,
    });
    onPageMove(() => {
      showEntry();
      askAll();
    });
  }
  if (!root.__NLS_BOOT_ASKED__ && shouldPollNicoEngine(String(location.href || ''), isTop())) {
    const timer = setInterval(() => {
      askAll();
      if (root.__NLS_VIDEO_WATCH_ASKED__) tickVideoWatch();
      if (root.__NLS_BOOT_ASKED__) clearInterval(timer);
    }, 1000);
    setTimeout(() => clearInterval(timer), 120000);
  }
}
