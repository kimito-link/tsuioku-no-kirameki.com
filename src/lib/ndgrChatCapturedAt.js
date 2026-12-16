/**
 * プレイヤーの NDGR から来たコメント行に「書かれた時刻」を入れる純関数。
 *
 * なぜ必要か:
 *   タイムシフトや終了済みの番組では、プレイヤーが流す NDGR の通常コメントに時刻が付いておらず、
 *   保存時に「見た時刻（今）」が入っていた。何千件もが同じ時刻に固まり、タイムラインや分ごとの
 *   グラフに山ができ、正しい時刻で入る過去ログ（backfill）とも順番が食い違っていた。
 *
 * 式は backfill / forward と同じ deriveBackfillCapturedAt（基準時刻 + vpos[1/100 秒]）だけを使う。
 * 基準時刻も backfill と同じ vpos の基準（vposBase.js: vposBaseTime → 無ければ配信開始）を渡す
 * （経路ごとに時刻がずれないように）。
 *
 * 守り:
 *   - 基準時刻が分からない・vpos が無い → null（呼び出し側は従来どおり今の時刻）。
 *   - 計算が未来（今 + NDGR_VPOS_FUTURE_TOLERANCE_MS より先）→ null（基準時刻が違う）。
 *   - 生放送中（終了が分かっていない）は、計算が今から NDGR_VPOS_LIVE_MAX_PAST_MS より古ければ null。
 *     生放送の NDGR はほぼ今のコメントなので、遠い過去になるのは基準時刻が違うとき（よその番組の
 *     値が残っていた等）。そのときは今の時刻のままにして、従来の挙動から悪くしない。
 *
 * @module ndgrChatCapturedAt
 */

import { deriveBackfillCapturedAt } from './backfillCapturedAt.js';
import { toEpochMs } from './timeAuthority.js';

/** 計算が今よりこれ以上先なら基準時刻が違うとみなす（ミリ秒）。 */
export const NDGR_VPOS_FUTURE_TOLERANCE_MS = 60 * 1000;

/** 生放送中、計算が今よりこれ以上古ければ基準時刻が違うとみなす（ミリ秒）。 */
export const NDGR_VPOS_LIVE_MAX_PAST_MS = 10 * 60 * 1000;

/**
 * @param {object} [args]
 * @param {unknown} [args.vpos] NDGR chat の vpos（1/100 秒）
 * @param {unknown} [args.programStartMs] vpos の基準（backfill と同じ。vposBase.js）
 * @param {boolean} [args.programEnded] 番組が終わっている（タイムシフト・終了済み）と分かっているか
 * @param {unknown} [args.nowMs] 今の時刻
 * @returns {number|null} 書かれた時刻（Unix ミリ秒）。決められなければ null。
 */
export function resolveNdgrChatCapturedAt({ vpos, programStartMs, programEnded, nowMs } = {}) {
  if (vpos == null || vpos === '') return null;
  const derived = deriveBackfillCapturedAt({ vpos: /** @type {any} */ (vpos), programStartMs: /** @type {any} */ (programStartMs) });
  if (derived == null) return null;
  const now = toEpochMs(nowMs);
  if (!(now > 0)) return null;
  if (derived > now + NDGR_VPOS_FUTURE_TOLERANCE_MS) return null;
  if (programEnded !== true && now - derived > NDGR_VPOS_LIVE_MAX_PAST_MS) return null;
  return derived;
}

/**
 * capturedAt を持たない行だけに書かれた時刻を入れる（入力は書き換えない）。
 * @template {{ vpos?: unknown, capturedAt?: unknown }} T
 * @param {T[]|null|undefined} rows
 * @param {{ programStartMs?: unknown, programEnded?: boolean, nowMs?: unknown }} ctx
 * @returns {T[]}
 */
export function stampNdgrRowsCapturedAt(rows, ctx) {
  if (!Array.isArray(rows)) return [];
  const { programStartMs, programEnded, nowMs } = ctx || {};
  return rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    if (toEpochMs(r.capturedAt) > 0) return r;
    const at = resolveNdgrChatCapturedAt({ vpos: r.vpos, programStartMs, programEnded, nowMs });
    return at == null ? r : { ...r, capturedAt: at };
  });
}
