/**
 * 「アイテムを投げた人」を数えるための3つの記録（送り主一覧・個別イベント・公式履歴）を
 *   chrome.storage から読む鍵と、読んだ袋からの取り出し（純関数）。
 *   ポップアップのギフト一覧・HTML レポート・マーケ分析が同じ材料で数えるための共通口。
 */
import { giftUsersStorageKey } from './storageKeys.js';
import { giftHistoryThrowsStorageKey } from './kokenGiftHistoryApi.js';
import { readStoredGiftEvents } from './giftItemlessCollapse.js';

/**
 * @param {unknown} liveId
 * @returns {{ users: string, events: string, history: string }}
 */
function giftThrowerKeys(liveId) {
  const id = String(liveId ?? '').trim().toLowerCase();
  return {
    users: giftUsersStorageKey(id),
    events: `nls_gift_events_${id}`,
    history: giftHistoryThrowsStorageKey(id)
  };
}

/**
 * @param {unknown} liveId
 * @returns {string[]}
 */
export function giftThrowerStorageKeys(liveId) {
  const k = giftThrowerKeys(liveId);
  return [k.users, k.events, k.history];
}

/**
 * @param {Record<string, unknown>|null|undefined} bag chrome.storage.local.get の結果
 * @param {unknown} liveId
 * @returns {{
 *   giftUsers: { userId?: unknown, [k: string]: any }[],
 *   giftEvents: ReturnType<typeof readStoredGiftEvents>,
 *   giftHistoryThrows: { userId?: unknown }[]
 * }}
 */
export function giftThrowerSourcesFromBag(bag, liveId) {
  const k = giftThrowerKeys(liveId);
  const b = bag && typeof bag === 'object' ? bag : {};
  const users = b[k.users];
  const history = b[k.history];
  return {
    giftUsers: Array.isArray(users) ? users : [],
    giftEvents: readStoredGiftEvents(b[k.events]),
    giftHistoryThrows: Array.isArray(history) ? history : []
  };
}
