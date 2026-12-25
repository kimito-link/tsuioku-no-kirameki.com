/**
 * 保存済みコメントの重複判定キーを作る純関数(v0.1.1313)。
 *
 * ★なぜ切り出すか（2026-08-10・「記録が本家コメを101%上回る」の残り火）
 *   popup-entry の重複畳み込みは、commentNo があればそれをキーにする。
 *   問題は【commentNo が無い行】のフォールバックキーで、従来は
 *       `${liveId}|${text}|${capturedAt}`
 *   と【capturedAt(ローカルの取り込み時刻)】を含めていた。
 *
 *   capturedAt は保存済みなら安定だが、テール等から capturedAt 無しで届いた行には
 *   読むたびに `Date.now()` が振られる(popup-entry の正規化)。
 *   ⇒ 同じコメントを別の瞬間に読み直すと【キーが変わり別行として数えられる】＝二重計上。
 *   ★匿名(184)主体の配信では commentNo を持たない行が多く、実際に踏みやすい
 *     (実機の速報でも userId 付与率 47.9%＝匿名主体だった)。
 *
 * ■ 方針
 *   フォールバックキーから capturedAt を外し、`liveId|userId|text` で畳み込む。
 *   ★ただし「同じ人が同じ文言を【本当に】複数回書く」ケースを潰さないよう、
 *     capturedAt を完全に捨てるのではなく【時間バケット】に丸めて含める。
 *     連投の再読み込みは同じバケットに入って畳み込まれ、
 *     数分後の再発言は別バケットになって残る。
 */

import { normalizeCommentText, isOfficialCommentNo, isUnnumberedDomRow, unnumberedVposForDedupe } from './commentRecord.js';
import { parseArrivalCommentText } from './parseArrivalComment.js';
// ★時点の解釈は timeAuthority に一本化する(v0.1.1304 の判定1本化。独自実装を増やさない)。
import { toEpochMs } from './timeAuthority.js';

/**
 * 同一発言とみなす時間幅(ms)。
 * ★読み直しのタイムスタンプ揺れ(秒〜分オーダー)を吸収しつつ、
 *   後日の同一文言の再発言は別行として残す幅。
 */
export const DEDUPE_TIME_BUCKET_MS = 10 * 60 * 1000;

/**
 * キーの部品を作る(storedCommentDedupeKey と findNeighborBucketDedupeMatch で同じ決め方を使うため)。
 * @param {{ commentNo?: unknown, liveId?: unknown, userId?: unknown, text?: unknown, capturedAt?: unknown, id?: unknown, arrivalCapture?: unknown }} entry
 * @param {{ bucketMs?: number }} [opts]
 * @returns {{ key: string, prefix: string|null, bucket: number, cap: number, bucketMs: number }}
 *   prefix は「本文の行で時刻がある」ときだけ入る(隣のバケットを探せる行)。
 */
