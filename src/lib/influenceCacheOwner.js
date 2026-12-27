import { INFLUENCE_CACHE_KEY, INFLUENCE_CACHE_KEYS, INFLUENCE_NEW_KEY, influenceMapFromBag, influenceReadDue, normalizeInfluenceCache, readInfluenceCount, writeInfluenceCache } from './influentialViewer.js';
import { OWNER_RETRY_DELAYS_MS, OWNER_TIMEOUT_MS, sendToOwner } from './ownerMessage.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力の控えへ人数を当てる規則と、裏方1本の書き込み列
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(呼び出し側が get/set/sendMessage を渡す)
 * 【書けるstorageキー】なし(渡された set だけ)
 * 【正本宣言】nls_influence_v1 と nls_influence_new_v1 への書き込み規則はこのファイルのみ
 *
 * influenceCacheOwner.js — 影響力の人数の控え(nls_influence_v1)の書き手を裏方(service worker)ただ1人にする入口。
 *
 * 真因(2026-12-23 TikTok 実配信で 117・40 が3分後に消えた): 控えは配信タブ・横の欄・動画ページが
 *   それぞれ「読む→1人足す→丸ごと書く」していた。別のタブ同士は同じ列に並ばないので、
 *   読んでから書くまでの間に別のタブが書いた人が、上書きで消えた(サービスを問わず起きる)。
 *   消えた人はそのページでは読み直さないので、数字は戻らなかった。
 * 直し方: 人数を「足す操作」として裏方へ送り、裏方が1本の列で読み直してから当てる。
 *   出している人数は「無い」で上書きしない。「無い」には、応答の形が違った・本人と確かめられなかった、も混ざる。
 *   24時間たって読み直した人は、試した時刻(triedAt)だけ足す。人数は、最後に読めた時刻から30日で出さなくなる。
 */

/** 裏方へ送るメッセージ type。 */
export const INFLUENCE_CACHE_WRITE_MSG = 'NLS_INFLUENCE_CACHE_WRITE';

/** 1回のメッセージで送る人数の上限。裏方もこれより後ろは読まない。 */
export const INFLUENCE_WRITE_BATCH_MAX = 200;

/**
 * 控えに残せる人数か(writeInfluenceCache と同じ判定。ほかの値は null に丸められるので、人数として扱わない)。
 * @param {unknown} value
 */
function isStorableCount(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_000_000_000;
}

/**
 * 控えへ人数を当てる(純関数)。何も変わらなければ null。
 * @param {unknown} rawMap
 * @param {Array<{ key?: unknown, count?: unknown }> | null | undefined} pairs
 * @param {number} now
 */
export function applyInfluencePairs(rawMap, pairs, now) {
  let map = normalizeInfluenceCache(rawMap);
  let changed = false;
  for (const row of Array.isArray(pairs) ? pairs : []) {
    const key = String(row?.key || '');
    if (!key) continue;
    const count = isStorableCount(row?.count) ? /** @type {number} */ (row?.count) : null;
    const before = readInfluenceCount(map, key, now);
    if (count === null && typeof before === 'number') {
      if (!influenceReadDue(map, key, now)) continue;
      map = { ...map, [key]: { ...map[key], triedAt: now } };
      changed = true;
      continue;
    }
    if (before === count && now - (map[key]?.at || 0) < 60_000) continue;
    map = writeInfluenceCache(map, key, count, now);
    changed = true;
  }
  return changed ? map : null;
}

/**
 * 控えがこの人数を超えたら、書く間隔を空ける。
 * 控えは丸ごと書くので、1人足すたびに全員ぶんの新旧2つが、開いている拡張の画面と配信タブの全部へ配られる
 *   (2026-12-24 計測: 3,000人の控えに毎秒3人で、横の欄1枚につき30秒あたり約2秒)。
 */
export const INFLUENCE_WRITE_FREE_PEOPLE = 200;
/** 大きい控えを書く最短間隔(ms)。画面側があきらめる時間(OWNER_TIMEOUT_MS)より十分短くする。 */
export const INFLUENCE_WRITE_GAP_MS = 2000;
/** 大きい控えのあいだは、足した人を小さい鍵へ書く。この人数か時間を超えたら、大きい控えへ移す。 */
export const INFLUENCE_NEW_MAX = 200;
export const INFLUENCE_NEW_MAX_MS = 60_000;

