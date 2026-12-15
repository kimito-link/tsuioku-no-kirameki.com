/**
 * 配信ごと・ページごとに増える「作り直せる写し・計器」の storage キーを、古くなったら消す(2026-12-15)。
 *
 * ■ なぜ要るか(「100年後も安全」)
 *   次のキーは見た配信の数だけ増えるのに、消す人が居なかった。記録(コメント・ギフト履歴など
 *   ユーザーの持ち物)ではなく、配信中に作り直せる写し・診断の計器なので、古いものは要らない。
 *     - nls_lane_mirror_v2_<lv> / nls_lane_receipt_v1_<lv>: 応援レーンの鏡と受領証
 *       (prunableStorageKeys に「巡回に相乗り」と書かれていたが、実際に消す処理が無かった)
 *     - nls_nicoad_ranking_<lv>: 広告ランキングの写し(同じ役の API 鏡 nls_nicoad_api_ranking_ は 24h で消している)
 *     - nls_iframe_official_dom_<lv>: 公式サイドバーの貢献度の写し(popup の予備)
 *     - nls_mcp_live_snapshot_v1_<lv>: MCP 用の観測スナップショット(最新は別キー nls_mcp_live_latest_v1)
 *     - nls_perf_diag_<lv>: 描画負荷の計器
 *     - nls_dm_tr:<lv>: 取得率の推移(1配信最大250点。中身は7日で切っていたが、キー自体は残っていた)
 *     - nls_diag_gift_panel:<host><path>: 公式ギフト欄の作りの計器(path に配信 ID が入る)
 *
 * ■ 守ること
 *   - 今見ている配信のキーは消さない(キーの末尾が配信 ID のもの)。
 *   - 古さは値の中の時刻で測る(キーごとに項目が違う=下の規則表)。時刻が無い・壊れた値は古い扱い。
 *   - 1回に消す数に上限(古い順)。5秒ごとの定期巡回には載せず、10分に1回だけ別に読む
 *     (計器の値は大きいので、毎回読むと重くなる)。
 *   - 記録(nls_comments_ / ギフト履歴 / 配信者プロフィール / フォロー表 など)は規則表に入れない。
 *
 * @module derivedCachePrune
 */
import { PERF_DIAG_PREFIX } from './perfDiag.js';
import { KEY_DEV_MONITOR_TREND_PREFIX } from './storageKeys.js';
import { ageMsOf } from './timeAuthority.js';

/** 応援レーンの鏡(laneMirrorKey.js laneMirrorKeyFor)のキー接頭辞。 */
export const LANE_MIRROR_V2_PREFIX = 'nls_lane_mirror_v2_';
/** 応援レーンの受領証(laneMirrorKey.js laneReceiptKeyFor)のキー接頭辞。 */
export const LANE_RECEIPT_V1_PREFIX = 'nls_lane_receipt_v1_';
/** 広告ランキングの写し(nicoad ページの読み取り・relay)のキー接頭辞。 */
export const NICOAD_RANKING_SCRAPE_PREFIX = 'nls_nicoad_ranking_';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** @param {unknown} v @returns {number} 正の有限数、それ以外は 0 */
function posNum(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

/** @param {unknown} v @param {string} field @returns {number} */
function fieldTime(v, field) {
  return v && typeof v === 'object' && !Array.isArray(v) ? posNum(/** @type {any} */ (v)[field]) : 0;
}

/**
 * 推移の値(JSON 文字列または配列 [{ t }])から一番新しい点の時刻。
 * @param {unknown} v
 * @returns {number}
 */
export function newestTrendPointAt(v) {
  let arr = v;
  if (typeof v === 'string') {
    try {
      arr = JSON.parse(v);
    } catch {
      return 0;
    }
  }
  if (!Array.isArray(arr)) return 0;
  let best = 0;
  for (const p of arr) {
    const t = fieldTime(p, 't');
    if (t > best) best = t;
  }
  return best;
}

/**
 * @typedef {{ prefix: string, ttlMs: number, timeOf: (v: unknown) => number }} DerivedCachePruneRule
 */

/**
 * 消してよい写し・計器の規則表(正本)。prefix は末尾の区切り('_' / ':')まで。
 * @type {readonly DerivedCachePruneRule[]}
 */
export const DERIVED_CACHE_PRUNE_RULES = Object.freeze([
  { prefix: LANE_MIRROR_V2_PREFIX, ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'capturedAt') },
  { prefix: LANE_RECEIPT_V1_PREFIX, ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'capturedAt') },
  { prefix: NICOAD_RANKING_SCRAPE_PREFIX, ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'capturedAt') },
  { prefix: 'nls_iframe_official_dom_', ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'capturedAt') },
  {
    prefix: 'nls_mcp_live_snapshot_v1_',
    ttlMs: DAY_MS,
    timeOf: (v) => fieldTime(v && typeof v === 'object' ? /** @type {any} */ (v).meta : null, 'exportedAt')
  },
  { prefix: PERF_DIAG_PREFIX, ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'lastPaintAt') },
  // 推移はキーの中で7日より古い点を切っている(devMonitorTrendSession の MAX_AGE_MS)。全部の点が7日より古ければ中身は無い。
  { prefix: KEY_DEV_MONITOR_TREND_PREFIX, ttlMs: 7 * DAY_MS, timeOf: newestTrendPointAt },
  { prefix: 'nls_diag_gift_panel:', ttlMs: DAY_MS, timeOf: (v) => fieldTime(v, 'at') }
]);

