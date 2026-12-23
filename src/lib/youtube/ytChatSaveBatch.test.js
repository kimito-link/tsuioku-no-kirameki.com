import { describe, expect, it } from 'vitest';
import { createYtChatSaveBatches } from './ytChatSaveBatch.js';

/** 保存の列の代わり。run() するまで順番が来ない。 */
function heldQueue() {
  /** @type {Array<() => void>} */
  const jobs = [];
  /** @type {any[][]} */
  const saved = [];
  return {
    jobs,
    saved,
    save: (/** @type {() => any[]} */ take) =>
      new Promise((resolve) => {
        jobs.push(() => {
          const items = take();
          saved.push(items);
          resolve(items.length);
        });
      }),
    run() {
      while (jobs.length) jobs.shift()?.();
    }
  };
}

describe('createYtChatSaveBatches', () => {
  it('待っている間に届いた束は、届いた順のまま1回の保存にまとまる', async () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches();
    const results = [b.add('a', [1], q.save), b.add('a', [2, 3], q.save), b.add('a', [4], q.save)];
    expect(q.jobs).toHaveLength(1);
    q.run();
    expect(q.saved).toEqual([[1, 2, 3, 4]]);
    expect(await Promise.all(results)).toEqual([4, 4, 4]);
  });

  it('別の配信の束は混ぜない', () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches();
    b.add('a', [1], q.save);
    b.add('b', [2], q.save);
    b.add('a', [3], q.save);
    q.run();
    expect(q.saved).toEqual([[1, 3], [2]]);
  });

  it('保存が始まったあとに届いた束は、次の保存になる(取りこぼさない)', () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches();
    b.add('a', [1], q.save);
    q.run();
    b.add('a', [2], q.save);
    q.run();
    expect(q.saved).toEqual([[1], [2]]);
  });

  it('上限を超える分は次の束に分け、全件をちょうど1回ずつ保存する', () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches(3);
    for (let i = 0; i < 8; i++) b.add('a', [i], q.save);
    q.run();
    expect(q.saved.map((s) => s.length)).toEqual([3, 3, 2]);
    expect(q.saved.flat()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('seal のあとに届いた束は、前の束に足さない', () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches();
    b.add('a', [1], q.save);
    b.seal();
    b.add('a', [2], q.save);
    q.run();
    expect(q.saved).toEqual([[1], [2]]);
  });

  it('渡した配列は書き換えない', () => {
    const q = heldQueue();
    const b = createYtChatSaveBatches();
    const first = [1];
    b.add('a', first, q.save);
    b.add('a', [2], q.save);
    expect(first).toEqual([1]);
  });
});
