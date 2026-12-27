import { describe, expect, it } from 'vitest';
import { buildChunkIndex, chunkIndexKey, chunkStorageKey, readChunkedComments } from './commentChunkStore.js';
import { createChunkReuse } from './commentChunkReuse.js';

const LV = 'lv100';
/** @param {number} seq */
const chunk = (seq) => Array.from({ length: 10 }, (_, i) => ({ commentNo: String(seq * 10 + i + 1), text: `c${seq}-${i}` }));

/** @param {string} lv @param {number} n */
function storageWith(lv, n) {
  /** @type {Record<string, any>} */
  const data = {};
  for (let s = 0; s < n; s += 1) data[chunkStorageKey(lv, s)] = chunk(s);
  const setIndex = (/** @type {number[]} */ seqs, total = seqs.length * 10) => {
    data[chunkIndexKey(lv)] = buildChunkIndex(lv, { seqs, total });
  };
  setIndex(Array.from({ length: n }, (_, i) => i));
  /** @type {string[][]} */
  const gets = [];
  return {
    data,
    gets,
    setIndex,
    get: async (/** @type {string[]} */ keys) => {
      gets.push(keys);
      return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
    },
  };
}

describe('createChunkReuse: 前に読んだ小分けを storage から読み直さない', () => {
  it('2回目は一覧と、増えた小分けだけを読む。行は全部読んだときと同じ', async () => {
    const s = storageWith(LV, 50);
    const reuse = createChunkReuse();
    const read = () => readChunkedComments(LV, 'main', reuse(LV, s.get));
    expect((await read()).rows).toHaveLength(500);
    s.gets.length = 0;
    s.data[chunkStorageKey(LV, 50)] = chunk(50);
    s.setIndex(Array.from({ length: 51 }, (_, i) => i));
    const again = await read();
    expect(s.gets.flat()).toEqual([chunkIndexKey(LV), chunkStorageKey(LV, 50)]);
    expect(again).toEqual(await readChunkedComments(LV, 'main', s.get));
    expect(again.complete).toBe(true);
  });

  it('記録が消されて同じ番号から書き直されたら、前の行を出さない', async () => {
    const s = storageWith(LV, 3);
    const reuse = createChunkReuse();
    await readChunkedComments(LV, 'main', reuse(LV, s.get));
    s.data[chunkStorageKey(LV, 0)] = [{ commentNo: '1', text: '書き直し' }];
    s.setIndex([0], 1);
    const r = await readChunkedComments(LV, 'main', reuse(LV, s.get));
    expect(r.rows).toEqual([{ commentNo: '1', text: '書き直し' }]);
  });

  it('読めなかった小分けは控えず、次に読み直す', async () => {
    const s = storageWith(LV, 2);
    const late = s.data[chunkStorageKey(LV, 1)];
    delete s.data[chunkStorageKey(LV, 1)];
    const reuse = createChunkReuse();
    expect((await readChunkedComments(LV, 'main', reuse(LV, s.get))).complete).toBe(false);
    s.data[chunkStorageKey(LV, 1)] = late;
    const r = await readChunkedComments(LV, 'main', reuse(LV, s.get));
    expect(r.complete).toBe(true);
    expect(r.rows).toHaveLength(20);
  });

  it('配信が替わったら前の配信の控えを手放す', async () => {
    const a = storageWith(LV, 2);
    const b = storageWith('lv200', 1);
    const reuse = createChunkReuse();
    await readChunkedComments(LV, 'main', reuse(LV, a.get));
    expect((await readChunkedComments('lv200', 'main', reuse('lv200', b.get))).rows).toHaveLength(10);
    a.gets.length = 0;
    await readChunkedComments(LV, 'main', reuse(LV, a.get));
    expect(a.gets.flat()).toHaveLength(3);
  });
});