function dedupeKeyParts(entry, opts) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const no = String(e.commentNo ?? '').trim();
  const bucketMs =
    Number.isFinite(Number(opts?.bucketMs)) && Number(opts?.bucketMs) > 0
      ? Number(opts?.bucketMs)
      : DEDUPE_TIME_BUCKET_MS;
  // commentNo は公式が振る一意番号＝あるならこれだけで確定。
  // 保存側(commentRecord.js buildDedupeKey)と同じ判定を使う(正本 isOfficialCommentNo)。
  if (isOfficialCommentNo(no)) return { key: `no:${no}`, prefix: null, bucket: 0, cap: 0, bucketMs };

  const liveId = String(e.liveId ?? '').trim().toLowerCase();
  const text = normalizeCommentText(e.text ?? '');
  const userId = String(e.userId ?? '').trim();

  // ★時点の解釈は timeAuthority.toEpochMs に委ねる(取れなければ 0)。独自の数値判定を書かない。
  const cap = toEpochMs(e.capturedAt);
  // 来場は同じ文面が何度も本物として来る。10分バケットで畳むと別の来場が消える。
  // 同じ時刻の二重だけをここで消し、約2秒の窓は件数側(arrivalNoticeRows)で畳む。
  if (parseArrivalCommentText(text)) {
    // 画面から読んだお知らせは読み直すたびに時刻が変わるので、同じ文は1件(保存側と同じ決め方)。
    if (isUnnumberedDomRow(e)) return { key: `arrival:${liveId}|${text}|dom`, prefix: null, bucket: 0, cap, bucketMs };
    if (!(cap > 0)) {
      return { key: `arrival:${liveId}|${text}|untimed|${String(e.id ?? '')}`, prefix: null, bucket: 0, cap: 0, bucketMs };
    }
    return { key: `arrival:${liveId}|${text}|${cap}`, prefix: null, bucket: 0, cap, bucketMs };
  }
  // 番号が無くても、人と vpos が分かれば1件に決まる(保存側と同じ)。同じ人の同じ文の連投が、画面だけ1件に減らない。
  const vpos = unnumberedVposForDedupe(e);
  if (vpos != null) return { key: `v:${liveId}|${userId}|${text}|${vpos}`, prefix: null, bucket: 0, cap, bucketMs };
  // ★capturedAt をそのまま入れない(読み直しで変わるため)。バケットに丸める。
  const bucket = cap > 0 ? Math.floor(cap / bucketMs) : 0;
  const prefix = `t:${liveId}|${userId}|${text}|`;
  return { key: `${prefix}${bucket}`, prefix: cap > 0 ? prefix : null, bucket, cap, bucketMs };
}

/**
 * 保存済みコメント1行の重複判定キーを返す。
 *
 * @param {{ commentNo?: unknown, liveId?: unknown, userId?: unknown, text?: unknown, capturedAt?: unknown, id?: unknown, arrivalCapture?: unknown }} entry
 * @param {{ bucketMs?: number }} [opts]
 * @returns {string}
 */
export function storedCommentDedupeKey(entry, opts) {
  return dedupeKeyParts(entry, opts).key;
}

/**
 * ★バケットの境目をまたいだ同じ発言を拾う(2026-12-13)。
 *   キーは時刻を10分ごとに丸めるので、同じコメントの2つの写し(数秒ずれ)が 9:59:59 と 10:00:01 のように
 *   境目の両側に落ちると別のキーになり、一覧に2回出て、その人の件数も1つ多く数えられていた。
 *   自分のキーが見つからなかった行だけ、前後のバケットのキーを引き、見つかった行との時刻の差が
 *   バケットの幅(10分)より小さければ同じ発言とみなす(同じバケットなら今も10分未満の差で畳んでいる=同じ幅)。
 *
 * @param {{ commentNo?: unknown, liveId?: unknown, userId?: unknown, text?: unknown, capturedAt?: unknown, id?: unknown, arrivalCapture?: unknown }} entry
 * @param {Map<string, number>} indexByKey キー → 行の位置
 * @param {(index: number) => unknown} rowAt 位置 → 行(時刻を比べるため)
 * @param {{ bucketMs?: number }} [opts]
 * @returns {number|undefined} 同じ発言とみなせる行の位置。無ければ undefined。
 */
export function findNeighborBucketDedupeMatch(entry, indexByKey, rowAt, opts) {
  const parts = dedupeKeyParts(entry, opts);
  if (!parts.prefix) return undefined;
  /** @type {number|undefined} */
  let best;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const b of [parts.bucket - 1, parts.bucket + 1]) {
    const idx = indexByKey.get(`${parts.prefix}${b}`);
    if (idx == null) continue;
    const row = /** @type {{ capturedAt?: unknown }|null|undefined} */ (rowAt(idx));
    const other = toEpochMs(row && typeof row === 'object' ? row.capturedAt : undefined);
    if (!(other > 0)) continue;
    const diff = Math.abs(other - parts.cap);
    if (diff < parts.bucketMs && diff < bestDiff) {
      best = idx;
      bestDiff = diff;
    }
  }
  return best;
}
