/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場(yt-venue-inline.js)をそのページに載せるかの判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】YouTube 等のトップページで 800KB 級の会場スクリプトを解析しない判断はここだけ
 *
 * ytVenueBoot.js — 会場スクリプトは配信の視聴ページだけで要る。
 * ホームや検索でも解析すると、タブが多い低スペックの PC でインストール直後に固まる。
 */

import { parseAbLoginFromUrl } from '../abema/abParse.js';
import { isTtFeedUrl } from '../tiktok/ttFeedVideo.js';
import { platformChannelOfUrl } from '../platform/streamPlatform.js';
import { parseTcUserFromUrl } from '../twitcasting/tcParse.js';
import { parseKickVodFromUrl, venueVideoPageFromUrl } from '../videoWatch/vodWatchUrl.js';
import { parseYtVideoIdFromUrl, ytHandleLivePath } from './ytPageMeta.js';

/**
 * @param {string} href
 * @returns {boolean}
 */
export function needsYtVenue(href) {
  let url;
  try {
    url = new URL(String(href || ''));
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname || '';
  if (host === 'www.youtube.com') return /^\/(watch|live|shorts)(\/|$)/.test(path) || Boolean(ytHandleLivePath(url.href));
  // v0.1.2263: Twitch・Kick・ツイキャスの録画、TikTok の動画のページにも会場を載せる(YouTube の動画と同じ会場)
  // v0.1.2322: 録画・動画のページは全サービス(ABEMA の見逃し・SHOWROOM のプレミアム・ミクチャ・ふわっちのアーカイブ)と
  //   ニコニコ動画も(venueVideoPageFromUrl が正本)。下のライブの判定より先に見る(ミクチャの /live_archives を配信と取り違えない)
  if (venueVideoPageFromUrl(url.href)) return true;
  if (host === 'www.twitch.tv') {
    if (path === '/' || path === '') return false;
    if (/^\/(directory|search|downloads|settings|subscriptions|wallet|inventory|videos|clips|moderator|drops)(\/|$)/.test(path)) {
      return false;
    }
    return /^\/[^/]+/.test(path);
  }
  if (host === 'kick.com') {
    if (path === '/' || path === '') return false;
    if (/^\/(categories|following|search)(\/|$)/.test(path)) return false;
    if (parseKickVodFromUrl(url.href)) return false;
    return /^\/[^/]+/.test(path);
  }
  if (host === 'whowatch.tv' || host.endsWith('.whowatch.tv')) return /\/viewer\//.test(path);
  if (host === 'www.showroom-live.com') return /\/r\//.test(path);
  if (host === 'mixch.tv') return /\/live/.test(path);
  if (host === 'www.tiktok.com' || host === 'tiktok.com') return isTtFeedUrl(url.href) || /\/live(\/|$)/.test(path);
  if (host === 'twitcasting.tv' || host === 'www.twitcasting.tv') return !!parseTcUserFromUrl(url.href);
  // ABEMA(#608): 放送中のチャンネル・ライブイベントの視聴ページ。見逃し（/video/episode）は上の録画・動画の判定で載る(v0.1.2322)。
  if (host === 'abema.tv' || host === 'www.abema.tv') return !!parseAbLoginFromUrl(url.href);
  return false;
}

/**
 * 「会場モード」のボタンを出すページか。会場を載せるページより狭い(チャンネルの紹介・クリップの一覧などでは、載せても会場は作られない)。
 * @param {string} href 見ている動画・配信の URL(watchPageUrl)
 * @returns {boolean}
 */
export function showsVenueButton(href) {
  if (!needsYtVenue(href)) return false;
  const url = new URL(href);
  if (url.hostname.toLowerCase() === 'www.youtube.com') {
    return Boolean(parseYtVideoIdFromUrl(url.href) || ytHandleLivePath(url.href));
  }
  return Boolean(venueVideoPageFromUrl(url.href) || platformChannelOfUrl(url.href));
}
