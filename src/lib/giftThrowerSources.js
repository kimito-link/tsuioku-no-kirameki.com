/**
 * 「アイテムを投げた人」を数えるための3つの記録（送り主一覧・個別イベント・公式履歴）を
 *   chrome.storage から読む鍵と、読んだ袋からの取り出し（純関数）。
 *   ポップアップのギフト一覧・HTML レポート・マーケ分析が同じ材料で数えるための共通口。
 */
import { giftUsersStorageKey } from './storageKeys.js';
import { giftHistoryThrowsStorageKey } from './kokenGiftHistoryApi.js';
import { readFullStoredGiftEvents, giftEventsArchiveKey } from './giftEventsArchive.js';

// 合計・レポート・書き出しが個別ギフトを置き場(500 件からあふれた古い分)と合わせて読むための口。
export { giftEventsKeysWithArchive, readFullStoredGiftEventsFromBag } from './giftEventsArchive.js';

/**
 * @param {unknown} liveId
 * @returns {{ users: string, events: string, eventsArchive: string, history: string }}
 */
function giftThrowerKeys(liveId) {
  const id = String(liveId ?? '').trim().toLowerCase();
  return {
    users: giftUsersStorageKey(id),
    events: `nls_gift_events_${id}`,
    eventsArchive: giftEventsArchiveKey(id),
    history: giftHistoryThrowsStorageKey(id)
  };
}

/**
 * @param {unknown} liveId
 * @returns {string[]}
 */
export function giftThrowerStorageKeys(liveId) {
  const k = giftThrowerKeys(liveId);
  return [k.users, k.events, k.eventsArchive, k.history];
}

/**
 * @param {Record<string, unknown>|null|undefined} bag chrome.storage.local.get の結果
 * @param {unknown} liveId
 * @returns {{
 *   giftUsers: { userId?: unknown, [k: string]: any }[],
 *   giftEvents: ReturnType<typeof readFullStoredGiftEvents>,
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
    giftEvents: readFullStoredGiftEvents(b[k.events], b[k.eventsArchive]),
    giftHistoryThrows: Array.isArray(history) ? history : []
  };
}
