import { describe, it, expect } from 'vitest';
import { createArchiveReadPacer } from './videoBoardArchiveHydrate.js';

function setup() {
  let t = 1000;
  /** @type {{ at: number, fn: () => void }[]} */
  const timers = [];
  /** @type {{ job: string, done: (rows: number) => void }[]} */
  const reads = [];
  const pacer = createArchiveReadPacer({
    now: () => t,
    later: (fn, ms) => { timers.push({ at: t + ms, fn }); },
    read: (/** @type {string} */ job, done) => { reads.push({ job, done }); },
  });
  const tick = (/** @type {number} */ ms) => {
    t += ms;
    for (const x of timers.splice(0)) if (x.at <= t) x.fn(); else timers.push(x);
  };
  return { pacer, reads, tick, jobs: () => reads.map((r) => r.job) };
}

describe('createArchiveReadPacer', () => {
  it('読みの途中に来た分は、終わってから最後の1回だけ読む', () => {
    const { pacer, reads, jobs } = setup();
    pacer.request('a', '1');
    pacer.request('a', '2');
    pacer.request('a', '3');
    expect(jobs()).toEqual(['1']);
    expect(pacer.latest('a')).toBe('3');
    reads[0].done(100);
    expect(jobs()).toEqual(['1', '3']);
  });

  it('件数が多いときは間をあけ、待つ間の分をまとめる。頼まれなければ読まない', () => {
    const { pacer, reads, tick, jobs } = setup();
    pacer.request('a', '1');
    reads[0].done(10_000);
    pacer.request('a', '2');
    pacer.request('a', '3');
    tick(9_000);
    expect(jobs()).toEqual(['1']);
    tick(1_000);
    expect(jobs()).toEqual(['1', '3']);
    reads[1].done(10_000);
    tick(60_000);
    expect(jobs()).toEqual(['1', '3']);
  });

  it('別の動画へ移ったら待たずに読み、前の動画の残りは読まない', () => {
    const { pacer, reads, tick, jobs } = setup();
    pacer.request('a', '1');
    reads[0].done(20_000);
    pacer.request('a', '2');
    pacer.request('b', '3');
    expect(jobs()).toEqual(['1', '3']);
    expect(pacer.latest('a')).toBe(null);
    tick(60_000);
    expect(jobs()).toEqual(['1', '3']);
  });
});
