/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】Twitch / Kick / ツイキャス / ABEMA / TikTok / SHOWROOM プレミアムタイムシフト /
 *   ミクチャ配信アーカイブ / ふわっち配信履歴 / Instagram の投稿・リール の通常動画（VOD）URL の判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / ライブ配信の判定
 * 【書けるstorageキー】なし
 * 【正本宣言】これらのサービスの「通常動画ページ」URL はこのファイルだけが決める
 *
 * ライブ配信のチャンネル URL は既存の parse*FromUrl のまま（空を返すものは変えない）。
 * ABEMA の parseAbLoginFromUrl は見逃し（p-）も login にするが、会場・同時接続は出さない。
 */

import { isKickSlug } from '../kick/kickChatParse.js';
import { isTcUser } from '../twitcasting/tcParse.js';
import { isTtUniqueId } from '../tiktok/ttParse.js';
import { isSrRoomKey } from '../showroom/srParse.js';
import { isMxUserId } from '../mixch/mxParse.js';
import { isWwLiveId } from '../whowatch/wwParse.js';
import { igShortcodeFromUrl, isIgShortcode } from '../instagram/igParse.js';
import { nicoVideoIdFromUrl } from '../niconico/nicoVideoWatchMeta.js';

/**
 * @typedef {{
 *   platform: 'twitch' | 'kick' | 'twitcasting' | 'abema' | 'tiktok' | 'showroom' | 'mixch' | 'whowatch' | 'instagram',
 *   videoId: string,
 *   pageKey: string,
 *   ownerId: string,
 *   href: string,
 * }} VodWatchPage
 */

/** @param {unknown} raw @returns {URL | null} */
function parseUrl(raw) {
  try {
    return new URL(String(raw || ''));
  } catch {
    return null;
  }
}

