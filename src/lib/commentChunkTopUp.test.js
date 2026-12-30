import { describe, expect, it, vi } from 'vitest';
import { extendRowsWithNewerChunks } from './commentChunkTopUp.js';
import { planAppendRowsAsChunks, chunkIndexKey } from './commentChunkStore.js';

const LV = 'lv1';
const rows = (from, n) => Array.from({ length: n }, (_, i) => ({ id: `c${from + i}`, liveId: LV, commentNo: String(from + i), text: `t${from + i}`, userId: 'u', capturedAt: 1_800_000_000_000 + from + i }));

/** 全件200行のチャンク + 畳み込みごとの小さなチャンク */
function store(...parts) {
  const bag = {};
  let index = { seqs: [], total: 0 };
  for (const p of parts) {
    const plan = planAppendRowsAsChunks(LV, index, p);
    Object.assign(bag, plan.writes);
    index = plan.index;
  }
  bag[chunkIndexKey(LV)] = index;
  const getMany = vi.fn(async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]])));
  return { bag, total: index.total, getMany };
}
const nos = (list) => list.map((r) => Number(r.commentNo));

describe('extendRowsWithNewerChunks(使い回す全件の続きだけ読む)', () => {
  it('★テールからチャンクへ畳まれた新しい行を足す。古いチャンクは読まない', async () => {
    const small = Array.from({ length: 20 }, (_, i) => rows(1001 + i * 3, 3));
    const s = store(rows(1, 1000), ...small);
    const out = await extendRowsWithNewerChunks(LV, rows(1, 1042), s.total, s.getMany);
    expect(nos(out)).toEqual(nos(rows(1, 1060)));
    expect(s.getMany.mock.calls.flat(2)).not.toContain('nls_cchunk_lv1_0');
  });
  it('足りている・読めないときは、同じ配列をそのまま返す', async () => {
    const s = store(rows(1, 10), rows(11, 5));
    const full = rows(1, 15);
    expect(await extendRowsWithNewerChunks(LV, full, s.total, s.getMany)).toBe(full);
    expect(s.getMany).not.toHaveBeenCalled();
    const part = rows(1, 10);
    delete s.bag.nls_cchunk_lv1_1;
    expect(await extendRowsWithNewerChunks(LV, part, s.total, s.getMany)).toBe(part);
    expect(await extendRowsWithNewerChunks(LV, part, s.total, async () => { throw new Error('busy'); })).toBe(part);
    expect(await extendRowsWithNewerChunks(LV, null, 5, s.getMany)).toBeNull();
  });

  it('読み足した新しいチャンクの中に画面の行と印付きの通信の行(ndgrUpgrade)が両方あっても二重にしない', async () => {
    const base = rows(1, 100);
    const dom101 = { id: 'c101', liveId: LV, commentNo: '101', text: 'abc', userId: 'u1', nickname: '画面名', capturedAt: 1_800_000_000_101 };
    const up101 = { id: 'c101u', liveId: LV, commentNo: '101', text: 'abc😀', userId: 'u1', vpos: 10100, arrivalCapture: 'ndgr', ndgrUpgrade: true, capturedAt: 1_800_000_000_100 };
    const s = store(base, [dom101], [up101]);
    const out = await extendRowsWithNewerChunks(LV, base, s.total, s.getMany);
    expect(out).toHaveLength(101);
    expect(out.filter((r) => r.commentNo === '101')).toEqual([
      expect.objectContaining({ id: 'c101', text: 'abc😀', nickname: '画面名', vpos: 10100 })
    ]);
    expect(out.some((r) => r.ndgrUpgrade === true)).toBe(false);
  });
});
