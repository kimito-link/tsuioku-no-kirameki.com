/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】マーケ分析レポートで、コメントした人の人数(フォロワー・登録者)を引く口
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / HTML
 * 【書けるstorageキー】なし
 * 【正本宣言】レポートの中で控えの写しから人数を読むのはこのファイルだけ。画面(会場・横の欄)は src/extension/influenceMarks.js
 */

import {
  formatInfluenceCount,
  influenceKeysForPerson,
  influencePairsFromFollowCache,
  readInfluenceCount,
  writeInfluenceCache,
} from './influentialViewer.js';
import { isChatBot } from './chatBots.js';
import { isBroadcasterRow } from './commentPerson.js';
import { rankByInfluence } from './influenceRanking.js';
import { FOLLOWER_NOUN, followerSampleForDisplay, followerSamplesWithinBroadcast } from './platform/followerCountSample.js';

/** ランキングに並べる人数。 */
export const INFLUENCE_RANKING_SHOW = 20;

/** 人数を読めるサービスと、控えの鍵の頭(influentialViewer.js の INFLUENCE_PLATFORM_CODES)。 */
export const REPORT_INFLUENCE_PLATFORM = Object.freeze({
  niconico: 'nico',
  youtube: 'yt',
  twitch: 'tw',
  whowatch: 'ww',
  showroom: 'sr',
  mixch: 'mx',
  kick: 'kk',
  twitcasting: 'tc',
  tiktok: 'tt',
  instagram: 'ig',
});

/** そのサービスの控えの鍵の頭('yt:' など)。人数を読めないサービスは ''。 @param {unknown} platformId */
export function reportInfluenceKeyPrefix(platformId) {
  const code = /** @type {Record<string, string>} */ (REPORT_INFLUENCE_PLATFORM)[String(platformId || '')];
  return code ? `${code}:` : '';
}

/** @param {unknown} platformId */
export function reportFollowerNoun(platformId) {
  return /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[String(platformId || '')] || 'フォロワー';
}

/**
 * 控えの鍵1つの人数と、読んだ時刻。人数が無ければ null。
 * @param {unknown} cache
 * @param {string} key
 * @param {number} now
 * @returns {{ count: number, at: number | null } | null}
 */
export function reportInfluenceEntry(cache, key, now) {
  const count = readInfluenceCount(cache, key, now);
  return typeof count === 'number' ? { count, at: Number(/** @type {any} */ (cache)[key].at) || null } : null;
}

/**
 * 同じ人の欄(人のまとめ・コメント行)を順に見て、控えにある人数を返す。無ければ null。
 * レポートのサービスの鍵だけを見る(ほかのサービスの、同じ名前の別の人の人数を出さない)。
 * @param {Iterable<unknown>} rows
 * @param {unknown} cache
 * @param {unknown} platformId
 * @param {number} now
 * @returns {number | null}
 */
export function reportInfluenceCount(rows, cache, platformId, now) {
  const prefix = reportInfluenceKeyPrefix(platformId);
  if (!prefix || !cache || typeof cache !== 'object') return null;
  const seen = new Set();
  for (const raw of rows) {
    const row = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
    const id = [row.userId, row.channelId, row.ytChannelId, row.login, row.handle].join('\n');
    if (seen.has(id)) continue;
    seen.add(id);
    for (const key of influenceKeysForPerson(row)) {
      if (!key.startsWith(prefix)) continue;
      const n = readInfluenceCount(cache, key, now);
      if (typeof n === 'number') return n;
    }
  }
  return null;
}

/**
 * 名前の横などに出す「フォロワー 1.2万」。控えに無い人は ''。
 * @param {Iterable<unknown>} rows
 * @param {unknown} cache
 * @param {unknown} platformId
 * @param {number} [now]
 */
export function reportInfluenceLabel(rows, cache, platformId, now = Date.now()) {
  const label = formatInfluenceCount(reportInfluenceCount(rows, cache, platformId, now));
  if (!label) return '';
  return `${platformId === 'youtube' ? '登録者' : reportFollowerNoun(platformId)} ${label}`;
}

/**
 * ニコ生のフォロー情報の章に人数がある人を、控えに足す(章ごとに「ある」「無い」が食い違わないように)。
 * @param {unknown} cache
 * @param {{ allNumericCommenters?: unknown, commenterFollowDataset?: unknown } | null | undefined} report
 * @param {number} [now]
 */
export function withReportFollowCounts(cache, report, now = Date.now()) {
  /** @type {Record<string, { followerCount?: unknown }>} */
  const follow = {};
  const dataset = /** @type {{ rows?: unknown } | null | undefined} */ (report?.commenterFollowDataset)?.rows;
  for (const list of [dataset, report?.allNumericCommenters]) {
    for (const row of Array.isArray(list) ? list : []) {
      const uid = String(row?.userId ?? '').trim();
      if (uid && typeof row.followerCount === 'number') follow[uid] = row;
    }
  }
  const uids = Object.keys(follow);
  if (!uids.length) return cache;
  const pairs = influencePairsFromFollowCache(uids, follow, cache, now, uids.length);
  if (!pairs.length) return cache;
  const out = { .../** @type {Record<string, unknown>} */ (cache && typeof cache === 'object' ? cache : {}) };
  for (const { key, count } of pairs) Object.assign(out, writeInfluenceCache({}, key, count, now));
  return out;
}

/**
 * 自動応答の bot の人数を控えの写しから外す。人数が何十万でも視聴者の影響力ではない。
 * 章ごとに名前を渡す・渡さないの差が出ないように、レポートの入口で1回だけ外す。
 * @param {unknown} cache
 * @param {readonly unknown[]} rows コメントの行・人のまとめ
 */
export function withoutChatBotCounts(cache, rows) {
  const keys = new Set(rows.filter(isChatBot).flatMap(influenceKeysForPerson));
  if (!keys.size || !cache || typeof cache !== 'object') return cache;
  return Object.fromEntries(Object.entries(cache).filter(([key]) => !keys.has(key)));
}

/**
 * コメントした人を、フォロワー(登録者)の多い順に並べる。人数を読めなかった人は入れない。
 * @template {{ uid: string, login?: string, comments: any[], commentCount: number }} P
 * @param {{ people: readonly P[], influenceCache?: unknown, followerSamples?: unknown, followerEndedAtMs?: unknown, broadcasterUserId?: unknown, platformId?: unknown, now?: number }} input
 */
export function buildInfluenceRanking(input) {
  const now = input.now ?? Date.now();
  const broadcaster = String(input.broadcasterUserId || '').trim();
  const streamer = followerSampleForDisplay(followerSamplesWithinBroadcast(input.followerSamples, input.followerEndedAtMs));
  const commenters = input.people.filter((p) => !p.comments.some((c) => isBroadcasterRow(c, broadcaster)));
  const known = rankByInfluence(commenters.map((p) => ({
    ...p,
    followerCount: reportInfluenceCount([{ userId: p.uid, login: p.login }, ...p.comments], input.influenceCache, input.platformId, now),
  })), streamer?.count);
  return {
    noun: reportFollowerNoun(input.platformId),
    rows: known.slice(0, INFLUENCE_RANKING_SHOW),
    known: known.length,
    commenters: commenters.length,
    goldCount: known.filter((p) => p.gold).length,
  };
}
