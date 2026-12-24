/**
 * ギフト／広告投げ主専用レーン用のエントリ一覧（りんく列とは別段）。
 */

import { isAnonymousStyleNicoUserId } from '../domain/user/identity.js';
import { pickBetterInterceptNickname } from './giftDisplayNickname.js';
import { isAvatarUrlForUserId } from '../shared/avatar/avatarUrlGuard.js';
import { copyPersonIdentityFields } from './influentialViewer.js';

/**
 * @typedef {{
 *   userId: string,
 *   nickname: string,
 *   capturedAt: number,
 *   avatarUrl: string,
 *   avatarObserved: boolean,
 *   liveId: string
 * }} GiftThrowerLaneEntry
 */

/**
 * @param {unknown} uid
 * @returns {boolean}
 */
function isNumericGiftThrowerUserId(uid) {
  return /^\d{5,14}$/.test(String(uid || '').trim());
}

/**
 * @param {readonly { userId?: unknown, nickname?: unknown, capturedAt?: unknown, avatarUrl?: unknown }[]|null|undefined} giftUsers
 * @param {{ liveId?: string }} [opts]
 * @returns {readonly Readonly<GiftThrowerLaneEntry>[]}
 */
export function buildGiftThrowerLaneEntries(giftUsers, opts = {}) {
  const outLiveId = String(opts.liveId || '').trim();
  /** @type {Map<string, GiftThrowerLaneEntry>} */
  const byUid = new Map();

  for (const g of Array.isArray(giftUsers) ? giftUsers : []) {
    const uid = String(g?.userId || '').trim();
    if (!uid || uid.startsWith('__anon_')) continue;
    if (isAnonymousStyleNicoUserId(uid)) continue;
    if (!isNumericGiftThrowerUserId(uid)) continue;

    const capturedAt = Number(g?.capturedAt);
    const sortAt = Number.isFinite(capturedAt) && capturedAt > 0 ? capturedAt : 0;
    const nick = String(g?.nickname || '').trim();
    const rawIcon = String(g?.avatarUrl || '').trim();
    const icon = isAvatarUrlForUserId(rawIcon, uid) ? rawIcon : '';
    const ex = byUid.get(uid);
    if (ex) {
      if (icon && (!ex.avatarUrl || sortAt >= ex.capturedAt)) ex.avatarUrl = icon;
      if (sortAt > ex.capturedAt) ex.capturedAt = sortAt;
      if (nick) ex.nickname = pickBetterInterceptNickname(uid, ex.nickname, nick);
      continue;
    }
    byUid.set(uid, copyPersonIdentityFields({
      userId: uid,
      nickname: nick,
      capturedAt: sortAt,
      avatarUrl: icon,
      avatarObserved: false,
      liveId: outLiveId
    }, g));
  }

  const built = [...byUid.values()].sort((a, b) => b.capturedAt - a.capturedAt);
  return Object.freeze(
    built.map((row) =>
      // 他サービスの人は userId が仮の数字。人数の控えを引くサービスの ID(ytChannelId など)も残す(2026-12-24 計器で見つかった)
      Object.freeze(copyPersonIdentityFields({
        userId: row.userId,
        nickname: row.nickname,
        capturedAt: row.capturedAt,
        avatarUrl: row.avatarUrl,
        avatarObserved: row.avatarObserved,
        liveId: row.liveId
      }, row))
    )
  );
}