/** 1回の掃除で消す最大数(古い順)。溜まった分は次の回以降に回す。 */
export const DERIVED_CACHE_PRUNE_MAX_PER_PASS = 200;

/** 掃除の間隔。5秒ごとの定期巡回より粗くてよい(TTL は 1日〜7日)。 */
export const DERIVED_CACHE_PRUNE_INTERVAL_MS = 10 * 60 * 1000;

/**
 * @param {string} key
 * @returns {DerivedCachePruneRule|null}
 */
function ruleFor(key) {
  for (const r of DERIVED_CACHE_PRUNE_RULES) if (key.startsWith(r.prefix)) return r;
  return null;
}

/**
 * キー名一覧から、規則表に当たるキーだけを返す(重複なし・入力順)。
 * @param {Iterable<unknown>|null|undefined} allKeys
 * @returns {string[]}
 */
export function pickDerivedCacheKeys(allKeys) {
  if (!allKeys) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const raw of allKeys) {
    const k = String(raw == null ? '' : raw);
    if (!k || seen.has(k) || !ruleFor(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

/**
 * 消してよいキー(古い順・最大 maxPerPass 件)。今見ている配信のキーは返さない。
 * @param {Record<string, unknown>|null|undefined} bag chrome.storage.local.get の戻り
 * @param {string|null|undefined} currentLiveId 今見ている配信(保護)
 * @param {number} nowMs
 * @param {number} [maxPerPass]
 * @returns {string[]}
 */
export function staleDerivedCacheKeys(bag, currentLiveId, nowMs, maxPerPass = DERIVED_CACHE_PRUNE_MAX_PER_PASS) {
  if (!bag || typeof bag !== 'object' || !Number.isFinite(nowMs)) return [];
  const cap = Number.isFinite(maxPerPass) && maxPerPass > 0 ? Math.floor(maxPerPass) : DERIVED_CACHE_PRUNE_MAX_PER_PASS;
  const cur = String(currentLiveId || '').trim().toLowerCase();
  /** @type {{ key: string, at: number }[]} */
  const stale = [];
  for (const k of Object.keys(bag)) {
    const rule = ruleFor(k);
    if (!rule) continue;
    const rest = k.slice(rule.prefix.length).toLowerCase();
    if (!rest) continue;
    if (cur && (rest === cur || rest.endsWith(`/${cur}`))) continue;
    let at = 0;
    try {
      at = rule.timeOf(/** @type {any} */ (bag)[k]);
    } catch {
      at = 0;
    }
    const age = ageMsOf(at, nowMs);
    if (age == null || age >= rule.ttlMs) stale.push({ key: k, at });
  }
  stale.sort((a, b) => a.at - b.at);
  return stale.slice(0, cap).map((s) => s.key);
}

/**
 * 前回の掃除からの間隔が空いたか。
 * @param {number} lastAtMs 前回の時刻(まだなら 0)
 * @param {number} nowMs
 * @returns {boolean}
 */
export function shouldRunDerivedCachePrune(lastAtMs, nowMs) {
  if (!Number.isFinite(nowMs)) return false;
  const last = Number.isFinite(lastAtMs) ? lastAtMs : 0;
  return last <= 0 || nowMs - last >= DERIVED_CACHE_PRUNE_INTERVAL_MS || nowMs < last;
}

/**
 * 掃除を1回行う。キー名だけを先に取り(getKeys)、規則表に当たる値だけ読む。
 *   getKeys が無い古い Chrome(130 未満)では何もしない(全件読み get(null) は重いので増やさない=storageFullReadCensus)。
 * @param {{ getKeys?: () => Promise<string[]>, get: (k: string[]) => Promise<Record<string, unknown>>, remove: (k: string[]) => Promise<void> }} local
 * @param {string|null|undefined} currentLiveId
 * @param {number} nowMs
 * @returns {Promise<string[]>} 消したキー
 */
export async function pruneDerivedCaches(local, currentLiveId, nowMs) {
  if (!local || typeof local.get !== 'function' || typeof local.remove !== 'function') return [];
  if (typeof local.getKeys !== 'function') return [];
  const keys = pickDerivedCacheKeys(await local.getKeys());
  if (!keys.length) return [];
  const bag = (await local.get(keys)) || {};
  const stale = staleDerivedCacheKeys(bag, currentLiveId, nowMs);
  if (stale.length) await local.remove(stale);
  return stale;
}
