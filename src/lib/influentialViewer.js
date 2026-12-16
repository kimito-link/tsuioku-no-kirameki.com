/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力のしきい値、人数の短い表示、同時8人、24時間の控え、混雑時の見送り、読み上げの既定
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM
 * 【書けるstorageキー】なし(キー名の定数だけ。読み書きは拡張側)
 * 【正本宣言】人数が取れない人は印を出さない。数は作らない。
 *
 * influentialViewer.js — 影響力のある視聴者の印。しきい値と表示の正本はここだけ。
 */

export const INFLUENCE_MIN_FOLLOWERS = 5000;
export const INFLUENCE_POP_CAP = 8;
export const INFLUENCE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const INFLUENCE_HIGHLIGHT_MS = 5000;
export const INFLUENCE_CACHE_MAX = 4000;
export const INFLUENCE_CACHE_KEY = 'nls_influence_v1';
export const INFLUENCE_ANNOUNCE_KEY = 'nls_influence_announce';

const COUNT_MAX = 2_000_000_000;
const PLATFORMS = new Set(['nico', 'yt', 'tw', 'ww', 'sr', 'mx']);

/**
 * 視聴者の人数が、配信者の 10% 以上かつ 5,000 以上か。
 * どちらかが整数でなければ false(無い数は作らない)。
 * @param {unknown} viewerCount
 * @param {unknown} streamerCount
 */
export function isInfluentialViewer(viewerCount, streamerCount) {
  if (!isCount(viewerCount) || !isCount(streamerCount)) return false;
  if (viewerCount < INFLUENCE_MIN_FOLLOWERS) return false;
  return viewerCount * 10 >= streamerCount;
}

/**
 * 印に出す短い人数。1万未満はそのまま、万・億は小数1桁を切り捨て。作れない値は空。
 * @param {unknown} count
 * @returns {string}
 */
export function formatInfluenceCount(count) {
  if (!isCount(count)) return '';
  if (count >= 100000000) return scaleFloor(count, 100000000, '億');
  if (count >= 10000) return scaleFloor(count, 10000, '万');
  return String(count);
}

/**
 * しきい値を超えた人だけ短い人数。超えていなければ空。
 * @param {unknown} viewerCount
 * @param {unknown} streamerCount
 */
export function influenceLabelFor(viewerCount, streamerCount) {
  if (!isInfluentialViewer(viewerCount, streamerCount)) return '';
  return formatInfluenceCount(viewerCount);
}

/**
 * ポップアップに同時に出す人。人数の多い順、同数は id 順。上限は 8。
 * @param {Array<{ id?: unknown, count?: unknown }> | null | undefined} people
 * @param {unknown} streamerCount
 * @param {number} [cap]
 * @returns {string[]}
 */
export function pickPopInfluenceIds(people, streamerCount, cap = INFLUENCE_POP_CAP) {
  const limit = Number.isInteger(cap) && cap > 0 ? cap : INFLUENCE_POP_CAP;
  /** @type {{ id: string, count: number }[]} */
  const rows = [];
  const seen = new Set();
  for (const person of Array.isArray(people) ? people : []) {
    const id = String(person?.id || '');
    if (!id || seen.has(id)) continue;
    if (!isInfluentialViewer(person?.count, streamerCount)) continue;
    seen.add(id);
    rows.push({ id, count: /** @type {number} */ (person.count) });
  }
  rows.sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return rows.slice(0, limit).map((row) => row.id);
}

/**
 * レーンに出ている人へ印の文字を付ける。付かない人は文字を持たない(描画の照合を変えない)。
 * @param {Array<{ entry?: unknown, influenceLabel?: string }> | null | undefined} picked
 * @param {(key: string) => number | null | undefined} countOf
 * @param {unknown} streamerCount
 */