/**
 * Twitch の VOD: https://www.twitch.tv/videos/<id>
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseTwitchVodFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/(^|\.)twitch\.tv$/i.test(u.hostname)) return null;
  const m = /^\/videos\/(\d{5,20})\/?$/i.exec(u.pathname);
  if (!m) return null;
  const videoId = m[1];
  return { platform: 'twitch', videoId, pageKey: `twvod:${videoId}`, ownerId: '', href: u.href };
}

/**
 * Kick の VOD: https://kick.com/<ch>/videos/<id>
 * id は数字でも、公開ページで確認した ULID（01a20f53-…）でもよい。一覧 /<ch>/videos は対象外。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseKickVodFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?kick\.com$/i.test(u.hostname)) return null;
  const m = /^\/([^/]+)\/videos\/([a-z0-9][a-z0-9-]{4,79})\/?$/i.exec(u.pathname);
  if (!m) return null;
  const channel = m[1].toLowerCase();
  const videoId = m[2];
  if (!isKickSlug(channel)) return null;
  if (channel === 'videos' || channel === 'video' || channel === 'clips') return null;
  return { platform: 'kick', videoId, pageKey: `kkvod:${channel}/${videoId}`, ownerId: channel, href: u.href };
}

/**
 * ツイキャスの録画: https://twitcasting.tv/<user>/movie/<id>
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseTwitcastingMovieFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?twitcasting\.tv$/i.test(u.hostname)) return null;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  const m = /^\/([^/]+)\/movie\/(\d{1,20})\/?$/.exec(path);
  if (!m) return null;
  const user = m[1].toLowerCase();
  if (!isTcUser(user)) return null;
  const videoId = m[2];
  return { platform: 'twitcasting', videoId, pageKey: `tcmov:${user}/${videoId}`, ownerId: user, href: u.href };
}

/**
 * ABEMA のエピソード（見逃し）: https://abema.tv/video/episode/<id>
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseAbemaEpisodeFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?abema\.tv$/i.test(u.hostname)) return null;
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const m = /^\/video\/episode\/([a-z0-9][a-z0-9_-]{0,60})$/i.exec(path);
  if (!m) return null;
  const videoId = m[1].toLowerCase();
  return { platform: 'abema', videoId, pageKey: `abep:${videoId}`, ownerId: '', href: u.href };
}

/**
 * TikTok の通常動画: https://www.tiktok.com/@user/video/<id>
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseTiktokVideoFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?tiktok\.com$/i.test(u.hostname)) return null;
  const m = /^\/@([A-Za-z0-9_.]{2,24})\/video\/(\d{5,30})\/?$/.exec(u.pathname);
  if (!m || !isTtUniqueId(m[1])) return null;
  const user = m[1];
  const videoId = m[2];
  return { platform: 'tiktok', videoId, pageKey: `ttvid:${user.toLowerCase()}/${videoId}`, ownerId: user, href: u.href };
}

/**
 * SHOWROOM のプレミアムライブ／タイムシフト: https://www.showroom-live.com/premium_live/<room>/<id>
 *   通常のライブ部屋 /r/<room> は対象外（ライブ部品を壊さない）。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseShowroomPremiumLiveFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?showroom-live\.com$/i.test(u.hostname)) return null;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  const m = /^\/premium_live\/([^/]+)\/([A-Za-z0-9][A-Za-z0-9_-]{0,31})\/?$/.exec(path);
  if (!m) return null;
  const room = m[1];
  const videoId = m[2];
  if (!isSrRoomKey(room)) return null;
  return { platform: 'showroom', videoId, pageKey: `srpl:${room}/${videoId}`, ownerId: room, href: u.href };
}

/**
 * ミクチャの配信アーカイブ 1 本: https://mixch.tv/u/<userId>/live_archives/<archiveId>
 *   一覧 /u/<id>/live_archives とライブ /u/<id>/live は対象外。
 *   公式番組の個別: /official/archive/<id>（一覧 /official/archive/series は対象外）。
 *   ムービー（動画）: /m/<id>。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseMixchArchiveFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?mixch\.tv$/i.test(u.hostname)) return null;
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const one = /^\/u\/(\d{1,15})\/live_archives\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(path);
  if (one && isMxUserId(one[1])) {
    return { platform: 'mixch', videoId: one[2], pageKey: `mxarc:${one[1]}/${one[2]}`, ownerId: one[1], href: u.href };
  }
  const official = /^\/official\/archive\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(path);
  if (official && official[1].toLowerCase() !== 'series') {
    return { platform: 'mixch', videoId: official[1], pageKey: `mxoff:${official[1]}`, ownerId: '', href: u.href };
  }
  const movie = /^\/m\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(path);
  if (movie) {
    return { platform: 'mixch', videoId: movie[1], pageKey: `mxmov:${movie[1]}`, ownerId: '', href: u.href };
  }
  return null;
}

/**
 * ふわっちの配信履歴(アーカイブ)の受け皿。ライブ /viewer/<id> とプロフィールは対象外。
 *   確認できた安全な形: /archives/<liveId>（数字）。他の推測パスは載せない。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseWhowatchArchiveFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^(?:www\.)?whowatch\.tv$/i.test(u.hostname)) return null;
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const m = /^\/archives\/(\d{1,20})$/.exec(path);
  if (!m || !isWwLiveId(m[1])) return null;
  return { platform: 'whowatch', videoId: m[1], pageKey: `wwarc:${m[1]}`, ownerId: '', href: u.href };
}

/**
 * Instagram の投稿（画像・動画・リール）: https://www.instagram.com/p/<code>/ ・ /reel/ ・ /reels/ ・ /<user>/p/<code>/
 *   同じ投稿は、どの形の URL でも同じ鍵になる。投稿した人は URL に無いことがあるので空。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function parseInstagramPostFromUrl(raw) {
  const videoId = igShortcodeFromUrl(raw);
  return videoId ? { platform: 'instagram', videoId, pageKey: `igpost:${videoId}`, ownerId: '', href: String(raw) } : null;
}

/**
 * 通常動画ページならその情報。ライブ配信や一覧ページなら null。
 * @param {unknown} raw
 * @returns {VodWatchPage | null}
 */
