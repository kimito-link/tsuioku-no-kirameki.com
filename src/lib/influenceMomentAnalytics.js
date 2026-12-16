/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力のある人がコメントした前後の、記録済みの数
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / コメント本文の出力
 * 【書けるstorageキー】なし
 * 【正本宣言】前後の窓の長さはこのファイルの INFLUENCE_MOMENT_WINDOW_MS だけ
 *
 * influenceMomentAnalytics.js — マーケレポートの「影響力のある人のコメント」。
 * 数は渡された記録だけ。前後の変化は同じ時間に記録された数で、原因にはしない。
 * コメント本文は読んでも結果に入れない。
 */

import { influenceKeysForPerson, isInfluentialViewer, readInfluenceCount } from './influentialViewer.js';
import { FOLLOWER_NOUN, followerSamplesWithinBroadcast, usableFollowerSamples } from './platform/followerCountSample.js';
import { toEpochMs } from './timeAuthority.js';
import { isViewerCommentRow } from './viewerCommentPace.js';

/** 前と後のそれぞれ。配信がこれより短いときは前後の変化を出さない。 */
export const INFLUENCE_MOMENT_WINDOW_MS = 5 * 60 * 1000;

/** カードに載せる件数。人数の多い人を優先し、画面では時刻順。 */
export const INFLUENCE_MOMENT_SHOW = 12;

/** 印があるサービス。キーの接頭辞は influentialViewer.js と同じ。 */
export const INFLUENCE_MOMENT_PLATFORM = Object.freeze({
  niconico: 'nico',
  youtube: 'yt',
  twitch: 'tw',
  whowatch: 'ww',
  showroom: 'sr',
  mixch: 'mx',
});

/**
 * @typedef {{ at: number, count: number }} ExactSample
 * @typedef {{
 *   at: number,
 *   userId: string,
 *   nickname: string,
 *   login: string,
 *   avatarUrl: string,
 *   followerCount: number,
 *   change: null | {
 *     commentsBefore: number,
 *     commentsAfter: number,
 *     peopleBefore: number | null,
 *     peopleAfter: number | null,
 *     streamerBefore: number | null,
 *     streamerAfter: number | null,
 *   },
 * }} InfluenceMoment
 * @typedef {{ platformId: string, noun: string, moments: InfluenceMoment[], omitted: number }} InfluenceMomentAnalysis
 */

/**
 * 窓の中の件数を、1分あたりの件数にする。窓の長さは INFLUENCE_MOMENT_WINDOW_MS。
 * 整数の件数以外は空。小数は第1位まで。
 * @param {unknown} count
 * @returns {string}
 */
export function formatInfluencePace(count) {
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return '';
  const minutes = INFLUENCE_MOMENT_WINDOW_MS / 60_000;
  if (!(minutes > 0)) return '';
  const pace = Math.round((count / minutes) * 10) / 10;
  return Number.isInteger(pace) ? String(pace) : pace.toFixed(1);
}

/**
 * @param {unknown} platformId
 * @returns {string}
 */
function nounFor(platformId) {
  const table = /** @type {Record<string, string>} */ (FOLLOWER_NOUN);
  const noun = table[String(platformId || '')];
  return noun || 'フォロワー';
}

/**
 * @param {unknown} samples
 * @param {unknown} endedAtMs
 * @returns {ExactSample[]}
 */
function exactSamples(samples, endedAtMs) {
  const scoped = followerSamplesWithinBroadcast(samples, endedAtMs);
  return usableFollowerSamples(scoped)
    .filter((s) => s.rounded !== true)
    .map((s) => ({ at: s.at, count: s.count }));
}

/**
 * @param {ExactSample[]} samples 時刻順
 * @param {number} at
 * @returns {ExactSample | null}
 */
function latestAtMost(samples, at) {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (samples[m].at <= at) lo = m + 1;
    else hi = m;
  }
  return lo === 0 ? null : samples[lo - 1];
}

/**
 * [start, end) で最後の標本。
 * @param {ExactSample[]} samples
 * @param {number} start
 * @param {number} end
 */
