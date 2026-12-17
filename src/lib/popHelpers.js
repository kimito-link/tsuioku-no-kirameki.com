/**
 * popHelpers.js — 横の欄(POP)の補助ボタン列の純関数。
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 大きさの段は会場と同じ(lib/venueScale.js の VENUE_SCALE_STEPS)を使う。
 */
import { VENUE_SCALE_STEPS, venueScaleIndex } from './venueScale.js';

// 画面の好みなので、ニコ生版と YouTube 版(ytm: の仕切り)で同じ素のキー1つにする(ytMergedIsolation の共有キー)。
export const KEY_POP_USER_SCALE = 'nls_pop_user_scale_v1';
export const POP_VENUE_MESSAGE = 'NLS_POP_VENUE_TOGGLE';

/** 大きさの段を1つ進める(特大の次は小)。 @param {unknown} id */
export function nextPopScaleId(id) {
  const i = venueScaleIndex(id);
  return VENUE_SCALE_STEPS[(i + 1) % VENUE_SCALE_STEPS.length].id;
}

/** @param {unknown} id */
export function popScaleStep(id) {
  return VENUE_SCALE_STEPS[venueScaleIndex(id)];
}

/**
 * タブ一覧から、会場を開け閉めする相手のタブを選ぶ。
 * 拡張の画面(chrome-extension://)は外し、いま見ているページ(active)を先に、次に最後に見たタブ。
 * @param {Array<{ id?: number, url?: string, active?: boolean, lastAccessed?: number }>} tabs
 * @returns {number[]}
 */
export function pickVenueTargetTabIds(tabs) {
  const list = (Array.isArray(tabs) ? tabs : []).filter((t) => t && Number.isFinite(t.id) && /^https?:/.test(String(t.url || '')));
  list.sort((a, b) => (Number(Boolean(b.active)) - Number(Boolean(a.active))) || ((Number(b.lastAccessed) || 0) - (Number(a.lastAccessed) || 0)));
  return list.map((t) => /** @type {number} */ (t.id));
}
