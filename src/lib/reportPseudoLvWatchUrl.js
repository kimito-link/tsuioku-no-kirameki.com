// reportPseudoLvWatchUrl.js — 疑似 lv(Twitch・YouTube など、lv9 + 11桁)のレポートに出す「配信のページ」の住所。
//   マーケの書き出しは疑似 lv から作ったニコ生の住所(live.nicovideo.jp/watch/lv9…)を渡し、
//   横の欄のスナップショットの url も同じ作り物。そのままだとコメント記録の章の「概要」に、開いても別物の住所が出ていた。
//   本当の住所は、YouTube 版の入口(ytNicoShim)が登録する ytLvMetaForLv の watchUrl(配信キーから作る)。
//   分からなければ ''(呼び出し側は URL の行を出さない。違う住所は出さない)。ニコ生の本物の lv はここを通さない。
import { isYtPseudoLvShape } from './youtube/ytPseudoLv.js';
import { ytLvMetaForLv } from './youtube/ytLvKeyBridge.js';
import { safeHttpUrl } from './htmlText.js';

/** ニコ生の番組ページか(疑似 lv にとっては必ず作り物) @param {string} url */
function isNicoLiveWatchUrl(url) {
  try {
    return new URL(url).hostname.toLowerCase() === 'live.nicovideo.jp';
  } catch {
    return true; // 読めない住所は出さない
  }
}

/**
 * @param {unknown} liveId
 * @param {unknown[]} [fallbacks] スナップショットの url・呼び出し側が渡した watch URL(作り物でなければ使う)
 * @returns {string} http/https の住所か ''
 */
export function pseudoLvReportWatchUrl(liveId, fallbacks = []) {
  const lid = String(liveId || '').trim();
  if (!isYtPseudoLvShape(lid)) return '';
  for (const raw of [ytLvMetaForLv(lid)?.watchUrl, ...fallbacks]) {
    const url = safeHttpUrl(raw);
    if (url && !isNicoLiveWatchUrl(url)) return url;
  }
  return '';
}
