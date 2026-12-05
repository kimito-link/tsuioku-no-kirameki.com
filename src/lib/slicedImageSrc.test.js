import { describe, expect, it } from 'vitest';
import { createSlicedImageSrcQueue } from './slicedImageSrc.js';

function fakeImg() {
  /** @type {any} */
  const img = {
    _src: null,
    hasAttribute(n) { return n === 'src' && this._src !== null; },
    set src(v) { this._src = v; },
    get src() { return this._src || ''; },
  };
  return img;
}

function harness(opts = {}) {
  /** @type {Array<() => void>} */
  const tasks = [];
  let clock = 0;
  const q = createSlicedImageSrcQueue({
    now: () => clock,
    later: (cb) => tasks.push(cb),
    settle: async () => { clock += 6; }, // 1回の仕事で 6ms かかった体
    ...opts,
  });
  const runAll = async () => {
    while (tasks.length) {
      const t = tasks.shift();
      t();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { q, tasks, runAll };
}

describe('重い画像の src を少しずつ入れる列(会場の席の顔・2026-12-05)', () => {
  it('同じ仕事の最初の immediatePerTask 枚はその場で入れ、残りは後で全部入る', async () => {
    const { q, runAll } = harness({ immediatePerTask: 3 });
    const imgs = Array.from({ length: 20 }, fakeImg);
    imgs.forEach((im, i) => q.set(im, `data:image/svg+xml,${i}`));
    expect(imgs.slice(0, 3).every((im) => im.src)).toBe(true);
    expect(imgs.slice(3).some((im) => im.src)).toBe(false);
    await runAll();
    expect(imgs.every((im, i) => im.src === `data:image/svg+xml,${i}`)).toBe(true);
    expect(q.pending()).toBe(0);
  });

  it('先に別の src が入った img は上書きしない', async () => {
    const { q, runAll } = harness({ immediatePerTask: 0 });
    const im = fakeImg();
    q.set(im, 'data:image/svg+xml,face');
    im.src = 'https://example.com/real.jpg';
    await runAll();
    expect(im.src).toBe('https://example.com/real.jpg');
    expect(q.diag.skipped).toBe(1);
  });

  it('flush で待っている img をすぐ入れられる', () => {
    const { q } = harness({ immediatePerTask: 0 });
    const im = fakeImg();
    q.set(im, 'data:image/svg+xml,face');
    expect(im.src).toBe('');
    expect(q.flush(im)).toBe(true);
    expect(im.src).toBe('data:image/svg+xml,face');
  });

  it('1回の仕事の時間から、次に入れる枚数を決める(予算 8ms・4枚で 6ms=1枚 1.5ms なら次は5枚)', async () => {
    const h = harness({ immediatePerTask: 0, startBatch: 4, budgetMs: 8 });
    const { q, runAll } = h;
    const imgs = Array.from({ length: 30 }, fakeImg);
    imgs.forEach((im, i) => q.set(im, `data:image/svg+xml,${i}`));
    const first = tasks => tasks.shift()();
    first(h.tasks);
    await Promise.resolve();
    await Promise.resolve();
    expect(imgs.filter((im) => im.src).length).toBe(4);
    expect(q.diag.lastBatch).toBe(5);
    await runAll();
    expect(imgs.every((im) => im.src)).toBe(true);
  });
});
