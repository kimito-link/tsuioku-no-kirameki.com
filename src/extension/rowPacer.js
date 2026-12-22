/**
 * rowPacer.js — まとまって届いたコメントを、付いた時刻の間隔どおりに少しずつ渡す。
 *
 * NDGR は約16秒ぶんを1本の segment で送り、アプリの通信部品は送り終わるまで中身を読めない。そのまま渡すと、
 * 会場は「一斉に出る → 約16秒しずか」の繰り返しになる。最初の1件はすぐ渡し、残りを元の間隔で続ける。
 * 端末の時計とニコ生の時計は比べない(見るのはコメント同士の差だけ)。
 *
 * @module extension/rowPacer
 */

/** まとめて渡す刻み。1件ごとに描き直さない。 */
export const ROW_PACE_TICK_MS = 500;
/** 1回ぶんを広げる長さの上限。次の segment が届くまでに渡し終える。 */
export const ROW_PACE_SPREAD_MS = 15_000;

/**
 * @template {{ atMs: number }} T
 * @param {(rows: T[]) => void} emit
 * @param {{ now?: () => number, hidden?: () => boolean }} [deps] hidden = 画面が見えていない(タイマーが止まりうるので待たずに渡す)
 */
export function createRowPacer(emit, { now = Date.now, hidden = () => document.hidden } = {}) {
  /** @type {{ row: T, due: number }[]} */
  let queue = [];
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;

  const release = (/** @type {number} */ until) => {
    clearTimeout(timer);
    const ready = queue.filter((x) => x.due <= until);
    queue = queue.slice(ready.length);
    if (queue.length) timer = setTimeout(() => release(now()), ROW_PACE_TICK_MS);
    if (ready.length) emit(ready.map((x) => x.row));
  };

  return {
    /** @param {T[]} rows */
    push(rows) {
      if (!rows.length) return;
      const sorted = [...rows].sort((a, b) => a.atMs - b.atMs);
      const last = queue.at(-1)?.due ?? 0;
      const start = now();
      for (const row of sorted) {
        const due = start + Math.min(row.atMs - sorted[0].atMs, ROW_PACE_SPREAD_MS);
        queue.push({ row, due: Math.max(due, last) });
      }
      release(hidden() ? Infinity : start);
    },
    /** 待っている分を全部渡す(画面を閉じた・受け取りを止めた)。 */
    flush: () => release(Infinity)
  };
}
