/**
 * サーバーの「きょうの分は終わり」を受けたら、その日のうちは送らないための覚え。
 *   サーバーの上限は UTC の日付で数え直すので(deviceAuth.js の utcDay)、同じ関数で日付を見る。
 *   枠(publishQuotaId)ごとの上限なので、枠が変わったら止めない。
 */
import { utcDay } from './deviceAuth.js';

export function createDailyStop() {
  let stopped = '';
  /** @param {number} nowMs @param {string} target */
  const mark = (nowMs, target) => `${utcDay(nowMs)} ${target}`;
  return {
    /** @param {number} nowMs @param {string} [target] */
    stop(nowMs, target = '') { stopped = mark(nowMs, target); },
    /** @param {number} nowMs @param {string} [target] */
    isStopped: (nowMs, target = '') => stopped === mark(nowMs, target),
    clear() { stopped = ''; }
  };
}
