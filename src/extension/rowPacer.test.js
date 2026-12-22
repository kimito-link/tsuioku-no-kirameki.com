import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRowPacer, ROW_PACE_SPREAD_MS } from './rowPacer.js';

const row = (id, atMs) => ({ id, atMs });

describe('createRowPacer', () => {
  let got;
  let hidden;
  let pacer;
  beforeEach(() => {
    vi.useFakeTimers();
    got = [];
    hidden = false;
    pacer = createRowPacer((rows) => got.push(...rows.map((r) => r.id)), { hidden: () => hidden });
  });
  afterEach(() => vi.useRealTimers());

  it('★まとまって届いても、最初の1件はすぐ、残りは元の間隔で渡す', () => {
    pacer.push([row('c', 14_000), row('a', 1000), row('b', 6000)]);
    expect(got).toEqual(['a']);
    vi.advanceTimersByTime(5500);
    expect(got).toEqual(['a', 'b']);
    vi.advanceTimersByTime(8500);
    expect(got).toEqual(['a', 'b', 'c']);
  });

  it('次の分が届いても、前の分を追い越さない', () => {
    pacer.push([row('a', 0), row('b', 10_000)]);
    vi.advanceTimersByTime(2000);
    pacer.push([row('c', 16_000)]);
    expect(got).toEqual(['a']);
    vi.advanceTimersByTime(8500);
    expect(got).toEqual(['a', 'b', 'c']);
  });

  it('時刻が大きく離れていても、上限の長さで渡し終える', () => {
    pacer.push([row('a', 0), row('b', 600_000)]);
    vi.advanceTimersByTime(ROW_PACE_SPREAD_MS + 500);
    expect(got).toEqual(['a', 'b']);
  });

  it('画面を閉じている間は待たせない。閉じた時に残りも渡す', () => {
    pacer.push([row('a', 0), row('b', 9000)]);
    pacer.flush();
    hidden = true;
    pacer.push([row('c', 16_000), row('d', 25_000)]);
    expect(got).toEqual(['a', 'b', 'c', 'd']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
