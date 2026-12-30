/**
 * サーバーの「きょうの分は終わり」を受けたら、その日のうちは送らないための覚え。
 *   サーバーの上限は UTC の日付で数え直すので(deviceAuth.js の utcDay)、同じ関数で日付を見る。
 *   枠(publishQuotaId)ごとの上限なので、枠が変わったら止めない。
 *   PC の時計がサーバーより進んでいると、日付が変わった直後の断りを新しい日の分と取り違えるので、間をあけて1件だけ試す。
 */
import { utcDay } from './deviceAuth.js';

/** 断られてから、次に試すまで */
const RETRY_MS = 30 * 60_000;

export function createDailyStop() {
  let stopped = '';
  let stoppedAt = 0;
  /** @param {number} nowMs @param {string} target */
  const mark = (nowMs, target) => `${utcDay(nowMs)} ${target}`;
  return {
    /** @param {number} nowMs @param {string} [target] */
    stop(nowMs, target = '') { stopped = mark(nowMs, target); stoppedAt = nowMs; },
    /** @param {number} nowMs @param {string} [target] */
    isStopped: (nowMs, target = '') => stopped === mark(nowMs, target) && nowMs - stoppedAt < RETRY_MS,
    clear() { stopped = ''; }
  };
}
