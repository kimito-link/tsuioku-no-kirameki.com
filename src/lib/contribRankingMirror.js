/**
 * ギフト貢献度とニコニ広告の保存を1か所で決める。
 * 項目が欠けた返事では同じ番組の人を消さない。番組IDが両方 lv… で違うときは、
 * 先週の人を今週に残さないし、届くのが遅れた先週の返事で今週を上書きしない。
 * 番組が書いていない古い保存は、照合だけでは消さない。ただしチャンネルのタブでは先週の人かもしれないので、
 * 成功した返事に誰もいなければ空にする(番組を書く前の版と同じ動き)。
 */

import { isBroadcastId } from './broadcastUrl.js';
import { toEpochMs } from './timeAuthority.js';

/**
 * @param {unknown} value
 * @returns {string} 小文字の lv…。番組IDでなければ空文字。
 */
export function normalizeProgramLv(value) {
  const s = String(value ?? '').trim().toLowerCase();
  return isBroadcastId(s) && !s.startsWith('ch') ? s : '';
}

/**
 * 両方とも番組ID(lv…)で、かつ違うときだけ true。どちらかが不明なら同じ扱い(消さない)。
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function programLvsAreDifferentBroadcasts(a, b) {
  const left = normalizeProgramLv(a);
  const right = normalizeProgramLv(b);
  return left !== '' && right !== '' && left !== right;
}

/**
 * @param {unknown} data
 * @returns {string}
 */
export function contribRankingMirrorProgramLv(data) {
  if (!data || typeof data !== 'object') return '';
  return normalizeProgramLv(/** @type {{ programLv?: unknown }} */ (data).programLv);
}

/**
 * @param {unknown} value
 * @returns {number|null}
 */
function finiteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {number|null}
 */
function statusOrNull(value) {
  const n = finiteNumber(value);
  return n != null && n !== 0 ? n : null;
}

/**
 * @param {unknown} prev いま保存されている鏡
 * @param {{
 *   liveId?: unknown,
 *   requestedProgramLv?: unknown,
 *   currentProgramLv?: unknown,
 *   rows?: unknown,
 *   lastOk?: unknown,
 *   lastStatus?: unknown,
 *   capturedAt?: unknown
 * }} incoming rows を自分で持っているときだけ「返事があった」とみなす。無いときは番組の照合だけ。
 * @returns {Record<string, unknown>|null}
 */
export function nextContribRankingMirror(prev, incoming) {
  const inc = incoming && typeof incoming === 'object' ? incoming : {};
  const tabId = String(inc.liveId ?? '').trim().toLowerCase();
  const requested = normalizeProgramLv(inc.requestedProgramLv);
  const current = normalizeProgramLv(inc.currentProgramLv);
  const responseIsStale = programLvsAreDifferentBroadcasts(requested, current);
  const informed = Object.prototype.hasOwnProperty.call(inc, 'rows');
  const prevObj = prev && typeof prev === 'object' && !Array.isArray(prev) ? /** @type {Record<string, unknown>} */ (prev) : null;
  const prevRows = Array.isArray(prevObj?.rows) ? prevObj.rows : [];
  const prevProgram = normalizeProgramLv(prevObj?.programLv);
  const active = current || requested;

  /** @returns {Record<string, unknown>} */
  const keepPrev = () => ({
    rows: prevRows,
    capturedAt: toEpochMs(prevObj?.capturedAt) || toEpochMs(inc.capturedAt) || Date.now(),
    liveId: tabId || String(prevObj?.liveId ?? '').trim().toLowerCase(),
    lastOk: prevObj?.lastOk === true,
    lastStatus: statusOrNull(prevObj?.lastStatus),
    ...(prevProgram ? { programLv: prevProgram } : {})
  });

  if (!informed || responseIsStale) {
    if (current && programLvsAreDifferentBroadcasts(prevProgram, current)) {
      return {
        rows: [],
        capturedAt: toEpochMs(inc.capturedAt) || Date.now(),
        liveId: tabId,
        lastOk: prevObj?.lastOk === true,
        lastStatus: statusOrNull(prevObj?.lastStatus),
        programLv: current
      };
    }
    if (!prevObj) return null;
    return keepPrev();
  }

  const incomingRows = Array.isArray(inc.rows) ? inc.rows : [];
  if (incomingRows.length > 0) {
    const programLv = active || prevProgram;
    return {
      rows: incomingRows,
      capturedAt: toEpochMs(inc.capturedAt) || Date.now(),
      liveId: tabId,
      lastOk: inc.lastOk === true,
      lastStatus: statusOrNull(inc.lastStatus),
      ...(programLv ? { programLv: programLv } : {})
    };
  }

  const unlabeledChannel = !prevProgram && tabId.startsWith('ch') && inc.lastOk === true;
  if (unlabeledChannel || programLvsAreDifferentBroadcasts(prevProgram, active)) {
    return {
      rows: [],
      capturedAt: toEpochMs(inc.capturedAt) || Date.now(),
      liveId: tabId,
      lastOk: inc.lastOk === true,
      lastStatus: statusOrNull(inc.lastStatus),
      ...(active ? { programLv: active } : {})
    };
  }

  return {
    rows: prevRows,
    // 前の人を残すときは、その人たちを取った時刻のまま(古い順位を「いま取れた」と見せない)。
    capturedAt: (prevRows.length > 0 && toEpochMs(prevObj?.capturedAt)) || toEpochMs(inc.capturedAt) || Date.now(),
    liveId: tabId,
    lastOk: inc.lastOk === true,
    lastStatus: statusOrNull(inc.lastStatus),
    ...(prevProgram ? { programLv: prevProgram } : {})
  };
}

/**
 * 人・番組・成否・取った時刻が同じなら保存を書き直さない。
 * @param {unknown} prev
 * @param {unknown} next
 * @returns {boolean}
 */
export function contribRankingMirrorChanged(prev, next) {
  if (next == null) return false;
  if (prev == null || typeof prev !== 'object') return true;
  /** @param {unknown} value */
  const pack = (value) => {
    const v = value && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {};
    return {
      rows: Array.isArray(v.rows) ? v.rows : [],
      capturedAt: toEpochMs(v.capturedAt),
      liveId: String(v.liveId ?? '').trim().toLowerCase(),
      programLv: normalizeProgramLv(v.programLv),
      lastOk: v.lastOk === true,
      lastStatus: statusOrNull(v.lastStatus)
    };
  };
  return JSON.stringify(pack(prev)) !== JSON.stringify(pack(next));
}
