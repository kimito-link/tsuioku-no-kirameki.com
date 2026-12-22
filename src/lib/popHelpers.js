/**
 * popHelpers.js — 横の欄(POP)の補助ボタン列の純関数。
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 大きさの段は会場と同じ(lib/venueScale.js の VENUE_SCALE_STEPS)を使う。
 */
import { VENUE_SCALE_STEPS, venueScaleIndex } from './venueScale.js';

// 画面の好みなので、ニコ生版と YouTube 版(ytm: の仕切り)で同じ素のキー1つにする(ytMergedIsolation の共有キー)。
export const KEY_POP_USER_SCALE = 'nls_pop_user_scale_v1';
/** 会場を出している間も、POP に同じもの(順位・席・発言欄)を出しておく。 */
export const KEY_POP_KEEP_ALL = 'nls_pop_keep_all_v1';
export const POP_VENUE_MESSAGE = 'NLS_POP_VENUE_TOGGLE';

// 横の欄の大きさは 小・普通・大 の3段(りんくさん指定 2026-12-17)。特大は使わない。
export const POP_SCALE_IDS = Object.freeze(['s', 'm', 'l']);

/** 大きさの段を1つ進める(大の次は小)。 @param {unknown} id */
export function nextPopScaleId(id) {
  const i = POP_SCALE_IDS.indexOf(String(id));
  return POP_SCALE_IDS[(i + 1) % POP_SCALE_IDS.length];
}

/** @param {unknown} id */
export function popScaleStep(id) {
  const s = String(id);
  // 昔の控えが「特大」なら「大」として読む。
  const want = s === 'xl' ? 'l' : s;
  const i = venueScaleIndex(want);
  const step = VENUE_SCALE_STEPS[i];
  return POP_SCALE_IDS.includes(step.id) ? step : VENUE_SCALE_STEPS[venueScaleIndex('m')];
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