export function vodWatchPageFromUrl(raw) {
  return (
    parseTwitchVodFromUrl(raw) ||
    parseKickVodFromUrl(raw) ||
    parseTwitcastingMovieFromUrl(raw) ||
    parseAbemaEpisodeFromUrl(raw) ||
    parseTiktokVideoFromUrl(raw) ||
    parseShowroomPremiumLiveFromUrl(raw) ||
    parseMixchArchiveFromUrl(raw) ||
    parseWhowatchArchiveFromUrl(raw) ||
    parseInstagramPostFromUrl(raw)
  );
}

/** @param {unknown} raw @returns {boolean} */
export function isVodVideoWatchUrl(raw) {
  return vodWatchPageFromUrl(raw) != null;
}

/**
 * v0.1.2263(りんく 11-28「会場モードは全部のサービスで」): 録画・動画のページで会場を出すサービス。
 *   会場はページの中の会場(yt-venue-inline.js)で、鍵は録画・動画の鍵(pageKey・チャンネルの鍵ではない)。
 * v0.1.2322(りんく 12-01「ニコニコ動画だと会場モードがでてない」「すべてのぷらっとふぉーむぬけもれなく」):
 *   0.1.2319 までは Twitch・Kick・ツイキャス・TikTok の4つだけで、ニコ動・ABEMA の見逃し・SHOWROOM のプレミアム・
 *   ミクチャのアーカイブ・ふわっちの配信履歴は「🏟 会場モード」のボタンが出なかった(横の欄の会場は出る)。
 *   ★録画・動画のページとして読めるサービス(vodWatchPageFromUrl)は、全部ここに入る(VOD_WATCH_PLATFORMS と同じ並び)。
 *     サービスを足すときは vodWatchPageFromUrl に足すだけで、会場のボタンも自動で出る(足し忘れが起きない形)。
 *   ★ニコニコ動画(sm/so/nm)は録画ではないので vodWatchPageFromUrl には入れず、ここでだけ足す(鍵は横の欄と同じ sm9 など)。
 */
export const VOD_WATCH_PLATFORMS = Object.freeze(/** @type {const} */ (['twitch', 'kick', 'twitcasting', 'abema', 'tiktok', 'showroom', 'mixch', 'whowatch', 'instagram']));
export const VENUE_VIDEO_PLATFORMS = Object.freeze(/** @type {const} */ ([...VOD_WATCH_PLATFORMS, 'niconico']));

/**
 * @typedef {{ platform: 'niconico', videoId: string, pageKey: string, ownerId: string, href: string }} NicoVenueVideoPage
 */

/**
 * 会場を出す録画・動画のページならその情報(鍵は pageKey)。ほかは null。
 *   ニコニコ動画の通常動画は platform 'niconico'・鍵は動画 id(sm9 など・videoIdentityFromUrl と同じ)。
 * @param {unknown} raw
 * @returns {VodWatchPage | NicoVenueVideoPage | null}
 */
export function venueVideoPageFromUrl(raw) {
  const p = vodWatchPageFromUrl(raw);
  if (p) return /** @type {readonly string[]} */ (VENUE_VIDEO_PLATFORMS).includes(p.platform) ? p : null;
  const nico = nicoVideoIdFromUrl(String(raw || ''));
  return nico ? { platform: 'niconico', videoId: nico, pageKey: nico, ownerId: '', href: String(raw || '') } : null;
}

/** ミクチャの動画(/m/<番号>)か。配信アーカイブは含まない @param {unknown} key */
export const isMixchMoviePageKey = (key) => String(key || '').startsWith('mxmov:');

/**
 * 録画・動画の鍵(pageKey)から、サービスと動画 id。分からなければ null。
 * @param {unknown} key
 * @returns {{ platform: string, videoId: string, pageKey: string, ownerId: string } | null}
 */
