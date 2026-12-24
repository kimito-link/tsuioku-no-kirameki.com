/**
 * ttFeedVideo.js — TikTok の「おすすめ」など、動画を縦に送って見る画面で「いま見ている動画」を決める。
 *   この画面は動画を送っても URL が /foryou のまま変わらないので、画面の中央にかかる動画の番号と投稿者から、その動画の住所を作る。
 * 【この箱に入らないもの】storage / chrome.* / タイマー・Observer(呼ぶ側の既存の見回りで読む)
 *
 * 2026-12-24 本物のページで確認:
 *   - 動画の番号は section[data-e2e="feed-video"][data-player-item-id]。いまの1本と次の1本だけに付く。
 *   - 投稿者は動画の外の重ね表示にある。動画を送った直後の約 150ms は前の動画の人が残る(5回中1回)。
 */
import { parseTiktokVideoFromUrl } from '../videoWatch/vodWatchUrl.js';

/** 番号が変わってから投稿者が追いつくまで待つ時間 */
export const TT_FEED_SETTLE_MS = 400;

/** 動画を縦に送って見る画面か(URL に動画の番号が無い) @param {unknown} href */
export function isTtFeedUrl(href) {
  try {
    const u = new URL(String(href || ''));
    return /^(?:www\.)?tiktok\.com$/i.test(u.hostname) && /^\/(?:foryou|following|friends)?\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** 画面の中央にかかっている動画の番号と投稿者 @param {Document} doc */
function visibleVideo(doc) {
  const middle = (doc.defaultView?.innerHeight || 0) / 2;
  const box = [...doc.querySelectorAll('section[data-e2e="feed-video"][data-player-item-id]')].find((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= middle && r.bottom > middle;
  });
  // 投稿者がライブ中だと href が /@名前/live?… になる
  const author = doc.querySelector('[data-e2e="cinema-creator-identity"] a[href^="/@"]')?.getAttribute('href') || '';
  return { id: box?.getAttribute('data-player-item-id') || '', user: author.slice(2).split(/[/?#]/)[0] };
}

/** @returns {(doc: Document, now?: number) => string} いま見ている動画の住所。動画が無ければ '' */
export function createTtFeedVideoReader() {
  let shown = '';
  let shownId = '';
  let nextId = '';
  let nextAt = 0;
  return (doc, now = Date.now()) => {
    const { id, user } = visibleVideo(doc);
    if (!id) {
      shown = shownId = nextId = '';
      return '';
    }
    if (id === shownId) return shown;
    if (id !== nextId) {
      nextId = id;
      nextAt = now;
    }
    if (shownId && now - nextAt < TT_FEED_SETTLE_MS) return shown;
    const url = `https://www.tiktok.com/@${user}/video/${id}`;
    if (!parseTiktokVideoFromUrl(url)) return shown;
    shown = url;
    shownId = id;
    return shown;
  };
}

/** 保存してある「いま見ている動画」が、このタブのものか @param {{ id?: number, url?: string } | null | undefined} tab @param {{ feedTabId?: number, videoId?: string } | null | undefined} wrap */
export function isTtFeedVideoOfTab(tab, wrap) {
  return !!wrap && tab?.id != null && wrap.feedTabId === tab.id && isTtFeedUrl(tab.url) && /^ttvid:/.test(String(wrap.videoId || ''));
}
