// ytVenueEventBoards.js — 会場の「イベント順位」(src/extension/venueEventBoard.js)へ渡す、ニコ生以外のサービスの材料。
//   視聴ページの中の会場(venue-inline-entry.js)と別ウィンドウの会場(ytVenueStandaloneSources.js)が同じものを渡す。
import { platformOfRecordKey } from '../../src/lib/platform/recordKeyPlatform.js';
import { eventBoardsFromStandings, VENUE_EVENT_BOARD_ROWS } from '../../src/lib/venueEventBoardView.js';
import { canReadStanding, readStandings } from './eventStandingReader.js';
import { videoIdForPseudoLv } from './ytNicoShim.js';

/** @type {{ key: string, ctx: any }} いまの配信の覚え(部屋の番号・部門) */
let current = { key: '', ctx: {} };

/**
 * @param {string} lv 会場の疑似 lv
 * @returns {Promise<import('../../src/lib/venueEventBoardView.js').VenueEventBoardData[] | null>}
 *   公式のイベント順位が配信ページに無いサービスは []。応答を読めなければ null(前の表示を残す)
 */
export async function readPlatformEventBoards(lv) {
  const key = String(videoIdForPseudoLv(lv) || '');
  const platform = platformOfRecordKey(key)?.id || '';
  if (!canReadStanding(platform, key)) return [];
  if (current.key !== key) current = { key, ctx: {} };
  const { ctx } = current;
  const cards = await readStandings(platform, key, ctx, { rows: VENUE_EVENT_BOARD_ROWS });
  return cards && eventBoardsFromStandings(cards, ctx.selfId);
}