function latestIn(samples, start, end) {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (samples[m].at < end) lo = m + 1;
    else hi = m;
  }
  const row = lo === 0 ? null : samples[lo - 1];
  if (!row || row.at < start) return null;
  return row;
}

/**
 * [start, end) で最初の標本。
 * @param {ExactSample[]} samples
 * @param {number} start
 * @param {number} end
 */
function earliestIn(samples, start, end) {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (samples[m].at < start) lo = m + 1;
    else hi = m;
  }
  const row = samples[lo];
  if (!row || row.at >= end) return null;
  return row;
}

/**
 * @param {{ at: number }[]} rows 時刻順
 * @param {number} x
 */
function lowerBound(rows, x) {
  let a = 0;
  let b = rows.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (rows[m].at < x) a = m + 1;
    else b = m;
  }
  return a;
}

/**
 * @param {unknown} row
 * @param {string} broadcaster
 */
function sameBroadcaster(row, broadcaster) {
  if (!broadcaster || !row || typeof row !== 'object') return false;
  const rec = /** @type {Record<string, unknown>} */ (row);
  const values = [rec.userId, rec.channelId, rec.ytChannelId];
  for (const value of values) {
    const s = String(value ?? '').trim();
    if (!s) continue;
    if (s === broadcaster) return true;
    const cut = s.indexOf(':');
    if (cut > 0 && s.slice(cut + 1) === broadcaster) return true;
    const cutB = broadcaster.indexOf(':');
    if (cutB > 0 && broadcaster.slice(cutB + 1) === s) return true;
  }
  return false;
}

/**
 * @param {unknown} row
 * @param {string} prefix
 */
function personKey(row, prefix) {
  const keys = influenceKeysForPerson(row);
  for (const key of keys) {
    if (key.startsWith(prefix)) return key;
  }
  const rec = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
  const uid = String(rec.userId ?? '').trim();
  if (uid) return `id:${uid}`;
  const ch = String(rec.channelId || rec.ytChannelId || '').trim();
  if (ch) return `ch:${ch}`;
  return '';
}

/**
 * @param {unknown} row
 * @param {unknown} cache
 * @param {number} now
 * @param {string} prefix
 * @returns {number | null}
 */
function viewerCount(row, cache, now, prefix) {
  const keys = influenceKeysForPerson(row);
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const n = readInfluenceCount(cache, key, now);
    if (typeof n === 'number') return n;
  }
  return null;
}

/**
 * @param {unknown} url
 */
