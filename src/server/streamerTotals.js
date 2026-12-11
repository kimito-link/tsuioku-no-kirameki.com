// @ts-nocheck
/**
 * 配信者ごとの応援者ランキング(ニコ生・ギフト/広告/コメント)の足し算。純関数だけ(I/O は api/live-ranking.js)。
 *
 * ■ 何を数えるか
 *   総合ランキング(supporterTotals.js)が今回足した分(deltas)を、その配信の配信者ごとにも足す。
 *   ★増えた分の計算は総合と同じものを使う(2回数えない仕組みを2つ作らない)。
 *   なので数える範囲も総合と同じ: /live/ の一覧に載った配信だけ・ギフトと広告は公開上位10人・184 は数えない。
 *
 * ■ 配信 → 配信者
 *   コメントの集計は前の回の配信も続けて数えるので、今回の一覧に無い配信の増分も来る。
 *   そのため「配信 → 配信者」を lvMap として控えておく(SEEN_KEEP_MS で捨てる)。
 *   控えに無い配信の増分は、配信者が分からないので足さない。
 *
 * ■ 置き場の形(Upstash のハッシュ1本。field ごとに JSON)
 *   lvmap:  { [lv]: [streamerId, at] }
 *   index:  { [streamerId]: [name, at, icon] }   最近見た順に STREAMER_KEEP 人まで
 *   s:<id>: { name, icon, since, at, names: { [uid]: name }, b: { [kind]: { [period]: { key, r: { [uid]: value } } } } }
 *   ★名前は表ごとに持たず names に1回だけ(9つの表で同じ人の名前を9回持たない)。
 */

import { TOTAL_KINDS, TOTAL_PERIODS, SEEN_KEEP_MS, TOTAL_TOP_N, periodKeys } from './supporterTotals.js';

/** 1人の配信者の1つの表に持つ人数の上限。下位から落とす。 */
export const STREAMER_ROW_CAP = 100;
/** 覚えておく配信者の数。最近見ていない配信者から落とす(表も消す)。 */
export const STREAMER_KEEP = 1000;
/** 一覧で返す配信者の数。 */
export const STREAMER_LIST_N = 200;

const UID_RE = /^[1-9]\d{0,17}$/;
const LV_RE = /^lv\d{6,15}$/;
const NAME_MAX = 80;

