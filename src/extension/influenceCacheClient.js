/**
 * 影響力の人数を、この PC の控えへ書く。コメント本文は受け取らない。
 * 読みに行くのは呼び出し側が渡した関数だけ。同時には1人。画面が隠れている間は待つ。
 */
import {
  INFLUENCE_CACHE_KEY,
  INFLUENCE_CACHE_MAX,
  normalizeInfluenceCache,
  shouldDeferInfluenceRead,
  writeInfluenceCache,
} from '../lib/influentialViewer.js';

const QUEUE_MAX = 40;
/** @type {{ key: string, load: () => Promise<number | null | undefined>, busy?: () => boolean }[]} */
const queue = [];
/** @type {Set<string>} */
const attempted = new Set();
let running = false;

/**
 * @param {Array<{ key?: unknown, count?: unknown }> | null | undefined} pairs
 */
export async function rememberInfluenceCounts(pairs) {
  const list = (Array.isArray(pairs) ? pairs : []).filter((row) => row && String(row.key || ''));
  if (!list.length) return;
  const store = globalThis.chrome?.storage?.local;
  if (!store?.get || !store?.set) return;
  const now = Date.now();
  const bag = await store.get(INFLUENCE_CACHE_KEY);
  let map = normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
  for (const row of list) {
    const count = row.count === null || typeof row.count === 'number' ? row.count : null;
    map = writeInfluenceCache(map, String(row.key), count, now);
  }
  await store.set({ [INFLUENCE_CACHE_KEY]: map });
}

/**
 * まだ読んでいない人を、空いたときに1人ずつ読む。
 * load は人数か null を返す。失敗したらこのページではやり直さない。
 * @param {unknown} key
 * @param {() => Promise<number | null>} load
 * @param {{ busy?: () => boolean }} [opts]
 */
export function scheduleInfluenceRead(key, load, opts = {}) {
  const id = String(key || '');
  if (!id || attempted.has(id) || queue.some((job) => job.key === id)) return;
  if (attempted.size >= INFLUENCE_CACHE_MAX || queue.length >= QUEUE_MAX) return;
  if (typeof load !== 'function') return;
  queue.push({ key: id, load, busy: opts.busy });
  void drain();
}

async function drain() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue[0];
      const hidden = typeof document !== 'undefined' && document.hidden === true;
      const busy = hidden || (typeof job.busy === 'function' && job.busy() === true);
      if (shouldDeferInfluenceRead({ busy, hidden })) {
        await sleep(3000);
        continue;
      }
      queue.shift();
      attempted.add(job.key);
      try {
        const count = await job.load();
        if (count === undefined) continue;
        await rememberInfluenceCounts([{ key: job.key, count: count == null ? null : count }]);
      } catch {
        /* 失敗した人はこのページでは読み直さない。数は作らない */
      }
    }
  } finally {
    running = false;
    if (queue.length) void drain();
  }
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
