import { describe, expect, it } from 'vitest';
import { createVenueBubbleSeatWait, VENUE_BUBBLE_SEAT_WAIT_MAX_MS } from './venueBubbleSeatWait.js';

function fakeTimers() {
  let t = 0;
  /** @type {{ at: number, fn: () => void }[]} */
  let q = [];
  return {
    now: () => t,
    setTimer: (fn, ms) => { q.push({ at: t + ms, fn }); },
    advance(ms) {
      t += ms;
      const due = q.filter((x) => x.at <= t);
      q = q.filter((x) => x.at > t);
      for (const x of due) x.fn();
    },
  };
}

describe('席待ちの吹き出し', () => {
  it('席の作り直しの直後にまとめて置き、消えた吹き出しは置かない', () => {
    const settled = [];
    const w = createVenueBubbleSeatWait({ settle: (b) => settled.push(b.id) });
    const a = { id: 'a' };
    const b = { id: 'b' };
    w.add(a); w.add(b);
    b.removed = true;
    expect(w.isWaiting(a)).toBe(true);
    expect(w.settleAll()).toBe(1);
    expect(settled).toEqual(['a']);
    expect(w.isWaiting(a)).toBe(false);
    expect(w.size()).toBe(0);
  });

  it('作り直しが来ないまま上限を過ぎたら、待たずに置く(吹き出しを落とさない)', () => {
    const tm = fakeTimers();
    const settled = [];
    const w = createVenueBubbleSeatWait({ now: tm.now, setTimer: tm.setTimer, settle: (b) => settled.push(b.id) });
    w.add({ id: 'a' });
    tm.advance(VENUE_BUBBLE_SEAT_WAIT_MAX_MS - 1);
    expect(settled).toEqual([]);
    tm.advance(1);
    expect(settled).toEqual(['a']);
  });

  it('clear で待ちを捨てる', () => {
    const settled = [];
    const w = createVenueBubbleSeatWait({ settle: (b) => settled.push(b.id) });
    w.add({ id: 'a' });
    w.clear();
    expect(w.settleAll()).toBe(0);
    expect(settled).toEqual([]);
  });
});
