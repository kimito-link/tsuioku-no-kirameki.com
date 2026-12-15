// ytVenueCommentFeed.js — 視聴ページの会場(venue-inline-entry.js)と、ページの世界の「コメントを全部読む」(ytCommentFeedPage.js)をつなぐ。
// v0.1.2303(council/yt-all-comments-PLAN.md)。読んだ数と状態は、ページの世界の知らせ(postMessage)をそのまま数えるだけ。
//   合図(続きを読む・全部読む・止める)は DOM イベントを1つ送るだけ。通信・タイマー・Observer はここでは使わない。
import { createYtCommentFeedStore, YT_COMMENT_FEED_LOAD_EVENT } from '../../src/lib/youtube/ytCommentFeedStore.js';

/**
 * @param {{ getVideoId: () => string }} deps
 */
export function createYtVenueCommentFeed(deps) {
  const store = createYtCommentFeedStore();
  /** @type {(() => void)[]} */
  const listeners = [];
  window.addEventListener('message', (ev) => {
    try {
      if (ev.source !== window) return;
      const d = /** @type {any} */ (ev.data);
      if (!d || typeof d !== 'object' || d.videoId !== deps.getVideoId()) return;
      if (!store.accept(d)) return;
      for (const cb of listeners) {
        try {
          cb();
        } catch {
          /* 1つの描き直しの失敗で他を止めない */
        }
      }
    } catch {
      /* 形の違う知らせは捨てる */
    }
  });
  return {
    getState() {
      const vid = deps.getVideoId();
      if (!vid) return null;
      if (store.videoId() !== vid || store.size() === 0) {
        const st = store.videoId() === vid ? store.state() : null;
        // 0件のまま done にすると「0件読み込み済み 続きはもうありません」になる。読み込み中と失敗だけ伝える。
        if (st && (st.loading || st.error)) return { ...st, loaded: 0, total: store.total(), done: false };
        return {};
      }
      return { loaded: store.size(), total: store.total(), ...store.state(), full: store.full() };
    },
    /** @param {'more' | 'all' | 'stop'} mode */
    request(mode) {
      const vid = deps.getVideoId();
      if (!vid || !/^[A-Za-z0-9_-]{11}$/.test(vid)) return;
      try {
        document.dispatchEvent(new CustomEvent(YT_COMMENT_FEED_LOAD_EVENT, { detail: `${mode}:${vid}` }));
      } catch {
        /* 合図が送れなくても会場は止めない */
      }
    },
    /** @param {() => void} cb */
    onChange(cb) {
      if (typeof cb === 'function') listeners.push(cb);
    },
  };
}
