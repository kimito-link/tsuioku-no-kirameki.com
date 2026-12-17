/**
 * 影響力の人数を、この PC の控えへ書く。コメント本文は受け取らない。
 * 読みに行くのは呼び出し側が渡した関数だけ。同時には1人。画面が隠れている間は待つ。
 * 24時間以内の控え（無かった人も含む）がある人は、取りに行かない。
 */
import {
  INFLUENCE_CACHE_KEY,
  INFLUENCE_CACHE_MAX,
  normalizeInfluenceCache,
  readInfluenceCount,
  shouldDeferInfluenceRead,
  writeInfluenceCache,
} from '../lib/influentialViewer.js';

const QUEUE_MAX = 40;
/** @type {{ key: string, load: () => Promise<number | null | undefined>, busy?: () => boolean }[]} */
const queue = [];
/** @type {Set<string>} */
const attempted = new Set();
/** @type {Record<string, { count: number | null, at: number }> | null} */
let mem = null;
/** @type {Promise<Record<string, { count: number | null, at: number }> | null> | null} */
let loading = null;
let writeChain = Promise.resolve();
let running = false;

function storeOrNull() {
  const store = globalThis.chrome?.storage?.local;
  if (!store?.get || !store?.set) return null;
  return store;
}

/** 読みと書きを同じ列に並べ、読みの結果で直前の書きを消さない。 */
function currentMap() {
  if (mem) return Promise.resolve(mem);
  if (!loading) {
    const job = writeChain.then(async () => {
      if (mem) return mem;
      const store = storeOrNull();
      if (!store) {
        mem = {};
        return mem;
      }
      const bag = await store.get(INFLUENCE_CACHE_KEY);
      if (!mem) mem = normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
      return mem;
    });
    writeChain = job.then(() => {}, () => {});
    loading = job.finally(() => { loading = null; });
  }
  return loading;
}

/**
 * @param {Array<{ key?: unknown, count?: unknown }> | null | undefined} pairs
 */
export function rememberInfluenceCounts(pairs) {
  const job = writeChain.then(() => writePairs(pairs));
  writeChain = job.then(() => {}, () => {});
  return job;
}

/**
 * @param {Array<{ key?: unknown, count?: unknown }> | null | undefined} pairs
 */
async function writePairs(pairs) {
  const list = (Array.isArray(pairs) ? pairs : []).filter((row) => row && String(row.key || ''));
  if (!list.length) return;
  const store = storeOrNull();
  if (!store) return;
  const now = Date.now();
  const bag = await store.get(INFLUENCE_CACHE_KEY);
  let map = normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
  for (const row of list) {
    const count = row.count === null || typeof row.count === 'number' ? row.count : null;
    map = writeInfluenceCache(map, String(row.key), count, now);
  }
  mem = map;
  await store.set({ [INFLUENCE_CACHE_KEY]: map });
}

/**
 * まだ控えていない人を、空いたときに1人ずつ読む。
 * load は人数か null を返す。undefined は「まだ聞けていない」で、控えにも試みにも残さない。
 * 失敗したらこのページではやり直さない。
 * @param {unknown} key
 * @param {() => Promise<number | null | undefined>} load
 * @param {{ busy?: () => boolean }} [opts]
 */
export function scheduleInfluenceRead(key, load, opts = {}) {
  const id = String(key || '');
  if (!id || attempted.has(id) || queue.some((job) => job.key === id)) return;
  if (mem && readInfluenceCount(mem, id, Date.now()) !== undefined) {
    attempted.add(id);
    return;
  }
  if (attempted.size >= INFLUENCE_CACHE_MAX || queue.length >= QUEUE_MAX) return;
  if (typeof load !== 'function') return;
  if (!mem) void currentMap();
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
      let map = null;
      try { map = await currentMap(); } catch { map = null; }
      if (map && readInfluenceCount(map, job.key, Date.now()) !== undefined) continue;
      try {
        const count = await job.load();
        if (count === undefined) {
          attempted.delete(job.key);
          continue;
        }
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

import { influenceCacheKey } from '../lib/influentialViewer.js';
import { normalizeNicoUserProfileResponse } from '../lib/nicoUserProfileApi.js';
import { wwUserProfileUrl, followerCountFromWwProfile } from '../lib/whowatch/wwParse.js';
import { platformFetchTimeoutSignal } from '../lib/platform/fetchTimeout.js';

/**
 * 2026-12-17: ニコニコ動画のコメントした人（数字の ID の人だけ）のフォロワー数を、ライブと同じ公開プロフィールから控える。
 * @param {any[]} authors
 */
export function scheduleNicoVideoCommenterFollowers(authors) {
  for (const a of Array.isArray(authors) ? authors : []) {
    const uid = String(a?.userId || a?.id || '').trim();
    if (!/^\d{1,18}$/.test(uid)) continue;
    const key = influenceCacheKey('nico', uid);
    if (!key) continue;
    scheduleInfluenceRead(key, async () => {
      const res = await fetch('https://nvapi.nicovideo.jp/v1/users/' + encodeURIComponent(uid), {
        method: 'GET',
        headers: { 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' },
        credentials: 'omit',
        signal: platformFetchTimeoutSignal(),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('nico_profile');
      const p = normalizeNicoUserProfileResponse(await res.json());
      if (!p) return null;
      return Number.isInteger(p.followerCount) && p.followerCount >= 0 ? p.followerCount : null;
    });
  }
}

/**
 * 2026-12-17: ふわっちの配信履歴のコメントした人のフォロワー数を、ライブと同じ公開プロフィールから控える。
 * @param {any[]} authors
 */
export function scheduleWwArchiveCommenterFollowers(authors) {
  for (const a of Array.isArray(authors) ? authors : []) {
    const id = String(a?.id || '');
    if (!/^ww:\d{1,20}$/.test(id)) continue;
    const uid = id.slice(3);
    scheduleInfluenceRead(id, async () => {
      const url = wwUserProfileUrl(uid);
      if (!url) return null;
      const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' }, signal: platformFetchTimeoutSignal() });
      if (!res.ok) throw new Error('ww_profile');
      return followerCountFromWwProfile(await res.json(), uid);
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true });
  }
}
