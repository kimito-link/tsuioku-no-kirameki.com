import { giftUnitForLane } from '../youtube/ytWording.js';
import { STREAM_PLATFORMS } from './streamPlatform.js';

/**
 * 会場の人の詳細に出すギフトの額の単位。横の欄の投げ一覧と同じ。
 * @param {string} platformId venuePlatformOfLiveId の答え('' はニコ生)
 */
export function venueGiftUnitOf(platformId) {
  return platformId ? giftUnitForLane('giftHistory', /** @type {Record<string, any>} */ (STREAM_PLATFORMS)[platformId]) : 'pt';
}
