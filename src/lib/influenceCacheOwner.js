import { INFLUENCE_CACHE_KEY, normalizeInfluenceCache, readInfluenceCount, writeInfluenceCache } from './influentialViewer.js';

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力の控えへ人数を当てる規則と、裏方1本の書き込み列
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(呼び出し側が get/set/sendMessage を渡す)
 * 【書けるstorageキー】なし(渡された set だけ)
 * 【正本宣言】nls_influence_v1 への書き込み規則はこのファイルのみ
 *
 * influenceCacheOwner.js — 影響力の人数の控え(nls_influence_v1)の書き手を裏方(service worker)ただ1人にする入口。
 *
 * 真因(2026-12-23 TikTok 実配信で 117・40 が3分後に消えた): 控えは配信タブ・横の欄・動画ページが
 *   それぞれ「読む→1人足す→丸ごと書く」していた。別のタブ同士は同じ列に並ばないので、
 *   読んでから書くまでの間に別のタブが書いた人が、上書きで消えた(サービスを問わず起きる)。
 *   消えた人はそのページでは読み直さないので、数字は戻らなかった。
 * 直し方: 人数を「足す操作」として裏方へ送り、裏方が1本の列で読み直してから当てる。
 *   24時間以内の人数は「無い」で上書きしない(別の読み方で取れなかっただけで、人数は消えていない)。
 */

/** 裏方へ送るメッセージ type。 */
export const INFLUENCE_CACHE_WRITE_MSG = 'NLS_INFLUENCE_CACHE_WRITE';

/** 裏方が起き直している途中などで受け取れなかったとき、送り直すまでの間(ms)。 */
export const INFLUENCE_WRITE_RETRY_DELAYS_MS = Object.freeze([250, 1000]);

/** 1回のメッセージで送る人数の上限。裏方もこれより後ろは読まない。 */
export const INFLUENCE_WRITE_BATCH_MAX = 200;

/** 裏方が返事をしないとき、あきらめるまでの時間(ms)。 */
export const INFLUENCE_WRITE_TIMEOUT_MS = 5000;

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
    if (count === null && typeof before === 'number') continue;
    if (before === count && now - (map[key]?.at || 0) < 60_000) continue;
    map = writeInfluenceCache(map, key, count, now);
    changed = true;
  }
  return changed ? map : null;
}

/**
 * 裏方側: 届いた人数を1本の列で「読み直す→当てる→書く」。
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   consentPending?: () => Promise<boolean>,
 *   now?: () => number
 * }} deps
 */
export function createInfluenceCacheOwner(deps) {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  const now = deps.now || (() => Date.now());
  return {
    /**
     * @param {Array<{ key?: unknown, count?: unknown }>} pairs
     * @returns {Promise<boolean | null>} 書いたら true・変わらなければ false・同意前で受け取らなかったら null
     */
    apply(pairs) {
      const run = tail.then(async () => {
        if (deps.consentPending && await deps.consentPending().catch(() => false)) return null;
        const bag = (await deps.get(INFLUENCE_CACHE_KEY)) || {};
        const map = applyInfluencePairs(bag[INFLUENCE_CACHE_KEY], pairs, now());
        if (!map) return false;
        await deps.set({ [INFLUENCE_CACHE_KEY]: map });
        return true;
      });
      tail = run.catch(() => {});
      return run;
    },
  };
}

/**
 * ページ側: 人数を裏方へ送る。投げない。すぐ失敗したときだけ間をあけて送り直す(同じ人数を2回当てても同じ)。
 * 返事が来ないときは timeoutMs であきらめる。同意前で裏方が受け取らなかったときは送り直さない。
 * @param {(msg: { type: string, pairs: unknown[] }) => Promise<unknown> | unknown} sendMessage
 * @param {Array<{ key: string, count: number | null }>} pairs
 * @param {readonly number[]} [retryDelaysMs]
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>} 裏方が受け取ったら true
 */
export async function sendInfluencePairs(sendMessage, pairs, retryDelaysMs = INFLUENCE_WRITE_RETRY_DELAYS_MS, timeoutMs = INFLUENCE_WRITE_TIMEOUT_MS) {
  if (!Array.isArray(pairs) || !pairs.length) return false;
  for (let attempt = 0; ; attempt += 1) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    try {
      const res = await Promise.race([
        Promise.resolve().then(() => sendMessage({ type: INFLUENCE_CACHE_WRITE_MSG, pairs })),
        new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
      ]);
      const r = res && typeof res === 'object' ? /** @type {{ ok?: unknown, pending?: unknown }} */ (res) : null;
      if (r?.ok) return true;
      if (r?.pending) return false;
    } catch {
      /* 裏方の起き直し・更新直後 */
    } finally {
      clearTimeout(timer);
    }
    if (attempt >= retryDelaysMs.length) return false;
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
  }
}