export function applyPopInfluenceLabels(picked, countOf, streamerCount) {
  const list = Array.isArray(picked) ? picked : [];
  /** @type {{ person: any, id: string, count: number }[]} */
  const qualified = [];
  for (const person of list) {
    if (person && Object.prototype.hasOwnProperty.call(person, 'influenceLabel')) delete person.influenceLabel;
    const keys = influenceKeysForPerson(person?.entry);
    if (!keys.length || typeof countOf !== 'function') continue;
    let count;
    for (const key of keys) {
      const n = countOf(key);
      if (typeof n === 'number') {
        count = n;
        break;
      }
    }
    if (typeof count !== 'number' || !isInfluentialViewer(count, streamerCount)) continue;
    qualified.push({ person, id: keys[0], count });
  }
  const keep = new Set(pickPopInfluenceIds(qualified, streamerCount));
  for (const row of qualified) {
    if (!keep.has(row.id)) continue;
    const label = formatInfluenceCount(row.count);
    if (label) row.person.influenceLabel = label;
  }
}

/**
 * 控えの1件が、いまから見て 24 時間より新しいか。
 * @param {unknown} entry
 * @param {unknown} now
 * @param {number} [ttl]
 */
export function influenceCacheFresh(entry, now, ttl = INFLUENCE_CACHE_TTL_MS) {
  if (!entry || typeof entry !== 'object') return false;
  const at = /** @type {{ at?: unknown }} */ (entry).at;
  if (typeof at !== 'number' || typeof now !== 'number' || typeof ttl !== 'number') return false;
  if (now < at) return false;
  return now - at < ttl;
}

/**
 * 控えから人数を読む。未読は undefined、読んだが無かった人は null、人数は整数。
 * @param {unknown} map
 * @param {unknown} key
 * @param {unknown} now
 * @returns {number | null | undefined}
 */
export function readInfluenceCount(map, key, now) {
  const k = String(key || '');
  if (!k || !map || typeof map !== 'object' || Array.isArray(map)) return undefined;
  const entry = /** @type {Record<string, unknown>} */ (map)[k];
  if (!influenceCacheFresh(entry, now)) return undefined;
  const count = /** @type {{ count?: unknown }} */ (entry).count;
  if (count === null) return null;
  return isCount(count) ? count : undefined;
}

/**
 * 1人分を控える。入力のオブジェクトは変えない。壊れた数は null(無い、として控える)。
 * @param {unknown} map
 * @param {unknown} key
 * @param {unknown} count
 * @param {number} now
 */
export function writeInfluenceCache(map, key, count, now) {
  const base = map && typeof map === 'object' && !Array.isArray(map)
    ? { .../** @type {Record<string, { count: number | null, at: number }>} */ (map) }
    : {};
  const k = String(key || '');
  if (!k || typeof now !== 'number') return base;
  base[k] = { count: isCount(count) ? count : null, at: now };
  const keys = Object.keys(base);
  if (keys.length > INFLUENCE_CACHE_MAX) {
    keys.sort((a, b) => (base[a]?.at || 0) - (base[b]?.at || 0));
    for (const old of keys.slice(0, keys.length - INFLUENCE_CACHE_MAX)) delete base[old];
  }
  return base;
}

/**
 * 保存値を、人数か null だけの控えに揃える。
 * @param {unknown} raw
 */
export function normalizeInfluenceCache(raw) {
  /** @type {Record<string, { count: number | null, at: number }>} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object') continue;
    const at = /** @type {{ at?: unknown, count?: unknown }} */ (value).at;
    const count = /** @type {{ count?: unknown }} */ (value).count;
    if (typeof at !== 'number') continue;
    if (count === null || isCount(count)) out[key] = { count: count === null ? null : /** @type {number} */ (count), at };
  }
  return out;
}

/**
 * 混んでいるとき・画面が隠れているときは、人数を読みに行かない。
 * @param {{ busy?: boolean, hidden?: boolean } | null | undefined} opts
 */
export function shouldDeferInfluenceRead(opts) {
  return opts?.busy === true || opts?.hidden === true;
}

/**
 * まだ控えていない人だけ、一度に少しだけ読む。混雑中は空。
 * @param {unknown[]} ids
 * @param {unknown} map
 * @param {number} now
 * @param {{ busy?: boolean, hidden?: boolean, limit?: number }} [opts]
 * @returns {string[]}
 */
