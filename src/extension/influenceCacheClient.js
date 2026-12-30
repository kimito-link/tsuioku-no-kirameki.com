/**
 * 影響力の人数を、この PC の控えへ書く(書くのは裏方だけ・lib/influenceCacheOwner.js)。コメント本文は受け取らない。
 * 読みに行くのは呼び出し側が渡した関数だけ。同時には1人。画面が隠れている間は待つ。
 * 24時間以内の控え（無かった人も含む）がある人は、取りに行かない。
 */
import {
  INFLUENCE_CACHE_KEYS,
  INFLUENCE_CACHE_TTL_MS,
  influenceMapFromBag,
  influenceReadDue,
  shouldDeferInfluenceRead,
} from '../lib/influentialViewer.js';
import { isRecordingConsentPending } from './recordingConsentGate.js';
import { INFLUENCE_WRITE_BATCH_MAX, applyInfluencePairs, sendInfluencePairs } from '../lib/influenceCacheOwner.js';

const QUEUE_MAX = 40;
/** 後回しの人(公式の順位表だけに載った人など)は別に数える。話している人の席を取らない */
const LATER_MAX = 20;
/** @type {{ key: string, load: () => Promise<number | null | undefined>, busy?: () => boolean, later?: boolean, at: number }[]} */
const queue = [];
/**
 * 計器: 頼まれてから控えに入るまでの時間と、読めずに捨てた人の数(2026-12-25 りんく「影響力の数字が今までは出ていなかった」)。
 * 画面の顔の計器(influenceFaceAudit)は「いま未読が何人」しか分からず、何秒待ったか・失敗したかが見えなかった。
 */
const stats = { asked: 0, read: 0, failed: 0, fullKeys: /** @type {Set<string>} */ (new Set()), waits: /** @type {number[]} */ ([]), failures: /** @type {string[]} */ ([]) };
/** 読んだ人の印の数。超えたら古い人から忘れる(TikTok は1人で2つ使うので、控えの上限と同じ4,000では約2,000人で新しい人を読まなくなった) */
const ATTEMPTED_MAX = 20_000;
/** 読んだ人と時刻(古い順)。24時間たったら、開きっぱなしのページでも読み直す @type {Map<string, number>} */
const attempted = new Map();
/** @type {Record<string, { count: number | null, at: number }> | null} */
let mem = null;
/** @type {Promise<Record<string, { count: number | null, at: number }> | null> | null} */
let loading = null;
let running = false;

function storeOrNull() {
  const store = globalThis.chrome?.storage?.local;
  if (!store?.get || !store?.set) return null;
  return store;
}

/** 控えを1度だけ読む。 */
function currentMap() {
  if (mem) return Promise.resolve(mem);
  if (!loading) {
    loading = (async () => {
      const store = storeOrNull();
      const bag = store ? await store.get([...INFLUENCE_CACHE_KEYS]) : null;
      mem = influenceMapFromBag(bag);
      return mem;
    })().finally(() => { loading = null; });
  }
  return loading;
}

/**
 * 書くのは裏方だけ(lib/influenceCacheOwner.js)。ここは人数を送り、手元の控えにも同じ規則で当てる。
 * 裏方は届いた分を1回の書き込みにまとめるので、前の返事を待たずに送る。
 * @param {Array<{ key?: unknown, count?: unknown }> | null | undefined} pairs
 * @returns {Promise<boolean>} 裏方が全部受け取ったら true
 */
export async function rememberInfluenceCounts(pairs) {
  const list = (Array.isArray(pairs) ? pairs : [])
    .filter((row) => row && String(row.key || ''))
    .map((row) => ({ key: String(row.key), count: typeof row.count === 'number' ? row.count : null }));
  if (!list.length) return true;
  const send = globalThis.chrome?.runtime?.sendMessage;
  if (typeof send !== 'function') return false;
  let all = true;
  for (let i = 0; i < list.length; i += INFLUENCE_WRITE_BATCH_MAX) {
    const chunk = list.slice(i, i + INFLUENCE_WRITE_BATCH_MAX);
    const sent = await sendInfluencePairs((msg) => send.call(globalThis.chrome.runtime, msg), chunk);
    if (!sent) {
      all = false;
      continue;
    }
    // 読み込みの途中なら終わりを待つ。先に当てると、書く前に読んだ控えで上書きされる
    if (loading) await loading.catch(() => {});
    if (mem) mem = applyInfluencePairs(mem, chunk, Date.now()) || mem;
  }
  return all;
}

