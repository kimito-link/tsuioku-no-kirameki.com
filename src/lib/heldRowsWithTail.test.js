import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { heldRowsWithTail } from './heldRowsWithTail.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { ytTailAfterFull } from './youtube/ytTailAfterFull.js';
import { TAIL_MAX_ROWS } from './commentTailBuffer.js';

const rowsUpTo = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, commentNo: String(i + 1), userId: `u${i}`, text: `t${i}`, capturedAt: i * 1000 }));

describe('横の欄が使い回す全件に、新着を移す', () => {
  it('配信中に別の欄が全件を読んでも、前に書いた人が消えない', () => {
    let held = rowsUpTo(500); // 横の欄が開いたときに読んだ全件
    for (let n = 800; n <= 8000; n += 300) {
      const now = rowsUpTo(n);
      const tail = ytTailAfterFull(now, now, TAIL_MAX_ROWS).rows; // 応援の流れが全件を読んだ直後のテール
      const merged = mergeTailRowsIntoDisplay(held, tail, { liveId: 'lv1' });
      expect(merged.length, `${n}行`).toBe(n);
      const next = heldRowsWithTail({ base: held, tailCount: tail.length, merged });
      expect(next.gap).toBe(false);
      held = /** @type {any} */ (next.rows) || held;
    }
  });

  it('少し増えただけなら移さない(数え直しを増やさない)', () => {
    expect(heldRowsWithTail({ base: rowsUpTo(500), tailCount: 10, merged: rowsUpTo(510) })).toEqual({ rows: null, gap: false });
  });

  it('止まっている間にテールへ入りきらないほど増えたら、抜けたと分かる', () => {
    const base = rowsUpTo(500);
    const tail = rowsUpTo(9000).slice(-TAIL_MAX_ROWS);
    const merged = mergeTailRowsIntoDisplay(base, tail, { liveId: 'lv1' });
    expect(heldRowsWithTail({ base, tailCount: tail.length, merged })).toEqual({ rows: null, gap: true });
  });

  it('横の欄は、新着を足したあとに移し、抜けていれば全件を使い回さない', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('heldRowsWithTail({ base, tailCount: tailDisplayRows.length, merged: arr })');
    expect(src).toContain('const canReuseHeavyChunkRead = Boolean(cachedHeavy) && !cachedHeavy.gap && heavyReuseDecision.reuse;');
  });
});
