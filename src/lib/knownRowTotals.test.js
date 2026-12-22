import { afterEach, describe, expect, it, vi } from 'vitest';
import { KNOWN_TOTAL_MIN_ROWS, KNOWN_TOTAL_TTL_MS, createKnownRowTotals } from './knownRowTotals.js';

describe('knownRowTotals', () => {
  afterEach(() => vi.restoreAllMocks());

  it('大きい記録は、足した分を足して返す。配信は混ぜない', () => {
    const t = createKnownRowTotals();
    expect(t.fresh('a')).toBeNull();
    t.counted('a', KNOWN_TOTAL_MIN_ROWS);
    t.added('a', 3);
    t.added('b', 9);
    expect(t.fresh('a')).toBe(KNOWN_TOTAL_MIN_ROWS + 3);
    expect(t.fresh('b')).toBeNull();
  });

  it('小さい記録・忘れたあと・時間がたったあとは数え直させる', () => {
    const t = createKnownRowTotals();
    t.counted('a', KNOWN_TOTAL_MIN_ROWS - 1);
    expect(t.fresh('a')).toBeNull();
    t.counted('a', KNOWN_TOTAL_MIN_ROWS);
    t.forget('a');
    expect(t.fresh('a')).toBeNull();
    t.counted('a', KNOWN_TOTAL_MIN_ROWS);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + KNOWN_TOTAL_TTL_MS);
    expect(t.fresh('a')).toBeNull();
  });
});
