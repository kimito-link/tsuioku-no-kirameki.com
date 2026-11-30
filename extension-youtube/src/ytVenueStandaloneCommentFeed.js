// ytVenueStandaloneCommentFeed.js — 別窓の会場(yt-venue.html?lv=疑似lv)の「コメントを全部読む」の行とボタン(v0.1.2304)。
// v0.1.2303 は視聴ページの中の会場(venue-inline-entry.js)にしか渡しておらず、別窓の会場には行もボタンも出なかった(PC 実測)。
//   読んだ数と状態: 保存済みの動画のカード(横の欄と同じ正本)の commentFeed をそのまま読むだけ。
//   合図(全部読む・続き・止める): その動画を開いている YouTube のタブへ 1 通送るだけ(視聴ページの content script が
//   ページの世界へ同じ合図を渡す)。通信・タイマー・Observer・権限は増やさない。
import { KEY_YT_VIDEO_WATCH_CARD } from '../../src/lib/storageKeys.js';
import { videoCardWrapForPseudoLv } from '../../src/lib/youtube/ytVenueStandaloneVideo.js';
import { YT_COMMENT_FEED_TAB_MSG } from '../../src/lib/youtube/ytCommentFeedStore.js';

/**
 * @param {string} lv 別窓の会場の ?lv=(疑似 lv)
 * @param {{ chrome?: any }} [deps]
 */
export function createYtVenueStandaloneCommentFeed(lv, deps = {}) {
  const c = deps.chrome || (typeof chrome !== 'undefined' ? chrome : null);
  const want = String(lv || '').trim().toLowerCase();
  /** @type {(() => void)[]} */
  const listeners = [];
  /** @type {any} */
  let wrap = null;
  const take = (/** @type {any} */ w) => {
    const got = videoCardWrapForPseudoLv([w], want);
    if (!got) return false;
    wrap = got;
    return true;
  };
  const notify = () => {
    for (const cb of listeners) {
      try {
        cb();
      } catch {
        /* 1つの描き直しの失敗で他を止めない */
      }
    }
  };
  try {
    c?.storage?.local?.get?.([KEY_YT_VIDEO_WATCH_CARD])?.then?.((/** @type {any} */ bag) => {
      if (take(bag?.[KEY_YT_VIDEO_WATCH_CARD])) notify();
    }).catch?.(() => {});
    c?.storage?.onChanged?.addListener?.((/** @type {any} */ changes, /** @type {string} */ area) => {
      if (area !== 'local' || !changes?.[KEY_YT_VIDEO_WATCH_CARD]) return;
      if (take(changes[KEY_YT_VIDEO_WATCH_CARD].newValue)) notify();
    });
  } catch {
    /* 読めなくても会場は止めない(行が出ないだけ) */
  }
  const videoId = () => {
    const v = wrap ? String(wrap.videoId || '') : '';
    return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : '';
  };
  return {
    getState() {
      if (!videoId() || wrap?.card?.kind !== 'video') return null;
      const f = wrap.commentFeed;
      // まだ何も読んでいない(コメント欄を開く前): 数は出さず、ボタンだけ
      return f && typeof f === 'object' ? { ...f } : {};
    },
    /** @param {'more' | 'all' | 'stop'} mode */
    async request(mode) {
      const vid = videoId();
      if (!vid || !c?.tabs?.query || !c?.tabs?.sendMessage) return;
      try {
        const tabs = await c.tabs.query({});
        for (const t of tabs || []) {
          if (!t || typeof t.id !== 'number') continue;
          let u;
          try {
            // 別窓の会場では ytNicoShim.js が tab.url をニコ生の形に写す。本当の住所は __ytUrl に残っている
            u = new URL(String(t.__ytUrl || t.url || ''));
          } catch {
            continue;
          }
          if (u.hostname !== 'www.youtube.com' || u.pathname !== '/watch' || u.searchParams.get('v') !== vid) continue;
          try {
            await c.tabs.sendMessage(t.id, { type: YT_COMMENT_FEED_TAB_MSG, detail: `${mode}:${vid}` }, { frameId: 0 });
          } catch {
            /* そのタブに届かなくても次のタブへ */
          }
        }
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
