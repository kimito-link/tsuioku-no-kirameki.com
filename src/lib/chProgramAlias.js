/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】チャンネル放送(ch…)→ 今の番組(lv…)の対応表(nls_ch_program_alias_v1)を作る・足す・掃除する純関数
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(書くのは content-entry.js)
 * 【書けるstorageキー】なし(値の形だけ決める。キーは storageKeys.js の KEY_CH_PROGRAM_ALIAS)
 * 【正本宣言】対応表の大きさの上限・書き直しの間隔はこのファイルのみ。「今も使えるか」は broadcastUrl.js の isFreshChProgramAlias
 *
 * なぜ要るか(2026-12-14):
 *   `watch/ch…` は毎回そのチャンネルの【今の】番組を出すので、同じ ch… が毎週別の番組(lv…)を指す。
 *   拡張は ch のタブで ch… を保存キーに使うため、来週のコメント #1〜#N が先週の #1〜#N と「同じ」とみなされて落ちる。
 *   直すには「ch… の今の番組は lv…」を全部の読み手が同じ答えで引ける必要がある。ここはその対応表の形と掃除だけを持つ。
 *
 * 値の形: `{ [ch]: { lv, beginAtMs, at } }`
 *   ch        小文字の `ch\d+`
 *   lv        小文字の `lv\d+`(socialGroup が同じチャンネルと確かめた番組だけ。決めるのは embeddedDataExtract.js の pickApiProgramLvForBroadcastId)
 *   beginAtMs 番組の開始(ミリ秒)。分からなければ null
 *   at        書いた時刻(ミリ秒)
 *
 * 大きさ: 新しい CH_PROGRAM_ALIAS_MAX_CHANNELS(32)チャンネルだけ・at が CH_PROGRAM_ALIAS_PRUNE_MS(3 日)以内のものだけ残す。
 *   1 キーの中で自分で掃除する(書くたびに掃除)ので、配信ごとキー向けの定期巡回(prunableStorageKeys.js)には載せない。
 */
import { isBroadcastId } from './broadcastUrl.js';

/** 残すチャンネルの数の上限(at の新しい順)。 */
export const CH_PROGRAM_ALIAS_MAX_CHANNELS = 32;
/** これより古い対応は掃除する(読む側の「今も使える」は 12 時間なので、3 日あれば十分すぎる)。 */
export const CH_PROGRAM_ALIAS_PRUNE_MS = 3 * 24 * 60 * 60 * 1000;
/** 同じ番組でも、前に書いてからこれだけ経ったら書き直す(読む側の 12 時間の期限が長時間放送の途中で切れないように)。 */
export const CH_PROGRAM_ALIAS_REWRITE_MS = 6 * 60 * 60 * 1000;

/**
 * @param {unknown} v
 * @returns {string} 小文字の ch…。違えば空文字。
 */
function normCh(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return isBroadcastId(s) && s.startsWith('ch') ? s : '';
}

/**
 * @param {unknown} v
 * @returns {string} 小文字の lv…。違えば空文字。
 */
function normLv(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return isBroadcastId(s) && !s.startsWith('ch') ? s : '';
}

/**
 * 対応 1 件を作る。lv が番組 ID でなければ null。
 * @param {{ lv?: unknown, beginAtMs?: unknown, nowMs?: unknown }} p
 * @returns {{ lv: string, beginAtMs: number | null, at: number } | null}
 */
export function buildChProgramAliasEntry(p) {
  const lv = normLv(p?.lv);
  const at = p?.nowMs;
  if (!lv || typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return null;
  const b = p?.beginAtMs;
  const beginAtMs = typeof b === 'number' && Number.isFinite(b) && b > 0 ? b : null;
  return { lv, beginAtMs, at };
}

/**
 * 対応表を掃除する(新しい値を返す・入力は変えない)。
 * 壊れた行・ch でないキー・3 日より古い行・未来すぎる行を落とし、at の新しい 32 チャンネルだけ残す。
 * @param {unknown} bag
 * @param {number} nowMs
 * @returns {Record<string, { lv: string, beginAtMs: number | null, at: number }>}
 */
export function pruneChProgramAliasBag(bag, nowMs) {
  /** @type {Array<[string, { lv: string, beginAtMs: number | null, at: number }]>} */
  const rows = [];
  if (bag && typeof bag === 'object' && !Array.isArray(bag) && Number.isFinite(nowMs)) {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (bag))) {
      const ch = normCh(k);
      if (!ch || ch !== k) continue;
      if (!v || typeof v !== 'object') continue;
      const e = /** @type {{ lv?: unknown, beginAtMs?: unknown, at?: unknown }} */ (v);
      const entry = buildChProgramAliasEntry({ lv: e.lv, beginAtMs: e.beginAtMs, nowMs: e.at });
      if (!entry) continue;
      if (nowMs - entry.at > CH_PROGRAM_ALIAS_PRUNE_MS) continue;
      if (entry.at - nowMs > CH_PROGRAM_ALIAS_PRUNE_MS) continue;
      rows.push([ch, entry]);
    }
  }
  rows.sort((a, b) => b[1].at - a[1].at);
  /** @type {Record<string, { lv: string, beginAtMs: number | null, at: number }>} */
  const out = {};
  for (const [ch, entry] of rows.slice(0, CH_PROGRAM_ALIAS_MAX_CHANNELS)) out[ch] = entry;
  return out;
}

/**
 * 対応表に 1 件足して(同じ ch は置き換え)掃除した新しい値を返す。ch / lv が不正なら掃除だけ。
 * @param {unknown} bag 今の値(`nls_ch_program_alias_v1`)
 * @param {unknown} ch
 * @param {{ lv?: unknown, beginAtMs?: unknown }} program
 * @param {number} nowMs
 * @returns {Record<string, { lv: string, beginAtMs: number | null, at: number }>}
 */
export function mergeChProgramAlias(bag, ch, program, nowMs) {
  const base = bag && typeof bag === 'object' && !Array.isArray(bag) ? { .../** @type {object} */ (bag) } : {};
  const c = normCh(ch);
  const entry = buildChProgramAliasEntry({ lv: program?.lv, beginAtMs: program?.beginAtMs, nowMs });
  if (c && entry) /** @type {Record<string, unknown>} */ (base)[c] = entry;
  return pruneChProgramAliasBag(base, nowMs);
}

/**
 * content が対応を書くべきか(毎回の見回りで書かない)。
 * 番組(`ch|lv`)が前に書いたものと違うとき・同じ番組でも前に書いてから 6 時間経ったときだけ true。
 * @param {{ ch?: unknown, lv?: unknown, lastWrittenFor?: unknown, lastWrittenAt?: unknown, nowMs?: unknown }} p
 * @returns {boolean}
 */
export function shouldWriteChProgramAlias(p) {
  const ch = normCh(p?.ch);
  const lv = normLv(p?.lv);
  const now = p?.nowMs;
  if (!ch || !lv || typeof now !== 'number' || !Number.isFinite(now)) return false;
  if (String(p?.lastWrittenFor ?? '') !== `${ch}|${lv}`) return true;
  const last = p?.lastWrittenAt;
  if (typeof last !== 'number' || !Number.isFinite(last)) return true;
  return now - last >= CH_PROGRAM_ALIAS_REWRITE_MS;
}
