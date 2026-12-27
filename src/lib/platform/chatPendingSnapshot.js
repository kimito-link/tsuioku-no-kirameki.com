/**
 * 【層】L0 判定層(I/O禁止・時計は呼び出し側が渡す)
 * 【この箱に入るもの】記録係(裏方)が「書けた」と返していないコメントを、タブの sessionStorage に置く形に整える・読み戻すときに確かめる
 * 【この箱に入らないもの】sessionStorage そのものを読む・書く(extension-youtube/src/chatPendingSession.js)
 * 【書けるstorageキー】なし(キーの名前だけここで決める)
 *
 * chatPendingSnapshot.js — 拡張が入れ替わってから配信タブが読み込み直されるまでの数秒に届いたコメントは、
 *   画面の側の控え(chatItemsResend.js)にしか無く、読み込み直すと消えた。Twitch・Kick・TikTok・SHOWROOM・ツイキャス・
 *   ふわっち・ミクチャ・ABEMA は読み込み直しても前のコメントを流し直さないので、その数秒が記録から抜けた。
 *   控えをタブの sessionStorage(同じタブ・同じサイトの間だけ残る)に置き、読み込み直した後に同じ配信の束の先頭に足して送る。
 *   同じコメントは記録の鍵(配信+id)で二重にならないので、書きかけの控えを送り直しても行は増えない。
 */

import { CHAT_RESEND_MAX_ROWS } from './chatItemsResend.js';

/** sessionStorage のキーの頭(後ろに配信キーが付く) */
export const CHAT_PENDING_KEY_PREFIX = 'tsuioku_chat_pending_v1:';

/** タブに置く行の上限(このタブで持つ配信の合計)。画面の控えと同じ数にする(少ないと、書けない間に溜まった分が読み込み直しで消える) */
export const CHAT_PENDING_MAX_ROWS = CHAT_RESEND_MAX_ROWS;

/** タブに置く文字数の上限(合計)。サイトの枠は約500万字で、サイト自身も使う。置けなければ次の小さい上限で置き直す */
export const CHAT_PENDING_CHAR_LIMITS = Object.freeze([3_500_000, 1_000_000, 250_000]);

/** これより前に受け取った行は読み戻さない(読み込み直しの数秒を埋めるためのもの) */
export const CHAT_PENDING_MAX_AGE_MS = 30 * 60 * 1000;

/** @param {string} streamKey */
export function chatPendingStorageKey(streamKey) {
  return CHAT_PENDING_KEY_PREFIX + String(streamKey || '');
}

/** @param {unknown} row */
const rowAt = (row) => Number(/** @type {any} */ (row)?.seenAt) || 0;

/** @param {unknown} row @param {number} now @param {number} maxAgeMs */
const isFresh = (row, now, maxAgeMs) => {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const at = rowAt(row);
  return at > 0 && at <= now + 60_000 && now - at <= maxAgeMs;
};

/**
 * 配信ごとの控えを、上限に収まる sessionStorage の値に整える。新しい行を優先して残し、配信の中の並びは変えない。
 * @param {Array<{ key: string, rows: any[] }>} streams
 * @param {number} now
 * @param {{ maxRows?: number, maxChars?: number, maxAgeMs?: number }} [opts]
 * @returns {Map<string, string>} 配信キー → 置く値(行が残らない配信は入らない)
 */
export function buildChatPendingValues(streams, now, opts = {}) {
  const maxRows = Number(opts.maxRows) > 0 ? Number(opts.maxRows) : CHAT_PENDING_MAX_ROWS;
  const maxChars = Number(opts.maxChars) > 0 ? Number(opts.maxChars) : CHAT_PENDING_CHAR_LIMITS[0];
  const maxAgeMs = Number(opts.maxAgeMs) > 0 ? Number(opts.maxAgeMs) : CHAT_PENDING_MAX_AGE_MS;
  /** @type {Array<{ key: string, row: any, i: number, json: string }>} */
  const all = [];
  for (const s of streams || []) {
    const key = String(s?.key || '');
    if (!key || !Array.isArray(s.rows)) continue;
    s.rows.forEach((row, i) => {
      if (!isFresh(row, now, maxAgeMs)) return;
      let json = '';
      try {
        json = JSON.stringify(row);
      } catch {
        return;
      }
      if (json) all.push({ key, row, i, json });
    });
  }
  // 新しい順に、行数と文字数の上限まで残す
  const newestFirst = all.slice().sort((a, b) => rowAt(b.row) - rowAt(a.row) || b.i - a.i); // 同じ束の行は時刻が同じ
  /** @type {Set<typeof all[number]>} */
  const kept = new Set();
  let chars = 0;
  for (const r of newestFirst) {
    if (kept.size >= maxRows) break;
    const cost = r.json.length + 1;
    if (chars + cost > maxChars) break;
    chars += cost;
    kept.add(r);
  }
  /** @type {Map<string, string[]>} 配信キー → 行の JSON(配信の中の並びのまま) */
  const byKey = new Map();
  for (const r of all) {
    if (!kept.has(r)) continue;
    const list = byKey.get(r.key) || [];
    list.push(r.json);
    byKey.set(r.key, list);
  }
  /** @type {Map<string, string>} */
  const out = new Map();
  // 行は上で JSON にしたものをそのまま並べる(同じ行を2回 JSON にしない)
  for (const [key, jsons] of byKey) out.set(key, `{"v":1,"key":${JSON.stringify(key)},"savedAt":${Number(now) || 0},"rows":[${jsons.join(',')}]}`);
  return out;
}

/**
 * sessionStorage から読んだ値を確かめて、その配信の行だけを返す。壊れている・別の配信の値・古すぎる行は捨てる。
 * @param {unknown} raw
 * @param {string} streamKey
 * @param {number} now
 * @param {{ maxRows?: number, maxAgeMs?: number }} [opts]
 * @returns {any[]}
 */
export function parseChatPendingValue(raw, streamKey, now, opts = {}) {
  if (typeof raw !== 'string' || !raw) return [];
  const maxRows = Number(opts.maxRows) > 0 ? Number(opts.maxRows) : CHAT_PENDING_MAX_ROWS;
  const maxAgeMs = Number(opts.maxAgeMs) > 0 ? Number(opts.maxAgeMs) : CHAT_PENDING_MAX_AGE_MS;
  /** @type {any} */
  let v = null;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!v || typeof v !== 'object' || v.v !== 1 || String(v.key || '') !== String(streamKey || '') || !streamKey) return [];
  if (!Array.isArray(v.rows)) return [];
  const rows = v.rows.filter((/** @type {unknown} */ row) => isFresh(row, now, maxAgeMs) && /** @type {any} */ (row).id != null);
  return rows.length > maxRows ? rows.slice(rows.length - maxRows) : rows;
}

/**
 * 値が古すぎる・壊れているか(読み込んだときに片付ける)
 * @param {unknown} raw
 * @param {number} now
 * @param {number} [maxAgeMs]
 */
export function isChatPendingValueStale(raw, now, maxAgeMs = CHAT_PENDING_MAX_AGE_MS) {
  if (typeof raw !== 'string' || !raw) return true;
  try {
    const v = JSON.parse(raw);
    const at = Number(v?.savedAt) || 0;
    return !(v && v.v === 1 && Array.isArray(v.rows) && at > 0 && now - at <= maxAgeMs);
  } catch {
    return true;
  }
}
