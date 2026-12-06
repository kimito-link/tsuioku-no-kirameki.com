/**
 * 直近ウィンドウ内のコメント件数と「件/分」換算（純関数）
 */

import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';

/**
 * @param {readonly { capturedAt?: number }[]} entries
 * @param {number} nowMs
 * @param {number} windowMs
 * @returns {number}
 */
export function countCommentsInWindowMs(entries, nowMs, windowMs) {
  if (!Array.isArray(entries) || windowMs <= 0) return 0;
  const now =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const cutoff = now - windowMs;
  // ★2026-12-06(遅い PC): 描き直しのたびに4万行を数えていた。時刻順に並んでいるか(うしろに足された行だけ確かめる)を覚えておき、
  //   並んでいれば窓の端を二分探索して引き算で数える。並んでいなければ今までどおり全部数える。答えは同じ。
  if (Number.isFinite(cutoff) && sortedFold.fold(entries).sorted) {
    return upperBound(entries, now) - lowerBound(entries, cutoff);
  }
  let n = 0;
  for (const e of entries) {
    const t = velocityRowAt(e);
    if (t >= cutoff && t <= now) n += 1;
  }
  return n;
}

/** @param {any} e */
function velocityRowAt(e) {
  return e && typeof e === 'object' && typeof e.capturedAt === 'number' ? e.capturedAt : 0;
}

const sortedFold = createAppendOnlyRowsFold({
  init: () => ({ sorted: true, prev: -Infinity }),
  step: (st, e) => {
    if (!st.sorted) return;
    const t = velocityRowAt(e);
    // NaN は並んでいない扱い(全部数える道へ)
    if (t >= st.prev) st.prev = t;
    else st.sorted = false;
  },
  sameRow: (a, b) => velocityRowAt(a) === velocityRowAt(b),
  minRows: 5000
});

/** 時刻 >= x の最初の位置(並んでいる前提) @param {readonly any[]} list @param {number} x */
function lowerBound(list, x) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (velocityRowAt(list[mid]) < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 時刻 > x の最初の位置(並んでいる前提) @param {readonly any[]} list @param {number} x */
function upperBound(list, x) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (velocityRowAt(list[mid]) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * @param {number} count
 * @param {number} windowMs
 * @returns {number}
 */
export function commentsPerMinuteFromWindow(count, windowMs) {
  if (windowMs <= 0) return 0;
  const c =
    typeof count === 'number' && Number.isFinite(count) && count >= 0
      ? count
      : 0;
  return (c * 60_000) / windowMs;
}
