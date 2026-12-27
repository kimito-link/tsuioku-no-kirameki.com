/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画の顔・記録件数・会場の人数を、同じ名簿から数える
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM 走査 / 新しい Observer
 * 【書けるstorageキー】なし
 * 【正本宣言】顔が1人でもいる動画で、記録と会場を 0 のままにしない数え方はここだけ
 *
 * 本文が読めていれば記録はその件数。本文がまだ無くても、コメントした人と分かっている人
 * (commentCount > 0・名前か顔がある)は顔・記録・会場の同じ名簿に入れる。
 */

import { isVideoSeatEligibleAuthor, videoSeatEligibleAuthorCount } from '../videoVenueGrid.js';

export const VIDEO_SURFACE_PLATFORMS = Object.freeze([
  'youtube',
  'niconico',
  'twitch',
  'kick',
  'twitcasting',
  'abema',
  'tiktok',
  'showroom',
  'mixch',
  'whowatch',
  'instagram',
]);

/**
 * 顔の列に出す人。会場の席と同じ条件(isVideoSeatEligibleAuthor)。
 * @param {unknown} rows
 * @returns {any[]}
 */
export function videoSurfacePeople(rows) {
  return (Array.isArray(rows) ? rows : []).filter(isVideoSeatEligibleAuthor);
}

/**
 * 記録件数。本文の行が1件でもあればその数。無ければ名簿の人が書いた件数の合計(顔が出ているのに 0件 と言わない)。
 * @param {unknown} rows
 * @param {unknown} bodyCount
 * @returns {number}
 */
export function videoSurfaceRecordedCount(rows, bodyCount) {
  const bodies = Math.max(0, Math.floor(Number(bodyCount) || 0));
  if (bodies > 0) return bodies;
  return videoSurfacePeople(rows).reduce((sum, p) => sum + Math.max(1, Math.floor(Number(p.commentCount) || 0)), 0);
}

/**
 * @param {any} card
 * @returns {{ faces: number, recorded: number, venuePeople: number, venueItems: number }}
 */
export function videoSurfaceSnapshot(card) {
  const rows = card?.behavior?.rows;
  const faces = videoSurfacePeople(rows).length;
  const recorded = videoSurfaceRecordedCount(rows, card?.readComments);
  const venueFromCard = Number(card?.venue?.seatCount);
  const venuePeople = Number.isFinite(venueFromCard) && venueFromCard > 0
    ? Math.floor(venueFromCard)
    : videoSeatEligibleAuthorCount(rows);
  const loaded = Math.max(0, Math.floor(Number(card?.commentFeed?.loaded) || 0));
  return { faces, recorded, venuePeople, venueItems: Math.max(recorded, loaded, venuePeople) };
}

/**
 * 顔が1人でもいるのに記録か会場が 0 なら false。顔が無ければ(まだ読んでいない) true。
 * @param {any} card
 * @returns {boolean}
 */
export function videoSurfaceCountsAgree(card) {
  const s = videoSurfaceSnapshot(card);
  if (s.faces <= 0) return true;
  return s.recorded > 0 && s.venuePeople > 0 && s.venueItems > 0;
}

/**
 * コメントの続きの状態。画面の本文が1件でもあるのに「0件・続きはもうありません」にしない。
 * 本文もフィードも 0 で、読み込み中でも失敗でもないときは null(0件完了と書かない)。
 * @param {any} feed
 * @param {unknown} domBodyCount
 * @returns {any | null}
 */
export function commentFeedSurfaceState(feed, domBodyCount) {
  const fromDom = Math.max(0, Math.floor(Number(domBodyCount) || 0));
  const fromFeed = Math.max(0, Math.floor(Number(feed?.loaded) || 0));
  const loaded = Math.max(fromFeed, fromDom);
  if (loaded <= 0) {
    if (feed && (feed.loading || feed.error)) return { ...feed, loaded: 0, done: false };
    return null;
  }
  const done = fromFeed > 0 && feed?.done === true && fromFeed >= fromDom;
  return { ...(feed && typeof feed === 'object' ? feed : {}), loaded, done };
}

/**
 * 横の欄を動画の形にするか。動画カードの HTML が塗れていれば、タブの鍵がまだ無くても動画の形にする。
 * ライブのカード(HTML が空)では付けない。
 * @param {{ html?: unknown, urlIsVideoOnly?: unknown, ytKindVideo?: unknown, ytHold?: unknown }} [input]
 * @returns {boolean}
 */
export function shouldMarkVideoWatch(input) {
  if (!input || typeof input !== 'object') return false;
  if (input.ytHold) return true;
  if (input.ytKindVideo) return true;
  if (input.urlIsVideoOnly) return true;
  return !!input.html;
}

/**
 * マーケのボタンが、横の欄の動画カードと同じ人数を見る。
 * pageIdentity.card は保存の包み({ card })のこともある。
 * @param {any} identity
 * @returns {number}
 */
export function identitySurfaceCount(identity) {
  const wrap = identity && identity.card;
  const card = wrap && wrap.card && typeof wrap.card === 'object' ? wrap.card : wrap;
  if (!card || typeof card !== 'object') return 0;
  const snap = videoSurfaceSnapshot(card);
  return Math.max(snap.faces, snap.recorded, snap.venuePeople);
}
