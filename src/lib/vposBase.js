/**
 * ニコ生の vpos（1/100 秒）を実時刻に直す決まりの置き場（1か所）。
 *
 * vpos は「番組の vposBaseTime からの経過」。配信開始（beginTime）からではない。
 *   公式番組では vposBaseTime が開場の時刻で、開始より前になる。実測（docs/handoff/
 *   timeshift-sidepanel-symptoms-MAP.md §1.1・lv342383970）: beginTime=1695034800・
 *   vposBaseTime=1695034200（600 秒前）。beginTime に足すと、その番組のコメントは全部10分遅れる。
 *   ほかのクライアントも vposBaseTime を基準にしている（n-air-app の getVposFromDate、
 *   kiririn-plugins の toComment、NNDD-RE の LiveChatConverter）。
 *
 * 基準の選び方: 埋め込みデータの program.vposBaseTime → 無ければ従来どおり配信開始。
 *
 * @module vposBase
 */

import { pickProgramBeginAt } from './embeddedDataExtract.js';
import { toEpochMs } from './timeAuthority.js';

/** vpos の単位（センチ秒）をミリ秒へ。 */
export const VPOS_CENTISECONDS_TO_MS = 10;

/** @param {unknown} x @returns {number|null} */
function finiteOrNull(x) {
  if (x == null || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

/** Unix 秒・epoch ms・ISO 文字列 → epoch ms。読めなければ null。 @param {unknown} c */
function toMs(c) {
  if (typeof c === 'string' && c.length >= 10 && !/^\d+$/.test(c)) {
    const t = new Date(c).getTime();
    return Number.isFinite(t) && t > 0 ? t : null;
  }
  const n = finiteOrNull(c);
  if (n == null || !(n > 0)) return null;
  return n < 1e12 ? n * 1000 : n;
}

/**
 * 基準 + vpos × 10ms。基準が無い・vpos が無い/負なら null。
 * @param {unknown} vpos 1/100 秒
 * @param {unknown} baseMs vpos の基準（epoch ms）
 * @returns {number|null}
 */
export function vposToWallMs(vpos, baseMs) {
  const base = finiteOrNull(baseMs);
  const v = finiteOrNull(vpos);
  if (base == null || !(base > 0) || v == null || v < 0) return null;
  return Math.round(base + v * VPOS_CENTISECONDS_TO_MS);
}

/**
 * 埋め込みデータから vpos の基準だけを読む（配信開始には落ちない）。
 * @param {Record<string, any> | null | undefined} props
 * @returns {number|null} epoch ms
 */
export function pickEmbeddedVposBaseAt(props) {
  if (!props || typeof props !== 'object') return null;
  const candidates = [
    props?.program?.vposBaseTime,
    props?.program?.vposBaseAt,
    props?.pageContents?.watchInformation?.program?.vposBaseTime
  ];
  for (const c of candidates) {
    const t = toMs(c);
    if (t != null) return t;
  }
  return null;
}

/**
 * vpos の基準: vposBaseTime → 無ければ配信開始（pickProgramBeginAt）。
 * @param {Record<string, any> | null | undefined} props
 * @returns {number|null} epoch ms
 */
export function pickVposBaseAt(props) {
  return pickEmbeddedVposBaseAt(props) ?? (props ? pickProgramBeginAt(props) : null);
}

/**
 * 手元の値から vpos の基準を決める: vpos の基準 → 配信開始 → null。
 * @param {unknown} vposBaseAtMs
 * @param {unknown} programBeginAtMs
 * @returns {number|null}
 */
export function resolveVposBaseMs(vposBaseAtMs, programBeginAtMs) {
  const v = finiteOrNull(vposBaseAtMs);
  if (v != null && v > 0) return v;
  const b = finiteOrNull(programBeginAtMs);
  if (b != null && b > 0) return b;
  return null;
}

/**
 * vpos → 「配信開始から何ミリ秒」。画面の「配信開始から N 分」・時間帯の区切りはこれで数える
 * (配信開始からの経過 = 記録時刻 − beginTime の画面と同じ原点)。
 *   vpos は vposBaseTime から数えるので、配信開始との差(vposBase − begin。公式番組は −600 秒など)を足す。
 *   開始前(開場中)の書き込みは 0 に寄せる。どちらかの基準が分からなければ今までどおり vpos × 10ms。
 *   vpos が無い・負なら null。二つの vpos の差・並べ替えだけなら、この関数は要らない。
 * @param {unknown} vpos 1/100 秒
 * @param {unknown} vposBaseMs vpos の基準(epoch ms・program.vposBaseTime)
 * @param {unknown} beginMs 配信開始(epoch ms・program.beginTime)
 * @returns {number|null}
 */
export function vposToElapsedSinceBeginMs(vpos, vposBaseMs, beginMs) {
  const v = finiteOrNull(vpos);
  if (v == null || v < 0) return null;
  const raw = v * VPOS_CENTISECONDS_TO_MS;
  const base = finiteOrNull(vposBaseMs);
  const begin = finiteOrNull(beginMs);
  if (base == null || !(base > 0) || begin == null || !(begin > 0)) return Math.floor(raw);
  return Math.max(0, Math.floor(raw + base - begin));
}

/**
 * その番組の視聴スナップショットが持つ vpos の基準。番組が違う・無い → null。
 * @param {unknown} snapshot
 * @param {unknown} liveId
 * @returns {number|null} epoch ms
 */
export function vposBaseMsFromSnapshot(snapshot, liveId) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const snap = /** @type {Record<string, any>} */ (snapshot);
  const lid = String(liveId ?? '').trim().toLowerCase();
  if (!lid || String(snap.liveId ?? '').trim().toLowerCase() !== lid) return null;
  const base = finiteOrNull(snap.vposBaseAtMs) ?? finiteOrNull(snap.nicoTimeshift?.vposBaseAtMs);
  return base != null && base > 0 ? base : null;
}

/**
 * 保存済みの行のうち「vpos を配信開始(beginTime)に足して時刻にした」と分かる行だけ、読むときに vposBaseTime 基準へ直す。
 *   #1506 より前は全部の経路が配信開始に足していた(公式番組は開場ぶん=実測 600 秒遅い)。今も vposBaseTime が
 *   読めなかったときは配信開始に落ちる(resolveVposBaseMs)。保存した行は書き換えない(読むときだけ・純関数)。
 * 見分け方: 行の時刻 === 配信開始 + vpos×10ms(昔と同じ式でぴったり)。vposBaseTime で出した行は基準が違うので合わない
 *   =二重に直さない(直した後も合わない)。基準が配信開始と同じ番組(ユーザー番組など)は何もしない。
 *   番組の開始と vposBaseTime は、その番組の視聴スナップショット(nls_watch_snapshot_<lv>)の値。番組が違う・無い → 直さない。
 * @param {unknown} snapshot
 * @param {unknown} liveId
 * @returns {{ vposBaseMs: number, beginMsList: number[], key: string } | null}
 */
export function beginBasedVposFixFromSnapshot(snapshot, liveId) {
  const vposBaseMs = vposBaseMsFromSnapshot(snapshot, liveId);
  if (vposBaseMs == null) return null;
  const snap = /** @type {Record<string, any>} */ (snapshot);
  const ts = snap.nicoTimeshift && typeof snap.nicoTimeshift === 'object' ? snap.nicoTimeshift : {};
  /** @type {number[]} */
  const beginMsList = [];
  for (const c of [snap.programStartAtMs, snap.startAtMs, ts.beginAtMs]) {
    const b = finiteOrNull(c);
    if (b != null && b > 0 && b !== vposBaseMs && !beginMsList.includes(b)) beginMsList.push(b);
  }
  if (!beginMsList.length) return null;
  return { vposBaseMs, beginMsList, key: `${vposBaseMs}|${beginMsList.join(',')}` };
}

/** 同じ行・同じ基準なら同じ直した行を返す(画面の参照の比べを壊さない)。 @type {WeakMap<object, { key: string, out: object }>} */
const beginBasedFixMemo = new WeakMap();

/**
 * @template T
 * @param {T[]} rows
 * @param {ReturnType<typeof beginBasedVposFixFromSnapshot>} fix
 * @returns {T[]} 直す行が無ければ rows そのもの(入力は書き換えない)
 */
export function correctBeginBasedVposRows(rows, fix) {
  if (!Array.isArray(rows) || !fix) return rows;
  /** @type {T[] | null} */
  let out = null;
  for (let i = 0; i < rows.length; i += 1) {
    const r = /** @type {any} */ (rows[i]);
    if (!r || typeof r !== 'object') continue;
    const v = finiteOrNull(r.vpos);
    const cap = toEpochMs(r.capturedAt); // 行の時刻の読み方は timeAuthority に任せる
    if (v == null || v < 0 || !(cap > 0) || !fix.beginMsList.some((b) => Math.round(b + v * VPOS_CENTISECONDS_TO_MS) === cap)) continue;
    const memo = beginBasedFixMemo.get(r);
    let fixed = memo && memo.key === fix.key ? memo.out : null;
    if (!fixed) {
      fixed = { ...r, capturedAt: vposToWallMs(v, fix.vposBaseMs) };
      beginBasedFixMemo.set(r, { key: fix.key, out: fixed });
    }
    if (!out) out = rows.slice();
    out[i] = /** @type {T} */ (fixed);
  }
  return out || rows;
}

/**
 * 画面・書き出しが読む行に使う入口(その番組のスナップショットで直す)。
 * @template T
 * @param {T[]} rows
 * @param {unknown} snapshot その番組の視聴スナップショット
 * @param {unknown} liveId
 * @returns {T[]}
 */
export function correctBeginBasedVposRowsForSnapshot(rows, snapshot, liveId) {
  return correctBeginBasedVposRows(rows, beginBasedVposFixFromSnapshot(snapshot, liveId));
}