export function planInfluenceReads(ids, map, now, opts = {}) {
  if (shouldDeferInfluenceRead(opts)) return [];
  const limit = Math.max(0, Math.min(2, Number.isInteger(opts.limit) ? /** @type {number} */ (opts.limit) : 1));
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const id of Array.isArray(ids) ? ids : []) {
    const key = String(id || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (readInfluenceCount(map, key, now) !== undefined) continue;
    out.push(key);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 読み上げは、保存値が true のときだけ。未設定はオフ。
 * @param {unknown} stored
 */
export function influenceAnnounceEnabled(stored) {
  return stored === true;
}

/**
 * 読み上げる文。人数の印だけ。コメント本文は受け取らない。
 * @param {unknown} label
 */
export function influenceAnnounceText(label) {
  const s = String(label ?? '').trim();
  if (!/^\d+(?:\.\d)?(?:万|億)?$/.test(s)) return '';
  return `フォロワー${s}`;
}

/**
 * 会場で初めて印が付いた瞬間だけ 5 秒。2回目は時刻を動かさない。
 * @param {unknown} memory
 * @param {unknown} id
 * @param {number} now
 * @returns {{ memory: Record<string, number>, fresh: boolean, started: boolean }}
 */
export function noteInfluenceHighlight(memory, id, now) {
  const mem = memory && typeof memory === 'object' && !Array.isArray(memory)
    ? { .../** @type {Record<string, number>} */ (memory) }
    : {};
  const key = String(id || '');
  if (!key || typeof now !== 'number') return { memory: mem, fresh: false, started: false };
  const prev = mem[key];
  if (typeof prev === 'number') {
    return { memory: mem, fresh: now >= prev && now - prev < INFLUENCE_HIGHLIGHT_MS, started: false };
  }
  mem[key] = now;
  return { memory: mem, fresh: true, started: true };
}

/**
 * 控えのキー。サービスと本人の id だけ。
 * @param {unknown} platform
 * @param {unknown} id
 */
export function influenceCacheKey(platform, id) {
  const p = String(platform || '').trim().toLowerCase();
  const body = String(id || '').trim();
  if (!PLATFORMS.has(p) || !body) return '';
  return `${p}:${p === 'tw' ? body.toLowerCase() : body}`;
}

/**
 * コメント行から、控えを引くキー。本人の欄だけ見る。
 * 他サービスの行は仮の数字 ID をニコニコの番号にしない（別の人の人数を出さない）。
 * @param {unknown} entry
 * @returns {string[]}
 */
export function influenceKeysForPerson(entry) {
  const row = entry && typeof entry === 'object' ? /** @type {Record<string, unknown>} */ (entry) : {};
  /** @type {string[]} */
  const keys = [];
  const add = (/** @type {string} */ key) => {
    if (key && !keys.includes(key)) keys.push(key);
  };
  const absorb = (/** @type {unknown} */ raw) => {
    const s = String(raw ?? '').trim();
    if (!s) return;
    const prefixed = /^(nico|yt|tw|ww|sr|mx):/i.exec(s);
    if (prefixed) {
      add(influenceCacheKey(prefixed[1], s.slice(prefixed[0].length)));
      return;
    }
    if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) add(influenceCacheKey('yt', s));
  };
  for (const raw of [row.ytChannelId, row.channelId, row.userId, row.id]) absorb(raw);
  const namedPlatform = keys.some((key) => /^(?:yt|tw|ww|sr|mx):/.test(key));
  const foreign = namedPlatform || Boolean(row.ytKind || row.ytPlatform || row.ytChannelId);
  if (!foreign) {
    for (const raw of [row.userId, row.channelId, row.id]) {
      const s = String(raw ?? '').trim();
      if (/^\d{1,18}$/.test(s)) add(influenceCacheKey('nico', s));
    }
  }
  const login = String(row.login ?? '').trim().toLowerCase();
  if (/^[a-z0-9_]{3,25}$/.test(login)) {
    const hasTw = keys.some((key) => key.startsWith('tw:'));
    const hasOther = keys.some((key) => /^(?:nico|yt|ww|sr|mx):/.test(key));
    if (hasTw || !hasOther) add(`tw:@${login}`);
  }
  return keys;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= COUNT_MAX;
}

/**
 * @param {number} count
 * @param {number} unit
 * @param {string} name
 */
function scaleFloor(count, unit, name) {
  const tenths = Math.floor(count / (unit / 10));
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return frac === 0 ? `${whole}${name}` : `${whole}.${frac}${name}`;
}
