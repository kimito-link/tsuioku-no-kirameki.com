/**
 * レポートの「フォロー増減」で比べる前の値を、前に見た配信の控え(nls_commenter_follow_live_<lv|ch>)から作る。
 *
 * 横断の控え(nls_commenter_follow_v1)は使えない。今回の数を取った時点で同じ人の値が上書きされ、
 * 6時間より古い値は読むときに捨てられるので、「前の値」がいつも今回と同じになり、増減の表が一度も出なかった。
 *
 * @module priorFollowEntries
 */
import { isBroadcastId } from './broadcastUrl.js';
import { commenterFollowLiveStorageKey } from './storageKeys.js';

/** 配信ごとの控えのキー接頭辞 */
export const FOLLOW_LIVE_PREFIX = commenterFollowLiveStorageKey('');
/** 読む配信の数。全部は読まない(1配信で数千行あるため) */
export const PRIOR_FOLLOW_LIVES_MAX = 20;
/** うちチャンネル放送(ch…)の数。番号が時刻の順ではなく桁も小さいので、lv と並べると必ず落ちる */
const PRIOR_FOLLOW_CH_MAX = 5;

/**
 * 前に見た配信の控えのキーを、新しい順に選ぶ。lv は今回より後の配信を除く(古い配信のレポートで、新しい配信だけで枠が埋まらないように)。
 * @param {Iterable<string>|null|undefined} allKeys
 * @param {string} liveId 今回の配信
 * @param {number} [max]
 * @returns {string[]}
 */
export function pickPriorFollowLiveKeys(allKeys, liveId, max = PRIOR_FOLLOW_LIVES_MAX) {
  const current = String(liveId || '').trim().toLowerCase();
  const numberOf = (/** @type {string} */ id) => Number(id.replace(/\D/g, ''));
  const lives = [...(allKeys || [])]
    .filter((k) => String(k).startsWith(FOLLOW_LIVE_PREFIX))
    .map((k) => ({ key: k, id: k.slice(FOLLOW_LIVE_PREFIX.length) }))
    .filter(({ id }) => id !== current && isBroadcastId(id))
    .sort((a, b) => numberOf(b.id) - numberOf(a.id));
  const isChannel = (/** @type {{ id: string }} */ { id }) => id.startsWith('ch');
  const channels = lives.filter(isChannel).slice(0, Math.min(PRIOR_FOLLOW_CH_MAX, max));
  const until = !current || isChannel({ id: current }) ? Infinity : numberOf(current);
  const programs = lives.filter((l) => !isChannel(l) && numberOf(l.id) <= until);
  return [...programs.slice(0, max - channels.length), ...channels].map(({ key }) => key);
}

/**
 * 人ごとに、今回の数より前に取った値のうち一番新しいものを選ぶ。
 * @param {readonly ({ rows?: readonly import('./commenterFollowCache.js').CommenterFollowRow[] } | null)[]} snapshots 正規化済みの控え
 * @param {(userId: string) => number} currentFetchedAt 今回の数を取った時刻(分からなければ 0)
 * @returns {Record<string, { followerCount: number, followeeCount?: number, fetchedAt: number }>}
 */
export function buildPriorFollowEntries(snapshots, currentFetchedAt) {
  /** @type {Record<string, { followerCount: number, followeeCount?: number, fetchedAt: number }>} */
  const out = {};
  for (const snap of snapshots) {
    for (const row of snap?.rows || []) {
      const at = Number(row.followFetchedAt) || 0;
      if (typeof row.followerCount !== 'number' || at <= 0) continue;
      if (at >= currentFetchedAt(row.userId)) continue;
      if (out[row.userId] && out[row.userId].fetchedAt >= at) continue;
      out[row.userId] = { followerCount: row.followerCount, followeeCount: row.followeeCount, fetchedAt: at };
    }
  }
  return out;
}
