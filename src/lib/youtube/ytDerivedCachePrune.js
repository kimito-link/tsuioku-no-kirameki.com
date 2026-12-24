/**
 * 【層】L0 判定層(純粋関数・storage は呼び出し側が渡す)
 * 【この箱に入るもの】YouTube 系の画面(ニコ生版の写し)が配信ごとに書く「作り直せる写し・計器」を、古くなったら消す判定と1回分の掃除
 * 【この箱に入らないもの】chrome.* の直接呼び出し(呼び出し側=extension-youtube/src/background-entry.js が chrome.storage.local を渡す)
 * 【書けるstorageキー】なし(渡された local の remove だけ)
 *
 * ytDerivedCachePrune.js — YouTube 版の画面が配信ごとに残す写し・計器を片づける(2026-12-15)。
 *
 * ■ なぜ要るか(「100年後も安全」)
 *   YouTube 版の横の欄・会場はニコ生版の画面の写しで、ニコ生版と同じく配信ごとのキーを書く:
 *     応援レーンの鏡 nls_lane_mirror_v2_<lv>(1つ最大 512KB)・受領証 nls_lane_receipt_v1_<lv>・描画の計器 nls_perf_diag_<lv>・
 *     取得率の推移 nls_dm_tr:<lv>・ハイライト台帳 nls_highlight_ledger_v1_<lv>。
 *   ニコ生版ではこれらを視聴ページの content(content-entry.js の derivedCachePrune / pruneStaleHighlightLedgers)が消すが、
 *   YouTube 版の分は
 *     - 本体に同梱した版: 仕切り(ytMergedIsolation)で「ytm:」付きのキーになり、ニコ生版の掃除の接頭辞に当たらない
 *     - 単体の YouTube 版: ニコ生版の content がそもそも居ない
 *   ので、Twitch・Kick なども含めて見た配信の数だけ増え続けていた。
 * ■ 守ること(derivedCachePrune.js と同じ決まり)
 *   - 規則表は derivedCachePrune.js の DERIVED_CACHE_PRUNE_RULES(正本)と、ハイライト台帳(24h・capturedAt)。
 *   - 古さは値の中の時刻で測る。時刻が無い・壊れた値は古い扱い。今見ている配信(複数可)のキーは消さない。
 *   - 本体に同梱した版は「ytm:」付きのキーだけを見る(ニコ生版の素のキーには触らない)。
 *   - 1回に読む値・消す数に上限(古い順)。全件読み get(null) はしない(getKeys が無い Chrome では何もしない)。
 *   - 上限より多いときは名前順に並べて「前の回の続き」から読む(2026-12-24)。getKeys の並びに頼ると、
 *     前の方に新しいキーが上限以上あるだけで、後ろの古いキーをいつまでも読まなかった(重い利用者ほど増え続けた)。
 *   - コメントの記録(IndexedDB)・配信のまとめ・トップファンの順位などの記録は対象外。
 */
import { DERIVED_CACHE_PRUNE_RULES, DERIVED_CACHE_PRUNE_MAX_PER_PASS } from '../derivedCachePrune.js';
import { HIGHLIGHT_LEDGER_TTL_MS } from '../highlightLedger.js';
import { KEY_HIGHLIGHT_LEDGER } from '../highlightLedgerKey.js';
import { ageMsOf } from '../timeAuthority.js';
import { YT_MERGED_KEY_PREFIX } from './ytMergedIsolation.js';

/** 1回の get で読む値の数(鏡は1つ最大 512KB なので小分けにする) */
export const YT_DERIVED_CACHE_READ_CHUNK = 25;
/** 1回の掃除で値を読むキーの上限(残りは次の回) */
export const YT_DERIVED_CACHE_READ_MAX_PER_PASS = 400;

/** @param {unknown} v @param {string} field */
function capturedAtOf(v, field) {
  const t = v && typeof v === 'object' && !Array.isArray(v) ? /** @type {any} */ (v)[field] : 0;
  return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
}

/**
 * YouTube 版の画面が書く写し・計器の規則表(画面から見えるキー名で書く)。
 * @type {readonly { prefix: string, ttlMs: number, timeOf: (v: unknown) => number }[]}
 */
export const YT_DERIVED_CACHE_RULES = Object.freeze([
  ...DERIVED_CACHE_PRUNE_RULES,
  { prefix: `${KEY_HIGHLIGHT_LEDGER}_`, ttlMs: HIGHLIGHT_LEDGER_TTL_MS, timeOf: (v) => capturedAtOf(v, 'capturedAt') },
]);