/**
 * まだ控えていない人を、空いたときに1人ずつ読む。
 * load は人数か null を返す。undefined は「まだ聞けていない」で、控えにも試みにも残さない。
 * 失敗した人は、このページでは24時間やり直さない。
 * @param {unknown} key
 * @param {() => Promise<number | null | undefined>} load
 * @param {{ busy?: () => boolean, later?: boolean }} [opts] later: 話している人が待っていないときだけ読む
 */
export function scheduleInfluenceRead(key, load, opts = {}) {
  const id = String(key || '');
  if (!id) return;
  if (Date.now() - (attempted.get(id) ?? -Infinity) < INFLUENCE_CACHE_TTL_MS) return;
  attempted.delete(id);
  const queued = queue.find((job) => job.key === id);
  if (queued) {
    // 後回しで待っていた人が話したら、話している人の扱いにする
    if (queued.later && !opts.later && queue.filter((job) => !job.later).length < QUEUE_MAX) queued.later = false;
    return;
  }
  // 控えが新しい人は「読んだ」にしない。このページを見ている間に24時間たったら読み直す
  if (mem && !influenceReadDue(mem, id, Date.now())) return;
  const later = opts.later === true;
  if (queue.filter((job) => !!job.later === later).length >= (later ? LATER_MAX : QUEUE_MAX)) {
    // 同じ人は何度も頼まれる(動画は読み直すたびに全員を頼む)ので、人数で数える
    if (stats.fullKeys.size < 5000) stats.fullKeys.add(id);
    return;
  }
  if (typeof load !== 'function') return;
  if (!mem) void currentMap();
  stats.asked += 1;
  queue.push({ key: id, load, busy: opts.busy, later, at: Date.now() });
  void drain();
}

/** 次に読む人の位置。話している人を先に */
function nextJobIndex() {
  const i = queue.findIndex((job) => !job.later);
  return i >= 0 ? i : 0;
}

async function drain() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const at = nextJobIndex();
      const job = queue[at];
      const hidden = typeof document !== 'undefined' && document.hidden === true;
      const busy = hidden || (typeof job.busy === 'function' && job.busy() === true);
      if (shouldDeferInfluenceRead({ busy, hidden })) {
        await sleep(3000);
        continue;
      }
      queue.splice(at, 1);
      // 同意がまだなら聞きに行かない。同意のあと、次に見かけたときに読む
      const consentStore = storeOrNull();
      if (consentStore && await isRecordingConsentPending((key) => consentStore.get(key)).catch(() => false)) continue;
      attempted.set(job.key, Date.now());
      if (attempted.size > ATTEMPTED_MAX) attempted.delete(/** @type {string} */ (attempted.keys().next().value));
      let map = null;
      try { map = await currentMap(); } catch { map = null; }
      if (map && !influenceReadDue(map, job.key, Date.now())) {
        attempted.delete(job.key);
        continue;
      }
      try {
        const count = await job.load();
        if (count === undefined) {
          attempted.delete(job.key);
          continue;
        }
        stats.read += 1;
        stats.waits.push(Date.now() - job.at);
        if (stats.waits.length > 200) stats.waits.shift();
        // 裏方へ送れなかったら、次に見かけたときに読み直す(試した印を外す)
        void rememberInfluenceCounts([{ key: job.key, count: count == null ? null : count }]).then((saved) => {
          if (!saved) attempted.delete(job.key);
        });
      } catch (err) {
        /* 失敗した人はこのページでは読み直さない。数は作らない */
        stats.failed += 1;
        if (stats.failures.length < 10) stats.failures.push(`${job.key.split(':')[0]} ${String(/** @type {any} */ (err)?.name === 'TimeoutError' ? 'timeout' : /** @type {any} */ (err)?.message || err).slice(0, 40)}`);
      }
    }
  } finally {
    running = false;
    if (queue.length) void drain();
  }
}

/**
 * 計器の数字。waitP50Ms / waitMaxMs = 頼まれてから人数が分かるまで(画面に札が付くのはこの直後)。
 * full = 待ち行列がいっぱいで一度でも受け付けなかった人の数(次に見かけたときに頼み直される)。failed = 読めずにこのページでは諦めた人。
 */
export function influenceReadStats() {
  const w = [...stats.waits].sort((a, b) => a - b);
  const now = Date.now();
  return {
    asked: stats.asked,
    read: stats.read,
    failed: stats.failed,
    full: stats.fullKeys.size,
    queued: queue.length,
    oldestQueuedMs: queue.length ? now - Math.min(...queue.map((job) => job.at)) : 0,
    waitP50Ms: w.length ? w[Math.floor(w.length / 2)] : null,
    waitMaxMs: w.length ? w[w.length - 1] : null,
    failures: [...stats.failures],
  };
}
try { /** @type {any} */ (globalThis).__nlsInfluenceReadStats = influenceReadStats; } catch { /* 読み取り専用の世界 */ }

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

