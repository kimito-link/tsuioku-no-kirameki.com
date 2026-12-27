/**
 * commenterFollowingListCap — フォロー先リストの横断キャッシュ(nls_commenter_following_list_v1)の上限。
 *
 * 続けて作るレポートで同じ人を読み直さないための控え。取った時刻から24時間を過ぎた行と、時刻や状態が壊れた行は捨てる。
 * 残りは新しい順に、名数と ID の合計の上限まで。読んだときと書くときに毎回かける。
 * レポートを作らない間に古くなった分は、background.js の purgeExpiredFollowingLists がキーごと消す。
 *
 * 純関数のみ(chrome 依存なし)。
 */

/** 残す長さ(プライバシーポリシー 4-1k)。background.js の FOLLOWING_LIST_KEEP_MS と同じ値 */
export const FOLLOWING_LIST_TTL_MS = 24 * 60 * 60 * 1000;
/** 名数の上限 */
export const FOLLOWING_LIST_MAX_ENTRIES = 300;
/** ID の合計の上限(1 名 200 個まで × 150 名ぶん。1 ID ≒ 13 バイトで約 400KB) */
export const FOLLOWING_LIST_MAX_TOTAL_IDS = 30000;

const STATUSES = new Set(['ok', 'forbidden', 'error', 'login_required']);

/**
 * 横断キャッシュに上限をかける(map をその場で書き換える)。
 *
 * @param {Record<string, any>} map normalizeFollowingListMap 済みのマップ(uid → 行)
 * @param {{ nowMs?: number }} [opts]
 * @returns {{ kept: number, dropped: number }}
 */
export function capFollowingListMap(map, opts = {}) {
  const out = { kept: 0, dropped: 0 };
  if (!map || typeof map !== 'object') return out;
  const oldest = (Number(opts.nowMs) > 0 ? Number(opts.nowMs) : Date.now()) - FOLLOWING_LIST_TTL_MS;
  const rows = Object.entries(map).sort(
    ([a, x], [b, y]) => (Number(y?.fetchedAt) || 0) - (Number(x?.fetchedAt) || 0) || a.localeCompare(b)
  );
  let ids = 0;
  for (const [uid, entry] of rows) {
    const n = Array.isArray(entry?.userIds) ? entry.userIds.length : 0;
    if (
      STATUSES.has(entry?.status) &&
      Number(entry.fetchedAt) >= oldest &&
      out.kept < FOLLOWING_LIST_MAX_ENTRIES &&
      ids + n <= FOLLOWING_LIST_MAX_TOTAL_IDS
    ) {
      out.kept += 1;
      ids += n;
    } else {
      delete map[uid];
      out.dropped += 1;
    }
  }
  return out;
}