/**
 * 当てた後の控えを、どの鍵へどう書くか(純関数)。
 * @param {Record<string, { count: number | null, at: number, triedAt?: number }>} before 当てる前の控え(2つの鍵を合わせた物)
 * @param {Record<string, { count: number | null, at: number, triedAt?: number }>} after 当てた後の控え
 * @param {unknown} rawNew 小さい鍵の今の中身
 * @param {number} now
 * @returns {Record<string, unknown>}
 */
export function planInfluenceWrite(before, after, rawNew, now) {
  const recent = normalizeInfluenceCache(rawNew);
  for (const [key, row] of Object.entries(after)) {
    if (row.at !== before[key]?.at || row.count !== before[key]?.count || row.triedAt !== before[key]?.triedAt) recent[key] = row;
  }
  const rows = Object.values(recent);
  const small = Object.keys(after).length <= INFLUENCE_WRITE_FREE_PEOPLE;
  if (small || rows.length > INFLUENCE_NEW_MAX || rows.some((row) => now - (row.triedAt ?? row.at) > INFLUENCE_NEW_MAX_MS)) {
    return { [INFLUENCE_CACHE_KEY]: after, ...(rawNew ? { [INFLUENCE_NEW_KEY]: {} } : {}) };
  }
  return { [INFLUENCE_NEW_KEY]: recent };
}

/**
 * 裏方側: 届いた人数を1本の列で「読み直す→当てる→書く」。待っている間に届いた分は1回の書き込みにまとめる。
 * @param {{
 *   get: (keys: string[]) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   consentPending?: () => Promise<boolean>,
 *   now?: () => number,
 *   wait?: (ms: number) => Promise<unknown>
 * }} deps
 */
export function createInfluenceCacheOwner(deps) {
  const now = deps.now || (() => Date.now());
  const wait = deps.wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  /** @type {Array<{ key?: unknown, count?: unknown }>} */
  let waiting = [];
  /** @type {Promise<boolean | null> | null} */
  let scheduled = null;
  let nextWriteAt = 0;

  const run = async () => {
    const restMs = Math.min(nextWriteAt - now(), INFLUENCE_WRITE_GAP_MS);
    if (restMs > 0) await wait(restMs);
    const pairs = waiting;
    waiting = [];
    scheduled = null;
    if (deps.consentPending && await deps.consentPending().catch(() => false)) return null;
    const bag = (await deps.get([...INFLUENCE_CACHE_KEYS])) || {};
    const before = influenceMapFromBag(bag);
    const map = applyInfluencePairs(before, pairs, now());
    if (!map) return false;
    await deps.set(planInfluenceWrite(before, map, bag[INFLUENCE_NEW_KEY], now()));
    nextWriteAt = Object.keys(map).length > INFLUENCE_WRITE_FREE_PEOPLE ? now() + INFLUENCE_WRITE_GAP_MS : 0;
    return true;
  };

  return {
    /**
     * @param {Array<{ key?: unknown, count?: unknown }>} pairs
     * @returns {Promise<boolean | null>} 控えが変わったら true・変わらなければ false・同意前で受け取らなかったら null
     */
    apply(pairs) {
      waiting.push(...pairs);
      if (!scheduled) {
        scheduled = tail.then(run);
        tail = scheduled.catch(() => {});
      }
      return scheduled;
    },
  };
}

/**
 * ページ側: 人数を裏方へ送る(送り直し・あきらめ方は ownerMessage.js。同じ人数を2回当てても同じ)。
 * @param {(msg: { type: string, pairs: unknown[] }) => Promise<unknown> | unknown} sendMessage
 * @param {Array<{ key: string, count: number | null }>} pairs
 * @param {readonly number[]} [retryDelaysMs]
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>} 裏方が受け取ったら true
 */
export async function sendInfluencePairs(sendMessage, pairs, retryDelaysMs = OWNER_RETRY_DELAYS_MS, timeoutMs = OWNER_TIMEOUT_MS) {
  if (!Array.isArray(pairs) || !pairs.length) return false;
  return sendToOwner(sendMessage, { type: INFLUENCE_CACHE_WRITE_MSG, pairs }, retryDelaysMs, timeoutMs);
}