import { influenceCacheKey } from '../lib/influentialViewer.js';
import { normalizeNicoUserProfileResponse } from '../lib/nicoUserProfileApi.js';
import { wwUserProfileUrl, followerCountFromWwProfile } from '../lib/whowatch/wwParse.js';
import { kickChannelApiUrl, parseKickUserProfile } from '../lib/kick/kickApi.js';
import { isKickSlug } from '../lib/kick/kickChatParse.js';
import { kkVodPause, createKkVodPause } from '../lib/kick/kkVodPause.js';

import { tcUserProfileUrl, supporterCountFromTcProfileHtml } from '../lib/twitcasting/tcPageInfo.js';
import { isTtUniqueId, ttUserProfileUrl, parseTtUserProfileHtml } from '../lib/tiktok/ttParse.js';
import { platformFetchTimeoutSignal } from '../lib/platform/fetchTimeout.js';
import { isMxUserId, mxUserUrl, followerCountFromMxUser } from '../lib/mixch/mxParse.js';

/** ミクチャの公開プロフィールが 429 や一時的な失敗を返したあと、ファン数の問い合わせを休む。Kick の休みとは別に持つ */
const mxMoviePause = createKkVodPause();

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
 * 2026-12-30: ミクチャの投稿動画のコメントした人のファン数を、ライブと同じ公開プロフィールから本人照合のうえ控える。
 * @param {any[]} authors
 */
export function scheduleMxMovieCommenterFollowers(authors) {
  for (const a of Array.isArray(authors) ? authors : []) {
    const id = String(a?.id || a?.channelId || '').trim();
    const uid = /^mx:(\d{1,15})$/.exec(id)?.[1] || '';
    if (!uid || !isMxUserId(uid)) continue;
    const key = influenceCacheKey('mx', uid);
    if (!key) continue;
    scheduleInfluenceRead(key, async () => {
      const url = mxUserUrl(uid);
      if (!url) return null;
      if (mxMoviePause.active(Date.now())) return undefined;
      const askedAt = Date.now();
      let res;
      try {
        res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' }, signal: platformFetchTimeoutSignal() });
      } catch {
        // つながらない・時間切れは一時的。このページで諦めず、少し休んでから次に見かけたときに読み直す
        mxMoviePause.limited(askedAt, Date.now());
        return undefined;
      }
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        // 429・サーバー側の一時的な失敗。試した印を残さず、休みのあいだは次の人にも聞きに行かない
        mxMoviePause.limited(askedAt, Date.now());
        return undefined;
      }
      if (!res.ok) throw new Error('mx_user');
      mxMoviePause.succeeded(askedAt);
      return followerCountFromMxUser(await res.json(), uid);
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true });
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
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('ww_profile');
      return followerCountFromWwProfile(await res.json(), uid);
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true });
  }
}

/**
 * 2026-12-18: Kick 録画のコメントした人のフォロワー数を、ライブと同じ公開チャンネル API から本人照合のうえ控える。
 * @param {any[]} authors
 */
export function scheduleKkVodCommenterFollowers(authors) {
  for (const a of Array.isArray(authors) ? authors : []) {
    if (!a || typeof a !== 'object') continue;
    const id = String(a.id || a.channelId || '').trim();
    const rawSlug = /^kk:@([a-z0-9][a-z0-9_-]{1,24})$/i.exec(id)?.[1]
      || String(a.login || a.handle || '').trim().replace(/^@/, '');
    const slug = rawSlug.toLowerCase();
    if (!isKickSlug(slug)) continue;
    const rawUid = String(a.userId || '').trim() || (/^kk:(\d{1,20})$/i.exec(id)?.[1] || '');
    const expectedUid = /^\d{1,20}$/.test(rawUid) ? rawUid : '';
    const key = influenceCacheKey('kk', `@${slug}`);
    if (!key) continue;
    scheduleInfluenceRead(key, async () => {
      if (kkVodPause.active(Date.now())) return undefined;
      const url = kickChannelApiUrl(slug);
      if (!url) return null;
      const askedAt = Date.now();
      const res = await fetch(url, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
        signal: platformFetchTimeoutSignal(),
      });
      if (res.status === 404) return null;
      if (res.status === 429) {
        kkVodPause.limited(askedAt, Date.now());
        return undefined;
      }
      if (!res.ok) throw new Error(`kk_profile_${res.status}`);
      kkVodPause.succeeded(askedAt);
      const profile = parseKickUserProfile(await res.json(), slug, expectedUid);
      if (!profile.verified) return null;
      if (profile.userId) {
        const uidKey = influenceCacheKey('kk', profile.userId);
        if (uidKey) void rememberInfluenceCounts([{ key: uidKey, count: profile.followerCount }]);
      }
      return profile.followerCount;
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true });
  }
}

