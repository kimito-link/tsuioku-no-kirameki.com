/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄が使い回す全件に、新着(テール)を足した行をいつ移すか・間が抜けていないか
 * 【この箱に入らないもの】行の重ね方(mergeTailRowsIntoDisplay.js)・使い回してよいかの判定(heavyChunkReadReuse.js)・storage・DOM
 * 【書けるstorageキー】なし
 *
 * ■ なぜ要るか(2026-12-28・Twitch の大きな配信で、会場の影響力1位の人が横の欄に居なかった)
 *   ニコ生以外の横の欄は、開いたときに読んだ全件を使い回し、新着はテール(最後に全件を渡したあとの行+最新2,000行)から足す。
 *   全件は、応援の流れなど別の欄も読む。そのたびにテールの起点が進み、横の欄が持つ全件にもテールにも無い行ができて、
 *   2,000行より前に書いた人が消えた。足した行を全件の側へ移せば、起点が進んでも抜けない。
 */
import { TAIL_MAX_ROWS } from './commentTailBuffer.js';

/** これだけ増えたら移す。毎回移すと、数万行の「前と同じ行なら数え直さない」控えが毎回外れる。 */
const MOVE_ROWS = TAIL_MAX_ROWS / 2;

/**
 * @template T
 * @param {{ base: readonly T[], tailCount: number, merged: T[] }} o base 使い回している全件 / merged それにテールを足した行
 * @returns {{ rows: T[] | null, gap: boolean }} rows=全件の代わりに持つ行(移さなければ null) / gap=間の行が抜けている(全件を読み直す)
 */
export function heldRowsWithTail({ base, tailCount, merged }) {
  const added = merged.length - base.length;
  // テールがいっぱいなのに全件と1行も重ならない: 横の欄が止まっている間に、テールに入りきらない行が増えた
  if (base.length > 0 && tailCount >= TAIL_MAX_ROWS && added >= tailCount) return { rows: null, gap: true };
  return { rows: added >= MOVE_ROWS ? merged : null, gap: false };
}