function httpAvatar(url) {
  const s = String(url ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/**
 * @param {{
 *   platformId?: unknown,
 *   comments?: readonly unknown[] | null,
 *   influenceCache?: unknown,
 *   followerSamples?: unknown,
 *   programStartAtMs?: unknown,
 *   endedAtMs?: unknown,
 *   broadcasterUserId?: unknown,
 *   now?: unknown,
 * }} [input]
 * @returns {InfluenceMomentAnalysis}
 */
export function analyzeInfluenceMoments(input) {
  const platformId = String(input?.platformId || '').trim() || 'niconico';
  const code = /** @type {Record<string, string>} */ (INFLUENCE_MOMENT_PLATFORM)[platformId];
  /** @type {InfluenceMomentAnalysis} */
  const empty = { platformId, noun: nounFor(platformId), moments: [], omitted: 0 };
  if (!code) return empty;
  const prefix = `${code}:`;
  const comments = Array.isArray(input?.comments) ? input.comments : [];
  const now = typeof input?.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
  const exact = exactSamples(input?.followerSamples, input?.endedAtMs);
  const broadcaster = String(input?.broadcasterUserId || '').trim();

  /** @type {{ at: number, key: string }[]} */
  const indexed = [];
  /** @type {{ at: number, key: string, count: number, row: Record<string, unknown> }[]} */
  const hits = [];
  for (const row of comments) {
    if (!isViewerCommentRow(row)) continue;
    if (sameBroadcaster(row, broadcaster)) continue;
    const at = toEpochMs(/** @type {{ capturedAt?: unknown }} */ (row).capturedAt);
    if (!(at > 0)) continue;
    const key = personKey(row, prefix);
    indexed.push({ at, key });
    const count = viewerCount(row, input?.influenceCache, now, prefix);
    if (count == null || !key) continue;
    const streamer = latestAtMost(exact, at);
    if (!streamer || !isInfluentialViewer(count, streamer.count)) continue;
    hits.push({ at, key, count, row: /** @type {Record<string, unknown>} */ (row) });
  }
  indexed.sort((a, b) => a.at - b.at);
  hits.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  let spanStart = Infinity;
  let spanEnd = -Infinity;
  const take = (/** @type {unknown} */ t) => {
    if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0) return;
    if (t < spanStart) spanStart = t;
    if (t > spanEnd) spanEnd = t;
  };
  take(input?.programStartAtMs);
  take(input?.endedAtMs);
  for (const row of indexed) take(row.at);
  for (const sample of exact) take(sample.at);
  const spanOk = spanStart !== Infinity && spanEnd - spanStart >= INFLUENCE_MOMENT_WINDOW_MS;

  /** @type {Map<string, number>} */
  const lastAt = new Map();
  /** @type {typeof hits} */
  const clustered = [];
  for (const hit of hits) {
    const prev = lastAt.get(hit.key);
    if (prev != null && hit.at - prev < INFLUENCE_MOMENT_WINDOW_MS) continue;
    lastAt.set(hit.key, hit.at);
    clustered.push(hit);
  }
  clustered.sort((a, b) => b.count - a.count || a.at - b.at);
  const omitted = Math.max(0, clustered.length - INFLUENCE_MOMENT_SHOW);
  const picked = clustered.slice(0, INFLUENCE_MOMENT_SHOW).sort((a, b) => a.at - b.at);

  /** @type {InfluenceMoment[]} */
  const moments = picked.map((hit) => {
    const beforeLo = hit.at - INFLUENCE_MOMENT_WINDOW_MS;
    const afterHi = hit.at + INFLUENCE_MOMENT_WINDOW_MS;
    const fits = spanOk && beforeLo >= spanStart && afterHi <= spanEnd;
    return {
      at: hit.at,
      userId: String(hit.row.userId || hit.row.channelId || hit.row.ytChannelId || '').trim(),
      nickname: String(hit.row.nickname || hit.row.name || '').trim().slice(0, 80),
      login: String(hit.row.login || '').trim(),
      avatarUrl: httpAvatar(hit.row.avatarUrl),
      followerCount: hit.count,
      change: fits ? windowChange(hit.at, indexed, exact) : null,
    };
  });
  return { platformId, noun: nounFor(platformId), moments, omitted };
}

/**
 * @param {number} at
 * @param {{ at: number, key: string }[]} indexed
 * @param {ExactSample[]} exact
 */
function windowChange(at, indexed, exact) {
  const beforeLo = at - INFLUENCE_MOMENT_WINDOW_MS;
  const after = countBetween(indexed, at, at + INFLUENCE_MOMENT_WINDOW_MS);
  const before = countBetween(indexed, beforeLo, at);
  const streamerBefore = latestIn(exact, beforeLo, at);
  const streamerAfter = earliestIn(exact, at, at + INFLUENCE_MOMENT_WINDOW_MS);
  return {
    commentsBefore: before.comments,
    commentsAfter: after.comments,
    peopleBefore: before.people,
    peopleAfter: after.people,
    streamerBefore: streamerBefore ? streamerBefore.count : null,
    streamerAfter: streamerAfter ? streamerAfter.count : null,
  };
}

/**
 * [lo, hi) のコメント件数と、識別できた人数。1件でも識別子が無ければ人数は null。
 * @param {{ at: number, key: string }[]} rows
 * @param {number} lo
 * @param {number} hi
 */
function countBetween(rows, lo, hi) {
  const a = lowerBound(rows, lo);
  const b = lowerBound(rows, hi);
  /** @type {Set<string>} */
  const people = new Set();
  let unknown = false;
  for (let i = a; i < b; i += 1) {
    const key = rows[i].key;
    if (!key) unknown = true;
    else people.add(key);
  }
  return { comments: b - a, people: unknown ? null : people.size };
}
