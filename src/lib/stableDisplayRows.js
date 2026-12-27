/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】読み直しで作り直された表示用の行を、中身が同じなら前の行(同じ物)へ戻す処理
 * 【この箱に入らないもの】行の重複を畳む決まり(mergeTailRowsIntoDisplay.js)・storage・DOM
 * 【書けるstorageキー】なし
 *
 * なぜ要るか(2026-12-27・記録10万件のニコ生): まだ畳み込まれていない新着(テール)の行は、読み直しのたびに新しい物で届く。
 *   中身が同じでも別の物なので、下流の「前と同じ行なら数え直さない」控え(内訳・人数・順位・場の空気など)が
 *   どれも外れ、1回の描き直しで10万行を何度も数え直していた。ここで同じ物に戻せば、控えはどれもそのまま効く。
 *
 * @module stableDisplayRows
 */

/**
 * @param {any} a
 * @param {any} b
 */
function sameFields(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  // 行が1つ抜けると後ろの10万行が全部ずれて並ぶ。違う行は、項目を全部並べる前にここで分かる
  if (a.commentNo !== b.commentNo || a.text !== b.text) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && a[k] === b[k]);
}

/**
 * 配信ごとに、最後に渡した行を覚えておく。
 * settled が false(全部を読み終える前)のとき、前の行の頭の部分だけが来たら前の行を返す。
 *   新着をまとめ直した直後は、まとめた分が一瞬どちらにも無く、行が減って見えるため(減った行で数え直すと10万行ぶんやり直しになる)。
 *   本当に減ったときは、読み終えた回(settled)で減る。
 * @returns {<T>(liveId: string, rows: T[], settled?: boolean) => T[]} 前と全部同じなら前の配列そのもの
 */
export function createStableDisplayRows() {
  let lastId = '';
  /** @type {any[]} */
  let last = [];
  return (liveId, rows, settled = true) => {
    if (!Array.isArray(rows)) return rows;
    if (liveId !== lastId) last = [];
    lastId = liveId;
    /** @type {any[]|null} */
    let out = null;
    const n = Math.min(last.length, rows.length);
    for (let i = 0; i < n; i += 1) {
      if (rows[i] === last[i] || !sameFields(last[i], rows[i])) continue;
      out ??= rows.slice();
      out[i] = last[i];
    }
    const next = out ?? rows;
    if ((next.length === last.length || (!settled && next.length > 0 && next.length < last.length)) && next.every((r, i) => r === last[i])) return last;
    last = next;
    return next;
  };
}