/** @param {string} visible */
function ruleFor(visible) {
  for (const r of YT_DERIVED_CACHE_RULES) if (visible.startsWith(r.prefix)) return r;
  return null;
}

/**
 * 保存場所のキー → YouTube 版の画面から見えるキー(この掃除で見ないものは null)。
 *   本体に同梱した版は「ytm:」付きのキーだけ(素のキーはニコ生版のもの)。単体の版は素のキーそのまま。
 * @param {unknown} storageKey
 * @param {boolean} merged
 * @returns {string|null}
 */
export function ytVisibleDerivedKey(storageKey, merged) {
  const k = String(storageKey == null ? '' : storageKey);
  if (!k) return null;
  if (merged) return k.startsWith(YT_MERGED_KEY_PREFIX) ? k.slice(YT_MERGED_KEY_PREFIX.length) : null;
  return k.startsWith(YT_MERGED_KEY_PREFIX) ? null : k;
}

/**
 * キー名一覧から、規則表に当たる保存場所のキーだけを返す(重複なし・入力順)。
 * @param {Iterable<unknown>|null|undefined} allKeys
 * @param {boolean} merged
 * @returns {string[]}
 */
export function pickYtDerivedCacheKeys(allKeys, merged) {
  if (!allKeys) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const raw of allKeys) {
    const k = String(raw == null ? '' : raw);
    if (!k || seen.has(k)) continue;
    const visible = ytVisibleDerivedKey(k, merged);
    if (!visible || !ruleFor(visible)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

/**
 * 規則表に当たるキーなら、値の中の時刻(無い・壊れた値は 0)。当たらないキーは null。
 * @param {string} storageKey
 * @param {unknown} value
 * @param {boolean} merged
 * @returns {number|null}
 */
export function ytDerivedCacheTimeOf(storageKey, value, merged) {
  const visible = ytVisibleDerivedKey(storageKey, merged);
  const rule = visible ? ruleFor(visible) : null;
  if (!rule) return null;
  try {
    return rule.timeOf(value) || 0;
  } catch {
    return 0;
  }
}

/**
 * @param {Map<string, number>} times 保存場所のキー → 値の中の時刻
 * @param {{ merged: boolean, protectedLiveIds?: Iterable<unknown>, nowMs: number, maxPerPass?: number }} opts
 * @returns {string[]}
 */
function staleFromTimes(times, opts) {
  const capRaw = Number(opts?.maxPerPass);
  const cap = Number.isFinite(capRaw) && capRaw > 0 ? Math.floor(capRaw) : DERIVED_CACHE_PRUNE_MAX_PER_PASS;
  return allStaleFromTimes(times, opts).slice(0, cap);
}

/**
 * 古いキーを全部(古い順・上限なし)。
 * @param {Map<string, number>} times
 * @param {{ merged: boolean, protectedLiveIds?: Iterable<unknown>, nowMs: number }} opts
 * @returns {string[]}
 */
function allStaleFromTimes(times, opts) {
  const nowMs = Number(opts?.nowMs);
  if (!Number.isFinite(nowMs)) return [];
  /** @type {string[]} */
  const guard = [];
  for (const id of opts?.protectedLiveIds || []) {
    const s = String(id == null ? '' : id).trim().toLowerCase();
    if (s) guard.push(s);
  }
  /** @type {{ key: string, at: number }[]} */
  const stale = [];
  for (const [k, at] of times) {
    const visible = ytVisibleDerivedKey(k, Boolean(opts?.merged));
    const rule = visible ? ruleFor(visible) : null;
    if (!visible || !rule) continue;
    const rest = visible.slice(rule.prefix.length).toLowerCase();
    if (!rest) continue;
    if (guard.some((id) => rest === id || rest.endsWith(`/${id}`))) continue;
    const age = ageMsOf(at, nowMs);
    if (age == null || age >= rule.ttlMs) stale.push({ key: k, at });
  }
  stale.sort((a, b) => a.at - b.at);
  return stale.map((s) => s.key);
}

/**
 * 消してよい保存場所のキー(古い順・最大 maxPerPass 件)。今見ている配信のキーは返さない。
 * @param {Record<string, unknown>|null|undefined} bag 保存場所のキー → 値
 * @param {{ merged: boolean, protectedLiveIds?: Iterable<unknown>, nowMs: number, maxPerPass?: number }} opts
 * @returns {string[]}
 */
export function staleYtDerivedCacheKeys(bag, opts) {
  if (!bag || typeof bag !== 'object') return [];
  /** @type {Map<string, number>} */
  const times = new Map();
  for (const k of Object.keys(bag)) {
    const at = ytDerivedCacheTimeOf(k, /** @type {any} */ (bag)[k], Boolean(opts?.merged));
    if (at != null) times.set(k, at);
  }
  return staleFromTimes(times, opts);
}

/**
 * 値を読むキーを選ぶ(最大 max 件)。getKeys の並びは API が約束していないので名前順に並べ直し、
 *   after(前の回に読んだ最後のキー)の次から読む(末尾まで来たら先頭へ回る)。after が無い(裏方が起き直した)ときは
 *   時刻で決まる位置から読む(毎回先頭からだと、前の方に新しいキーが max 件以上あるだけで後ろを読まない)。
 * @param {string[]} keys 規則表に当たる保存場所のキー
 * @param {{ after?: unknown, nowMs: number, max?: number }} opts
 * @returns {{ keys: string[], last: string|null }} last = 次の回の after(全部読めたら null)
 */
export function ytDerivedCacheReadWindow(keys, opts) {
  const max = Number.isFinite(opts?.max) && Number(opts?.max) > 0 ? Math.floor(Number(opts?.max)) : YT_DERIVED_CACHE_READ_MAX_PER_PASS;
  const sorted = [...new Set(keys)].sort();
  const n = sorted.length;
  if (n <= max) return { keys: sorted, last: null };
  const after = typeof opts?.after === 'string' ? opts.after : '';
  let start = 0;
  if (after) {
    start = sorted.findIndex((k) => k > after);
    if (start < 0) start = 0;
  } else {
    const sec = Math.floor(Number(opts?.nowMs) / 1000);
    start = Number.isFinite(sec) ? ((sec % n) + n) % n : 0;
  }
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < max; i += 1) out.push(sorted[(start + i) % n]);
  return { keys: out, last: out[out.length - 1] };
}

/**
 * 掃除を1回行う。キー名だけを先に取り(getKeys)、規則表に当たる値を小分けに読む(最大 YT_DERIVED_CACHE_READ_MAX_PER_PASS 件・
 *   ytDerivedCacheReadWindow の続きから)。値は時刻を取り出したら手放す(鏡は1つ最大 512KB)。
 *   sweep(呼び出し側が持ち回る入れ物)の after に「次の回はここの次から」を書く。消す上限で古いキーが残ったら進めない。
 * @param {{ getKeys?: () => Promise<string[]>, get: (k: string[]) => Promise<Record<string, unknown>>, remove: (k: string[]) => Promise<void> }} local
 * @param {{ merged: boolean, protectedLiveIds?: Iterable<unknown>, nowMs: number, sweep?: { after?: string|null } }} opts
 * @returns {Promise<string[]>} 消したキー
 */
export async function pruneYtDerivedCaches(local, opts) {
  if (!local || typeof local.get !== 'function' || typeof local.remove !== 'function') return [];
  if (typeof local.getKeys !== 'function') return [];
  const merged = Boolean(opts?.merged);
  const nowMs = Number(opts?.nowMs);
  const sweep = opts?.sweep && typeof opts.sweep === 'object' ? opts.sweep : null;
  const win = ytDerivedCacheReadWindow(pickYtDerivedCacheKeys(await local.getKeys(), merged), { after: sweep?.after, nowMs });
  const keys = win.keys;
  if (!keys.length) return [];
  /** @type {Map<string, number>} */
  const times = new Map();
  for (let i = 0; i < keys.length; i += YT_DERIVED_CACHE_READ_CHUNK) {
    const part = keys.slice(i, i + YT_DERIVED_CACHE_READ_CHUNK);
    const got = (await local.get(part)) || {};
    for (const k of part) {
      if (!Object.prototype.hasOwnProperty.call(got, k)) continue; // 読む間に消えた
      const at = ytDerivedCacheTimeOf(k, got[k], merged);
      if (at != null) times.set(k, at);
    }
  }
  const all = allStaleFromTimes(times, { merged, protectedLiveIds: opts?.protectedLiveIds, nowMs });
  const stale = all.slice(0, DERIVED_CACHE_PRUNE_MAX_PER_PASS);
  if (stale.length) await local.remove(stale);
  if (sweep && all.length <= stale.length) sweep.after = win.last;
  return stale;
}
