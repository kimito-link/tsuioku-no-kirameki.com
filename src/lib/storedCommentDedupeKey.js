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

/** @typedef {{ commentNo?: unknown, liveId?: unknown, userId?: unknown, text?: unknown, vpos?: unknown, capturedAt?: unknown, id?: unknown, arrivalCapture?: unknown }} DedupeEntry */

/**
 * キーの部品を作る(storedCommentDedupeKey と createStoredCommentIndex で同じ決め方を使うため)。
 * @param {DedupeEntry} entry
 * @param {{ bucketMs?: number }} [opts]
 * @returns {{ key: string, prefix: string|null, bucket: number, cap: number, bucketMs: number, placed?: boolean }}
 *   prefix は「本文の行で時刻がある」ときだけ入る(時刻の近い行を探せる行)。placed は人と vpos で決まった行。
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
  // ★capturedAt をそのまま入れない(読み直しで変わるため)。バケットに丸める。
  const bucket = cap > 0 ? Math.floor(cap / bucketMs) : 0;
  const prefix = `t:${liveId}|${userId}|${text}|`;
  const near = { prefix: cap > 0 ? prefix : null, bucket, cap, bucketMs };
  // 番号が無くても、人と vpos が分かれば1件に決まる(保存側と同じ)。同じ人の同じ文の連投が、画面だけ1件に減らない。
  const vpos = unnumberedVposForDedupe(e);
  if (vpos != null) return { key: `v:${liveId}|${userId}|${text}|${vpos}`, ...near, placed: true };
  return { key: `${prefix}${bucket}`, ...near };
}

/**
 * 保存済みコメント1行の重複判定キーを返す。
 *
 * @param {DedupeEntry} entry
 * @param {{ bucketMs?: number }} [opts]
 * @returns {string}
 */
export function storedCommentDedupeKey(entry, opts) {
  return dedupeKeyParts(entry, opts).key;
}

/**
 * 畳み込み先を引く索引。一覧の畳み込み(storedCommentEntriesNormalize)と新着の重ね合わせ(mergeTailRowsIntoDisplay)の正本。
 *
 * 同じキーの行のほかに、次の2つも同じ発言とみなす。どちらも取り込んだ時刻の差がバケットの幅(10分)より小さいときだけ。
 *   ・10分の区切りの両側に落ちた2つの写し(2026-12-13)。9:59:59 と 10:00:01 で別のキーになり、一覧に2回出ていた。
 *   ・vpos のある写しと無い写し(2026-12-25)。vpos の無い行1つに重ねるのは、vpos 1つ分だけ
 *     (同じ人の同じ文の連投を、1つの行へ全部まとめてしまわない)。
 *
 * @param {(index: number) => unknown} rowAt 位置 → 行(時刻を比べるため)
 * @param {{ bucketMs?: number }} [opts]
 */
export function createStoredCommentIndex(rowAt, opts) {
  /** @type {Map<string, number>} キー → 行の位置 */
  const byKey = new Map();
  /** @type {Map<string, number[]>} 人・文・バケット → vpos で決まった行の位置 */
  const placedNear = new Map();
  /** @type {Set<number>} vpos で決まった行の位置 */
  const placed = new Set();

  /**
   * 前後と自分のバケットから、時刻がいちばん近い行を探す。
   * @param {ReturnType<typeof dedupeKeyParts>} parts
   * @param {(key: string) => readonly number[]} rowsOf
   */
  const nearest = (parts, rowsOf) => {
    /** @type {number|undefined} */
    let best;
    let bestDiff = parts.bucketMs;
    for (const b of [parts.bucket, parts.bucket - 1, parts.bucket + 1]) {
      for (const i of rowsOf(`${parts.prefix}${b}`)) {
        const row = /** @type {{ capturedAt?: unknown }|null|undefined} */ (rowAt(i));
        const other = toEpochMs(row?.capturedAt);
        const diff = Math.abs(other - parts.cap);
        if (other > 0 && diff < bestDiff) {
          best = i;
          bestDiff = diff;
        }
      }
    }
    return best;
  };
  const timedRows = (/** @type {string} */ key) => {
    const i = byKey.get(key);
    return i == null ? [] : [i];
  };

  return {
    /** 同じ発言とみなせる行の位置。無ければ undefined。 @param {DedupeEntry} entry @returns {number|undefined} */
    find(entry) {
      const parts = dedupeKeyParts(entry, opts);
      const exact = byKey.get(parts.key);
      if (exact != null || !parts.prefix) return exact;
      if (parts.placed) return nearest(parts, (key) => timedRows(key).filter((i) => !placed.has(i)));
      return nearest(parts, timedRows) ?? nearest(parts, (key) => placedNear.get(key) ?? []);
    },
    /** 新しく並べた行を索引に入れる。 @param {DedupeEntry} entry @param {number} index */
    add(entry, index) {
      const parts = dedupeKeyParts(entry, opts);
      byKey.set(parts.key, index);
      if (!parts.placed) return;
      placed.add(index);
      if (!parts.prefix) return;
      const near = `${parts.prefix}${parts.bucket}`;
      const rows = placedNear.get(near);
      if (rows) rows.push(index);
      else placedNear.set(near, [index]);
    },
    /** find で見つけた行へ重ねた。その行がどの vpos の発言かだけを覚える(時刻のキーは足さない=少しずつ離れた写しが数珠つなぎにならない)。 @param {DedupeEntry} entry @param {number} index */
    join(entry, index) {
      const parts = dedupeKeyParts(entry, opts);
      if (!parts.placed) return;
      byKey.set(parts.key, index);
      placed.add(index);
    }
  };
}
