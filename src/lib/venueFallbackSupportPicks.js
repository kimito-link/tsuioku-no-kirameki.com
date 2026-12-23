/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場フォールバック用のギフト・広告ソース変換
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】会場フォールバックで公式・記録済み応援者をタイル化する規則はこのファイルのみ
 *
 * venueFallbackSupportPicks.js — パネル鏡が無い会場でも、保存済み応援者を段にする。
 */

import { adLanePicksFromRooms } from './adLanePicksFromRooms.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { officialDomRankingRowsToStripRooms } from './officialDomRankingRowsToStripRooms.js';
import { officialGiftPicksFromRows, mergeGiftPicksWithOfficial } from './giftLaneOfficialFill.js';
import { buildGiftThrowerLaneEntries } from './userLaneMergeGiftThrowers.js';
import { venueSeatEntryToLaneItem } from './venueLaneBuckets.js';

/**
 * @param {{
 *   liveId?: unknown,
 *   giftUsers?: unknown,
 *   giftRankingRows?: unknown,
 *   adRankingRows?: unknown,
 *   profileAvatarMap?: Record<string, { avatarUrl?: unknown }>|null,
 *   giftLimit?: number,
 *   adLimit?: number
 * }} input
 * @returns {{ gift: any[], ad: any[] }}
 */
export function buildVenueFallbackSupportPicks(input) {
  const liveId = String(input?.liveId || '').trim().toLowerCase();
  if (!liveId) return { gift: [], ad: [] };
  const profileAvatarMap =
    input?.profileAvatarMap && typeof input.profileAvatarMap === 'object'
      ? input.profileAvatarMap
      : {};
  const giftLimit = Number.isFinite(Number(input?.giftLimit)) && Number(input.giftLimit) > 0
    ? Math.floor(Number(input.giftLimit))
    : 16;
  const adLimit = Number.isFinite(Number(input?.adLimit)) && Number(input.adLimit) > 0
    ? Math.floor(Number(input.adLimit))
    : 100;
  const faceFor = (/** @type {unknown} */ key) =>
    anonymousIdenticonDataUrl(String(key || ''), 64);

  const recordedGiftPicks = buildGiftThrowerLaneEntries(
    Array.isArray(input?.giftUsers) ? input.giftUsers : [],
    { liveId }
  )
    .map((gift, index) => {
      // 人の控え(profileAvatarMap)はニコ生の人だけ。ほかのサービスは、ギフトの記録についてきた顔を使う
      const avatar = String(profileAvatarMap[gift.userId]?.avatarUrl || gift.avatarUrl || '').trim();
      const item = venueSeatEntryToLaneItem({
        seatIndex: index,
        participant: {
          userId: gift.userId,
          name: gift.nickname,
          avatar
        }
      });
      if (!item) return null;
      return {
        displaySrc: item.displaySrc,
        title: item.title,
        meta: item.meta,
        entry: item.entry
      };
    })
    .filter(Boolean);

  const officialGiftPicks = officialGiftPicksFromRows(input?.giftRankingRows, {
    yukkuriFaceFor: faceFor,
    resolveAvatarForUid: (uid) =>
      String(profileAvatarMap[uid]?.avatarUrl || '').trim(),
    limit: giftLimit
  });
  const gift = mergeGiftPicksWithOfficial(
    recordedGiftPicks,
    officialGiftPicks,
    giftLimit
  );
  const adRankingRows = Array.isArray(input?.adRankingRows) ? input.adRankingRows : [];
  const adRooms = officialDomRankingRowsToStripRooms(adRankingRows, {
    userKeyKind: 'ad'
  });
  const ad = adLanePicksFromRooms(adRooms, {
    yukkuriFaceFor: faceFor,
    resolveAvatarForUid: (uid) =>
      String(profileAvatarMap[uid]?.avatarUrl || '').trim(),
    limit: adLimit
  });
  return { gift, ad };
}

/**
 * @param {{ link?: any[], konta?: any[], tanu?: any[] }|null|undefined} seatBuckets
 * @param {{ gift?: any[], ad?: any[] }|null|undefined} supportPicks
 * @returns {{ link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] }}
 */
export function composeVenueFallbackLaneBuckets(seatBuckets, supportPicks) {
  const seats = seatBuckets && typeof seatBuckets === 'object' ? seatBuckets : {};
  const support = supportPicks && typeof supportPicks === 'object' ? supportPicks : {};
  return {
    link: Array.isArray(seats.link) ? seats.link : [],
    gift: Array.isArray(support.gift) ? support.gift : [],
    ad: Array.isArray(support.ad) ? support.ad : [],
    konta: Array.isArray(seats.konta) ? seats.konta : [],
    tanu: Array.isArray(seats.tanu) ? seats.tanu : []
  };
}
