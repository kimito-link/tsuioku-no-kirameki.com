// watchPageUrl.js — 視聴ページの入口・会場が共通で使う「いま見ている配信・動画の住所」(L1)。
//   ふつうは location.href。TikTok のおすすめのように URL が動画を表さない画面では、画面に出ている動画の住所。
import { createTtFeedVideoReader, isTtFeedUrl } from '../lib/tiktok/ttFeedVideo.js';

/** いま見ている動画が変わった知らせ(会場の見回りが出し、録画・動画の入口が受ける) */
export const WATCH_VIDEO_CHANGED_EVENT = 'nlsb-watch-video-changed';

const root = /** @type {any} */ (globalThis);

/** @returns {string} */
export function watchPageUrl() {
  const href = String(location.href || '');
  if (!isTtFeedUrl(href)) return href;
  // 同じページの会場と入口が同じ答えを持つように、読み手は1つ
  root.__nlTtFeedVideo ??= createTtFeedVideoReader();
  return root.__nlTtFeedVideo(document) || href;
}
