import { describe, expect, it } from 'vitest';
import { createChatSaveLanes, createYtChatSaveBatches, mergeChatSaveResults, splitPastChatItems } from './ytChatSaveBatch.js';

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

describe('createChatSaveLanes', () => {
  /** 1つずつ動かす保存の列の代わり。 */
  function oneByOne() {
    let chain = Promise.resolve();
    return (/** @type {() => Promise<any>} */ job) => {
      const next = chain.then(job);
      chain = next.catch(() => {});
      return next;
    };
  }
  const step = (/** @type {string[]} */ log, /** @type {string} */ name) => () =>
    new Promise((r) => setTimeout(() => { log.push(name); r(name); }, 5));

  it('過去の分が先に届いていても、待っている今のコメントを先に保存する', async () => {
    const log = /** @type {string[]} */ ([]);
    const lanes = createChatSaveLanes(oneByOne(), { pollMs: 1 });
    const jobs = [lanes.live(step(log, '今1')), lanes.past(step(log, '過去1')), lanes.past(step(log, '過去2')), lanes.live(step(log, '今2')), lanes.live(step(log, '今3'))];
    await Promise.all(jobs);
    expect(log).toEqual(['今1', '今2', '今3', '過去1', '過去2']);
  });

  it('今のコメントが途切れなくても、上限まで待ったら過去の分が入る', async () => {
    const log = /** @type {string[]} */ ([]);
    const lanes = createChatSaveLanes(oneByOne(), { pollMs: 1, maxWaitMs: 20 });
    const live = Array.from({ length: 30 }, (_, i) => lanes.live(step(log, `今${i}`)));
    await lanes.past(step(log, '過去'));
    expect(log.length).toBeLessThanOrEqual(31);
    await Promise.all(live);
    expect(log).toContain('過去');
  });

  it('削除の印はすぐ付け、保存待ちの過去の分があれば入った後にもう一度付ける', async () => {
    const log = /** @type {string[]} */ ([]);
    const lanes = createChatSaveLanes(oneByOne(), { pollMs: 1 });
    await lanes.remove(step(log, '削除'));
    expect(log).toEqual(['削除']);
    const busy = lanes.live(step(log, '今'));
    void lanes.past(step(log, '過去'));
    await lanes.remove(step(log, '削除'));
    await busy;
    await lanes.past(async () => {});
    expect(log).toEqual(['削除', '今', '削除', '過去', '削除']);
  });

  it('過去の分が入り終わったあとの削除は、付け直しを積み上げない', async () => {
    const log = /** @type {string[]} */ ([]);
    const lanes = createChatSaveLanes(oneByOne(), { pollMs: 1 });
    const past = lanes.past(step(log, '過去'));
    const first = lanes.remove(step(log, '削除1'));
    await past;
    await first;
    await new Promise((r) => setTimeout(r, 0));
    await lanes.remove(step(log, '削除2'));
    await lanes.past(async () => {});
    expect(log.filter((x) => x === '削除2')).toHaveLength(1);
  });

  it('過去の1束が失敗しても、次の束は保存する', async () => {
    const lanes = createChatSaveLanes(oneByOne(), { pollMs: 1 });
    await expect(lanes.past(async () => { throw new Error('x'); })).rejects.toThrow('x');
    await expect(lanes.past(async () => 'ok')).resolves.toBe('ok');
  });
});

describe('splitPastChatItems / mergeChatSaveResults', () => {
  it('さかのぼって読んだ行だけを過去の分に分ける', () => {
    expect(splitPastChatItems([{ id: 1 }, { id: 2, skipVoice: true }, { id: 3, skipVoice: false }])).toEqual({
      live: [{ id: 1 }, { id: 3, skipVoice: false }],
      past: [{ id: 2, skipVoice: true }]
    });
  });

  it('増えた数は足し、総数は大きいほうを返す', () => {
    expect(mergeChatSaveResults([{ ok: true, addedCount: 2, totalCount: 10 }, { ok: true, addedCount: 3, totalCount: 13 }]))
      .toEqual({ ok: true, addedCount: 5, totalCount: 13 });
  });
});
