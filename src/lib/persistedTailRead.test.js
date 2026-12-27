import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readPersistedTail } from './persistedTailRead.js';

const KEY = 'nls_ctail_lv1';

describe('readPersistedTail: 「無かった」と「読めなかった」を分ける', () => {
  it('前の行を返す・無ければ空で始めてよい', async () => {
    expect(await readPersistedTail(KEY, async () => ({ [KEY]: [{ commentNo: '1' }] }))).toEqual({ ok: true, rows: [{ commentNo: '1' }] });
    expect(await readPersistedTail(KEY, async () => ({}))).toEqual({ ok: true, rows: [] });
  });

  it('時間切れ・例外・返事が空のときは ok:false(空のテールとして始めさせない)', async () => {
    const timedOut = Symbol('timeout');
    expect(await readPersistedTail(KEY, () => Promise.reject(timedOut))).toEqual({ ok: false, error: timedOut });
    expect((await readPersistedTail(KEY, () => { throw new Error('x'); })).ok).toBe(false);
    expect((await readPersistedTail(KEY, async () => undefined)).ok).toBe(false);
  });
});

describe('content-entry の配線: 前のテールが読めない間は書かず、届いた束を持ち直す', () => {
  const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  it('読めなければ、記録の状態を何も変えずに false で抜ける', () => {
    const fn = src.slice(src.indexOf('async function seedTailFromMain(lid)'));
    const bail = fn.indexOf('return false;');
    expect(bail).toBeGreaterThan(0);
    for (const change of ['liveChunkIndex = null', 'tailRowsBuffer = persistedTail', 'tailSeededLiveId = lid']) {
      expect(fn.indexOf(change), change).toBeGreaterThan(bail);
    }
  });

  it('始められなかったら、テールへ足す前に束を持ち直して抜ける', () => {
    const fn = src.slice(src.indexOf('async function flushBatchViaTail(batch)'));
    const guard = fn.slice(fn.indexOf('if (!seeded) {'), fn.indexOf('await bufferRowsToTail(batch)'));
    expect(guard).toMatch(/tag\(batch, lid\);\s*retainPersistRowsUntilWritten\(batch\);\s*return;/);
  });
});