/**
 * 2026-12-18: ツイキャス（ライブ・録画共用）の記名コメントした人のサポーター数を、公開プロフィール HTML から本人照合のうえ控える。
 * @param {any[]} entries
 * @param {{ later?: boolean }} [opts] later: 話している人が待っていないときだけ読む(公式の順位表だけに載った人)
 */
export function scheduleTcCommenterSupporters(entries, opts = {}) {
  for (const a of Array.isArray(entries) ? entries : []) {
    if (!a || typeof a !== 'object') continue;
    const rawId = String(a.channelId || a.id || a.userId || '').trim();
    const fromPrefix = /^tc:(.+)$/i.exec(rawId)?.[1]?.trim() || '';
    const screen = (fromPrefix || String(a.login || a.handle || '').trim()).replace(/^@/, '').toLowerCase();
    const url = tcUserProfileUrl(screen);
    const key = url ? influenceCacheKey('tc', screen) : '';
    if (!url || !key) continue;
    scheduleInfluenceRead(key, async () => {
      const res = await fetch(url, { credentials: 'omit', signal: platformFetchTimeoutSignal() });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`tc_profile_${res.status}`);
      return supporterCountFromTcProfileHtml(await res.text(), screen);
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true, later: opts.later === true });
  }
}

/**
 * 2026-12-18: TikTok（ライブ・動画共用）のコメントした人のフォロワー数を、受信済み実数または公開プロフィール HTML から本人照合のうえ控える。
 * @param {any[]} entries
 */
export function scheduleTtCommenterFollowers(entries) {
  for (const a of Array.isArray(entries) ? entries : []) {
    if (!a || typeof a !== 'object') continue;
    const rawId = String(a.channelId || a.id || '').trim();
    const body = /^tt:(.+)$/i.exec(rawId)?.[1]?.trim() || '';
    // 2026-12-30: id の tt:<数字> は、ユーザー名が数字だけの人のこともある。login（ユーザー名）がその数字と同じで userId が無いときは、id の数字を uid とみなさない。
    //   みなすと、同じ数字の uid の別人の鍵 tt:<数字> に、この人の人数（または「人数なし」）を書いてしまう。
    const loginHint = String(a.login || a.uniqueId || '').trim().replace(/^@/, '');
    const bodyIsUniqueId = /^\d+$/.test(body) && loginHint === body;
    const rawUid = String(a.userId || '').trim() || (!bodyIsUniqueId && /^\d{1,20}$/.test(body) ? body : '');
    const uid = /^\d{1,20}$/.test(rawUid) && rawUid !== '0' ? rawUid : '';
    const rawUnique = String(a.login || a.uniqueId || '').trim()
      || (!/^\d+$/.test(body) ? body.replace(/^@/, '') : '');
    const uniqueId = isTtUniqueId(rawUnique) ? rawUnique.toLowerCase() : '';
    if (typeof a.followerCount === 'number' && Number.isInteger(a.followerCount) && a.followerCount >= 0) {
      const count = a.followerCount;
      if (uid) {
        const uk = influenceCacheKey('tt', uid);
        if (uk) scheduleInfluenceRead(uk, async () => count, { busy: () => typeof document !== 'undefined' && document.hidden === true });
      }
      if (uniqueId) {
        const hk = influenceCacheKey('tt', `@${uniqueId}`);
        if (hk) scheduleInfluenceRead(hk, async () => count, { busy: () => typeof document !== 'undefined' && document.hidden === true });
      }
      continue;
    }
    if (!uniqueId) continue;
    const url = ttUserProfileUrl(uniqueId);
    const key = influenceCacheKey('tt', `@${uniqueId}`);
    if (!url || !key) continue;
    scheduleInfluenceRead(key, async () => {
      const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal() });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`tt_profile_${res.status}`);
      const parsed = parseTtUserProfileHtml(await res.text(), uniqueId, uid);
      if (parsed === undefined) return undefined;
      if (!parsed) {
        // 本人と確かめられない応答。数字の ID で引く顔にも「人数は無い」と控える(取りに行けていない顔と分ける)
        const uk = uid ? influenceCacheKey('tt', uid) : '';
        if (uk) void rememberInfluenceCounts([{ key: uk, count: null }]);
        return null;
      }
      const resolvedUid = parsed.userId || uid;
      if (resolvedUid) {
        const uk = influenceCacheKey('tt', resolvedUid);
        if (uk) void rememberInfluenceCounts([{ key: uk, count: parsed.followerCount }]);
      }
      return parsed.followerCount;
    }, { busy: () => typeof document !== 'undefined' && document.hidden === true });
  }
}
