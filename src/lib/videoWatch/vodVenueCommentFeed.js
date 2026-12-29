/**
 * 【層】L1 小さな橋(DOM の属性とイベントだけ・通信/タイマー/Observer/storage は持たない)
 * 【この箱に入るもの】Twitch 録画の「コメントの続きを読む」を、会場(venueVideoGrid の commentFeed)と録画の入口(vod-video-watch-entry)でつなぐ
 * 【この箱に入らないもの】コメントを読む処理(twVodCommentSeed.js)・席の描画(venueVideoGrid.js)
 * 【書けるstorageキー】なし
 *
 * v0.1.2369(りんく「動画の会場も横の欄も、スクロールするほど人数もコメント数も増え続けて」):
 *   YouTube には commentFeed(続きを読む)があるが、Twitch 録画には無く、最初の 1 ページ(約 50 件)で止まっていた。
 *   同じ形の commentFeed を作り、会場を下まで送ると録画の入口へ「続きを読んで」の合図が届く。
 *   同じ拡張の content script どうしなので、文書の属性とイベントで足りる(新しい通信路は作らない)。
 */

export const VOD_FEED_STATE_ATTR = 'data-nl-vod-feed';
export const VOD_FEED_REQUEST_EVENT = 'nls-vod-feed-request';
export const VOD_FEED_STATE_EVENT = 'nls-vod-feed-state';

/**
 * 入口が、いまの録画の状態を書く。
 * @param {Document} doc
 * @param {string} videoId
 * @param {{ loaded?: number, loading?: boolean, hasMore?: boolean, done?: boolean, full?: boolean, error?: string }} st
 */
export function publishVodFeedState(doc, videoId, st) {
  try {
    const v = JSON.stringify({ videoId: String(videoId || ''), ...st });
    const el = doc.documentElement;
    if (el.getAttribute(VOD_FEED_STATE_ATTR) === v) return;
    el.setAttribute(VOD_FEED_STATE_ATTR, v);
    doc.dispatchEvent(new CustomEvent(VOD_FEED_STATE_EVENT));
  } catch { /* 状態が出せなくても読み込みは続く */ }
}

/**
 * 入口が、会場からの合図を受ける。
 * @param {Document} doc
 * @param {(mode: 'more' | 'auto' | 'all' | 'stop' | 'influence') => void} cb auto=人が押さずに会場が続きを頼む
 */
export function onVodFeedRequest(doc, cb) {
  doc.addEventListener(VOD_FEED_REQUEST_EVENT, (ev) => {
    const mode = String(/** @type {CustomEvent} */ (ev).detail || '');
    if (mode === 'more' || mode === 'auto' || mode === 'all' || mode === 'stop' || mode === 'influence') cb(mode);
  });
}

/**
 * 会場に渡す commentFeed(YouTube のものと同じ getState / request / onChange)。
 * @param {Document} doc
 * @param {{ getVideoId: () => string }} deps
 */
export function createVodVenueCommentFeed(doc, deps) {
  /** @type {(() => void)[]} */
  const listeners = [];
  doc.addEventListener(VOD_FEED_STATE_EVENT, () => {
    for (const cb of listeners) { try { cb(); } catch { /* 1つの描き直しの失敗で他を止めない */ } }
  });
  return {
    /** 会場は、録画のコメントの読み取り(DOM の読み直し)も 5 秒ごとに続ける */
    alsoReread: true,
    getState() {
      const vid = deps.getVideoId();
      if (!vid) return null;
      try {
        const o = JSON.parse(doc.documentElement.getAttribute(VOD_FEED_STATE_ATTR) || 'null');
        if (o && o.videoId === vid) { const rest = { ...o }; delete rest.videoId; return rest; }
      } catch { /* 読めなければ「まだ」 */ }
      return {};
    },
    /** @param {'more' | 'auto' | 'all' | 'stop' | 'influence'} mode */
    request(mode) {
      try { doc.dispatchEvent(new CustomEvent(VOD_FEED_REQUEST_EVENT, { detail: mode })); } catch { /* 合図が送れなくても会場は止めない */ }
    },
    /** @param {() => void} cb */
    onChange(cb) {
      if (typeof cb === 'function') listeners.push(cb);
    },
  };
}
