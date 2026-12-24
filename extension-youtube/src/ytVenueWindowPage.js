// ytVenueWindowPage.js — 別ウィンドウの会場(yt-venue.html)へ渡す、元の配信のタブと映像の枠。
import { streamKeyForWatchUrl, videoIdForPseudoLv, watchUrlForStreamKey } from './ytNicoShim.js';
import { focusOrOpenWatchTab } from '../../src/extension/venueWindowVideo.js';
import { venueVideoEmbed } from '../../src/lib/venueWindowVideo.js';
import { watchUrlMatchesStreamKey } from '../../src/lib/platform/streamPlatform.js';

/**
 * 別ウィンドウの会場の、元の配信のタブと映像の枠。
 * @param {string} lv 疑似 lv
 */
export function ytVenueWindowPage(lv) {
  // 疑似 lv と配信の対応は、記録のまとめを読み終わってから分かる
  const keyWhenKnown = async () => {
    for (let i = 0; i < 20 && !videoIdForPseudoLv(lv); i += 1) await new Promise((r) => { setTimeout(r, 300); });
    return videoIdForPseudoLv(lv);
  };
  return {
    videoEmbed: async () => venueVideoEmbed(await keyWhenKnown()),
    openWatch: async () => {
      const key = await keyWhenKnown();
      if (key) await focusOrOpenWatchTab(watchUrlForStreamKey(key), (url) => streamKeyForWatchUrl(url) === key || watchUrlMatchesStreamKey(url, key));
    }
  };
}
