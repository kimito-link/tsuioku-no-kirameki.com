import { isBroadcastScopedPersonRow } from './commenterHistoricalAnalytics.js';
import { UNKNOWN_USER_KEY } from './userRooms.js';

/**
 * 過去の配信のコメントから、配信をまたいで照らせる userId を集める。
 * 184・ツイキャス匿名の仮 ID は番組ごとに変わるので入れない(isBroadcastScopedPersonRow)。
 * @param {Array<{ comments?: unknown }>} pastPrograms
 * @returns {Set<string>}
 */
export function collectKiramekiPastUserIds(pastPrograms) {
  /** @type {Set<string>} */
  const ids = new Set();
  for (const { comments } of Array.isArray(pastPrograms) ? pastPrograms : []) {
    for (const c of Array.isArray(comments) ? comments : []) {
      const uid = String(/** @type {any} */ (c)?.userId || '').trim();
      if (uid && !isBroadcastScopedPersonRow(c)) ids.add(uid);
    }
  }
  return ids;
}

/**
 * 今の配信の人のうち、過去と照らせる人の userKey。ID 未取得と、184・ツイキャス匿名の仮 ID の人は外す
 * (かよいにもはじまりにも入れない。配信の中で ID ごとに1人なのは集計側のまま)。
 * @param {Array<{ userKey?: unknown, nickname?: unknown }>} rooms
 * @returns {string[]}
 */
export function kiramekiComparableUserKeys(rooms) {
  return (Array.isArray(rooms) ? rooms : [])
    .filter((r) => {
      const k = String(r?.userKey || '').trim();
      return k && k !== UNKNOWN_USER_KEY && !isBroadcastScopedPersonRow({ userId: k, nickname: r?.nickname });
    })
    .map((r) => String(r.userKey).trim());
}

/**
 * 「きらめきの賞」のかよい / はじまり判定用 userKey 分類（純関数）。
 *
 * @param {{
 *   currentUserKeys?: string[],
 *   pastUserIds?: Iterable<string>
 * }} input
 * @returns {{ returningUserKeys: string[], firstTimeUserKeys: string[] }}
 */
export function resolveKiramekiReturningAndFirstTimeUserKeys(input) {
  const currentUserKeys = Array.isArray(input?.currentUserKeys)
    ? input.currentUserKeys
    : [];
  const pastUserIds = input?.pastUserIds;
  const pastSet =
    pastUserIds instanceof Set
      ? pastUserIds
      : new Set(Array.isArray(pastUserIds) ? pastUserIds : []);

  /** @type {string[]} */
  const returningUserKeys = [];
  /** @type {string[]} */
  const firstTimeUserKeys = [];

  for (const key of currentUserKeys) {
    const k = String(key || '').trim();
    if (!k) continue;
    if (pastSet.has(k)) {
      returningUserKeys.push(k);
    } else {
      firstTimeUserKeys.push(k);
    }
  }

  return { returningUserKeys, firstTimeUserKeys };
}
