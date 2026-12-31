// 人の名前が入るギフト履歴・貢献順位・広告順位を、同意待ちの間は chrome.storage.local に書かない。
import { isRecordingConsentPending, onRecordingConsentSettled } from './recordingConsentGate.js';
import { GIFT_HISTORY_THROWS_STORAGE_PREFIX } from '../lib/kokenGiftHistoryApi.js';
import { KOKEN_CONTRIB_STORAGE_PREFIX } from '../lib/kokenContributionRankingApi.js';
import { NICOAD_CONTRIB_STORAGE_PREFIX } from '../lib/nicoadContributionRankingApi.js';

/** 人の名前が入りうる控えの接頭辞。 */
export const GIFT_RANKING_NAME_KEY_PREFIXES = Object.freeze([
  GIFT_HISTORY_THROWS_STORAGE_PREFIX,
  'nls_gift_subapp_history_',
  KOKEN_CONTRIB_STORAGE_PREFIX,
  NICOAD_CONTRIB_STORAGE_PREFIX
]);

/**
 * 同意待ちなら書かない。判定は isRecordingConsentPending だけ(記録のスイッチは見ない)。
 * @param {Record<string, unknown>} items
 * @returns {Promise<boolean>} 書いたとき true
 */
export async function setGiftRankingStorageIfConsented(items) {
  if (await isRecordingConsentPending()) return false;
  await chrome.storage.local.set(items);
  return true;
}

/**
 * 同意が済んだら、最後の取得時刻の控えを戻してすぐ取り直す。
 * @param {{ reset: () => void, refetch: () => void }} hooks
 */
export function refetchGiftRankingWhenConsentSettled(hooks) {
  onRecordingConsentSettled(() => {
    hooks.reset();
    hooks.refetch();
  });
}