export function vodIdentityFromPageKey(key) {
  const k = String(key || '').trim();
  let m = /^twvod:(\d{5,20})$/.exec(k);
  if (m) return { platform: 'twitch', videoId: m[1], pageKey: k, ownerId: '' };
  m = /^kkvod:([^/]+)\/([a-z0-9][a-z0-9-]{4,79})$/i.exec(k);
  if (m) return { platform: 'kick', videoId: m[2], pageKey: k, ownerId: m[1] };
  m = /^tcmov:([^/]+)\/(\d{1,20})$/.exec(k);
  if (m) return { platform: 'twitcasting', videoId: m[2], pageKey: k, ownerId: m[1] };
  m = /^abep:([a-z0-9][a-z0-9_-]{0,60})$/i.exec(k);
  if (m) return { platform: 'abema', videoId: m[1], pageKey: k, ownerId: '' };
  m = /^ttvid:([A-Za-z0-9_.]{2,24})\/(\d{5,30})$/.exec(k);
  if (m) return { platform: 'tiktok', videoId: m[2], pageKey: k, ownerId: m[1] };
  m = /^srpl:([^/]+)\/([A-Za-z0-9][A-Za-z0-9_-]{0,31})$/.exec(k);
  if (m && isSrRoomKey(m[1])) return { platform: 'showroom', videoId: m[2], pageKey: k, ownerId: m[1] };
  m = /^mxarc:(\d{1,15})\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(k);
  if (m) return { platform: 'mixch', videoId: m[2], pageKey: k, ownerId: m[1] };
  m = /^mxoff:([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(k);
  if (m && m[1].toLowerCase() !== 'series') return { platform: 'mixch', videoId: m[1], pageKey: k, ownerId: '' };
  m = /^mxmov:([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(k);
  if (m) return { platform: 'mixch', videoId: m[1], pageKey: k, ownerId: '' };
  m = /^wwarc:(\d{1,20})$/.exec(k);
  if (m && isWwLiveId(m[1])) return { platform: 'whowatch', videoId: m[1], pageKey: k, ownerId: '' };
  m = /^igpost:(.+)$/.exec(k);
  if (m && isIgShortcode(m[1])) return { platform: 'instagram', videoId: m[1], pageKey: k, ownerId: '' };
  return null;
}

/**
 * 会場の帯の材料。録画の鍵は、まとめもカードも無い冷開きでも動画として始める(ライブの鍵は null のまま)。
 * @param {string} vid
 * @param {Record<string, any> | null | undefined} all
 * @param {any} card
 */
export function venueVideoSummarySeed(vid, all, card) {
  const direct = all && typeof all === 'object' ? all[String(vid || '')] : null;
  if (direct) return direct;
  if (card?.card?.kind === 'video' || vodIdentityFromPageKey(vid)) return { contentKind: 'video', isLive: false };
  return null;
}

/**
 * 録画・動画の鍵(pageKey)から、その動画のページの URL。分からなければ ''。
 * @param {unknown} key
 * @returns {string}
 */
export function vodPageHrefFromPageKey(key) {
  const p = vodIdentityFromPageKey(key);
  if (!p) return '';
  if (p.platform === 'twitch') return `https://www.twitch.tv/videos/${p.videoId}`;
  if (p.platform === 'kick') return `https://kick.com/${p.ownerId}/videos/${p.videoId}`;
  if (p.platform === 'twitcasting') return `https://twitcasting.tv/${p.ownerId}/movie/${p.videoId}`;
  if (p.platform === 'abema') return `https://abema.tv/video/episode/${p.videoId}`;
  if (p.platform === 'tiktok') return `https://www.tiktok.com/@${p.ownerId}/video/${p.videoId}`;
  if (p.platform === 'showroom') return `https://www.showroom-live.com/premium_live/${p.ownerId}/${p.videoId}`;
  if (p.platform === 'mixch') {
    if (p.pageKey.startsWith('mxoff:')) return `https://mixch.tv/official/archive/${p.videoId}`;
    if (p.pageKey.startsWith('mxmov:')) return `https://mixch.tv/m/${p.videoId}`;
    return p.ownerId ? `https://mixch.tv/u/${p.ownerId}/live_archives/${p.videoId}` : '';
  }
  if (p.platform === 'whowatch') return `https://whowatch.tv/archives/${p.videoId}`;
  if (p.platform === 'instagram') return `https://www.instagram.com/p/${p.videoId}/`;
  return '';
}