function cleanName(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

function httpsUrlOrEmpty(v) {
  const s = String(v || '');
  return /^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 300 ? s : '';
}

function countOf(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 今回の一覧から「配信 → 配信者」を控えに足し、古い控えを捨てる。
 * @param {any} prev 前回の lvmap
 * @param {any[]} lives collect() の lives
 * @param {number} nowMs
 * @returns {Record<string, [string, number]>}
 */
export function mergeLvMap(prev, lives, nowMs) {
  const out = {};
  for (const [lv, e] of Object.entries(prev && typeof prev === 'object' ? prev : {})) {
    if (!LV_RE.test(lv) || !Array.isArray(e) || !UID_RE.test(String(e[0]))) continue;
    const at = Number(e[1]) || 0;
    if (nowMs - at < SEEN_KEEP_MS) out[lv] = [String(e[0]), at];
  }
  for (const l of Array.isArray(lives) ? lives : []) {
    const lv = String((l && l.liveId) || '').toLowerCase();
    const id = String((l && l.streamer && l.streamer.id) || '');
    if (LV_RE.test(lv) && UID_RE.test(id)) out[lv] = [id, nowMs];
  }
  return out;
}

/**
 * 今回の一覧に出た配信者の名前とアイコン。
 * @param {any[]} lives
 * @returns {Record<string, { name: string, icon: string }>}
 */
export function streamerMetaFromLives(lives) {
  const out = {};
  for (const l of Array.isArray(lives) ? lives : []) {
    const s = l && l.streamer;
    const id = String((s && s.id) || '');
    if (!UID_RE.test(id)) continue;
    out[id] = { name: cleanName(s.name), icon: httpsUrlOrEmpty(s.icon150 || s.icon50) };
  }
  return out;
}

/**
 * 増分を配信者ごとに分ける。
 * @param {Record<string, Record<string, Record<string, [number, string]>>>} deltas applyTotals の deltas
 * @param {Record<string, [string, number]>} lvMap
 * @returns {Record<string, Record<string, Record<string, [number, string]>>>} 配信者 → 種類 → 人 → [量, 名前]
 */
export function deltasByStreamer(deltas, lvMap) {
  const out = {};
  for (const kind of TOTAL_KINDS) {
    for (const [lv, byUid] of Object.entries((deltas && deltas[kind]) || {})) {
      const m = lvMap[lv];
      if (!m) continue;
      const sid = m[0];
      const k = ((out[sid] || (out[sid] = {}))[kind] || (out[sid][kind] = {}));
      for (const [uid, [d, name]] of Object.entries(byUid)) {
        // ★配信者本人は自分の応援者に入れない(自分の枠で自分にギフトしても応援者ではない)。
        if (uid === sid || !(d > 0)) continue;
        const prev = k[uid];
        k[uid] = [(prev ? prev[0] : 0) + d, name || (prev ? prev[1] : '')];
      }
    }
  }
  return out;
}

function capTable(r) {
  const ids = Object.keys(r);
  if (ids.length <= STREAMER_ROW_CAP) return r;
  ids.sort((a, b) => (Number(r[b]) || 0) - (Number(r[a]) || 0) || (a < b ? -1 : 1));
  const out = {};
  for (const id of ids.slice(0, STREAMER_ROW_CAP)) out[id] = r[id];
  return out;
}

/** 期間が変わった表は空から。形が壊れていたら作り直す。 */
function rollRecordBoards(b, keys) {
  const out = {};
  for (const kind of TOTAL_KINDS) {
    const src = b && b[kind] && typeof b[kind] === 'object' ? b[kind] : {};
    out[kind] = {};
    for (const p of TOTAL_PERIODS) {
      const cur = src[p];
      out[kind][p] = cur && cur.key === keys[p] && cur.r && typeof cur.r === 'object'
        ? { key: keys[p], r: { ...cur.r } }
        : { key: keys[p], r: {} };
    }
  }
  return out;
}

/**
 * 1人の配信者の記録へ増分を足す。
 * @param {any} record 前回の s:<id>(無ければ null)
 * @param {Record<string, Record<string, [number, string]>>} add 種類 → 人 → [量, 名前]
 * @param {{ name?: string, icon?: string }|undefined} meta 今回の一覧に出ていれば名前とアイコン
 * @param {number} nowMs
 */
export function applyStreamerRecord(record, add, meta, nowMs) {
  const rec = record && typeof record === 'object' ? record : {};
  const keys = periodKeys(nowMs);
  const b = rollRecordBoards(rec.b, keys);
  const names = rec.names && typeof rec.names === 'object' ? { ...rec.names } : {};
  for (const kind of TOTAL_KINDS) {
    for (const [uid, [d, name]] of Object.entries((add && add[kind]) || {})) {
      if (!UID_RE.test(uid) || !(d > 0)) continue;
      for (const p of TOTAL_PERIODS) b[kind][p].r[uid] = (Number(b[kind][p].r[uid]) || 0) + d;
      const nm = cleanName(name);
      if (nm) names[uid] = nm;
    }
  }
  const used = new Set();
  for (const kind of TOTAL_KINDS) {
    for (const p of TOTAL_PERIODS) {
      b[kind][p].r = capTable(b[kind][p].r);
      for (const uid of Object.keys(b[kind][p].r)) used.add(uid);
    }
  }
  const keptNames = {};
  for (const uid of used) if (names[uid]) keptNames[uid] = names[uid];
  return {
    name: cleanName((meta && meta.name) || rec.name),
    icon: httpsUrlOrEmpty((meta && meta.icon) || rec.icon),
    since: Number(rec.since) > 0 ? Number(rec.since) : nowMs,
    at: nowMs,
    names: keptNames,
    b
  };
}

/**
 * 配信者の一覧を更新する。最近見ていない配信者から STREAMER_KEEP 人を超えた分を落とす。
 * @param {any} prev 前回の index
 * @param {Record<string, { name: string, icon: string }>} touched 今回足した(か一覧に出た)配信者
 * @param {number} nowMs
 * @returns {{ index: Record<string, [string, number, string]>, evicted: string[] }}
 */
export function nextStreamerIndex(prev, touched, nowMs) {
  const all = {};
  for (const [id, e] of Object.entries(prev && typeof prev === 'object' ? prev : {})) {
    if (UID_RE.test(id) && Array.isArray(e)) all[id] = [cleanName(e[0]), Number(e[1]) || 0, httpsUrlOrEmpty(e[2])];
  }
  for (const [id, m] of Object.entries(touched || {})) {
    if (!UID_RE.test(id)) continue;
    const old = all[id];
    all[id] = [cleanName(m && m.name) || (old ? old[0] : ''), nowMs, httpsUrlOrEmpty(m && m.icon) || (old ? old[2] : '')];
  }
  const ids = Object.keys(all).sort((a, b) => all[b][1] - all[a][1] || (a < b ? -1 : 1));
  const index = {};
  for (const id of ids.slice(0, STREAMER_KEEP)) index[id] = all[id];
  return { index, evicted: ids.slice(STREAMER_KEEP) };
}

/**
 * 画面に返す形(種類 → 期間 → 上位 N 人)。publicBoards(総合)と同じ形にして画面の部品を共用する。
 * @param {any} record s:<id>
 * @param {number} nowMs
 * @param {number} [limit]
 */
export function publicStreamerBoards(record, nowMs, limit = TOTAL_TOP_N) {
  const keys = periodKeys(nowMs);
  const b = rollRecordBoards(record && record.b, keys);
  const names = (record && record.names) || {};
  const out = {};
  for (const kind of TOTAL_KINDS) {
    out[kind] = {};
    for (const p of TOTAL_PERIODS) {
      const entries = Object.entries(b[kind][p].r)
        .map(([uid, v]) => ({ uid, name: cleanName(names[uid]), value: countOf(v) }))
        .filter((r) => UID_RE.test(r.uid) && r.value > 0)
        .sort((x, y) => y.value - x.value || (x.uid < y.uid ? -1 : 1));
      let rank = 0;
      let last = -1;
      const rows = entries.slice(0, limit).map((r, i) => {
        if (r.value !== last) { rank = i + 1; last = r.value; }
        return { rank, ...r };
      });
      out[kind][p] = { key: keys[p], people: entries.length, rows };
    }
  }
  return out;
}

/**
 * 画面に返す配信者の一覧(最近見た順)。
 * @param {any} index
 * @param {number} [limit]
 * @returns {{ id: string, name: string, at: number, icon: string }[]}
 */
export function publicStreamerList(index, limit = STREAMER_LIST_N) {
  return Object.entries(index && typeof index === 'object' ? index : {})
    .filter(([id, e]) => UID_RE.test(id) && Array.isArray(e))
    .map(([id, e]) => ({ id, name: cleanName(e[0]), at: Number(e[1]) || 0, icon: httpsUrlOrEmpty(e[2]) }))
    .sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
