// venuePagePlatform.js — 視聴ページの中の会場(yt-venue-inline.js)が、いまどのサービスのページで動いているか(純関数)
// @layer L0 — 純粋計算
//
// v0.1.2322(りんく 12-01「ニコニコ動画だと会場モードがでてない」「すべてのぷらっとふぉーむぬけもれなく」):
//   会場は YouTube・Twitch などに加えてニコニコ動画の通常動画のページにも載るようになった。
//   以前の会場は「表(streamPlatform.js)に無いホスト = YouTube」と決めていたので、ニコ動のページを YouTube と取り違え、
//   YouTube のコメントの読み込み・スーパーチャットのボタンを出してしまう。サービスの決め方をここ1つにする。

import { platformOfHostname, platformOfStreamKey } from './streamPlatform.js';

/**
 * @param {unknown} hostname
 * @returns {string} 'youtube' | 'niconico' | 表のサービスの id('twitch' など)
 */
export function venuePagePlatformId(hostname) {
  const p = platformOfHostname(hostname);
  if (p) return p.id;
  const h = String(hostname || '').toLowerCase();
  if (h === 'nicovideo.jp' || h.endsWith('.nicovideo.jp')) return 'niconico';
  return 'youtube';
}

/**
 * 2026-12-05 PC 実測(Twitch・Kick): 別窓の会場(yt-venue.html?lv=疑似lv)はサービスを知らず、数字の帯を最初ニコ生の形
 *   (推定同時接続・来場者数・広告pt…すべて「—」)で作り、写しが届いてから各サービスの帯へ組み替えていた。
 *   開くときに渡す ?pf=(サービスの id)か、重ねた会場の ?vid=(配信キー)から先に決める。分からなければ ''(今まで通り)。
 * @param {URLSearchParams} sp
 * @returns {string}
 */
export function venueStandalonePlatform(sp) {
  const pf = String(sp?.get?.('pf') || '').trim().toLowerCase();
  if (/^[a-z]{2,20}$/.test(pf)) return pf;
  const vid = String(sp?.get?.('vid') || '').trim();
  if (!vid) return '';
  const p = platformOfStreamKey(vid);
  return p ? p.id : 'youtube';
}

/**
 * 別タブの会場(yt-venue.html)で、配信の番号からサービスを引く(ytNicoShim の __nlPlatformOfLv・ニコ生版では無い=空)。
 *   終わった配信・前の番組では鏡が使えず、帯がニコ生の形に落ちていた(2026-12-05 PC 実配信)。
 * @param {string} liveId
 * @returns {string}
 */
export function venuePlatformOfLiveId(liveId) {
  try {
    const f = /** @type {any} */ (globalThis).__nlPlatformOfLv;
    return typeof f === 'function' ? String(f(liveId) || '') : '';
  } catch {
    return '';
  }
}
