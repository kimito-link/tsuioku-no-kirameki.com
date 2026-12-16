import { describe, expect, it } from 'vitest';
import { readAllCommentsForLive } from './readAllCommentsForLive.js';
import { parkRowsForCapturedLive } from './persistRowLiveIdRoute.js';
import {
  SW_BACKFILL_STAGED_ROWS_MAX,
  buildSwBackfillStagedWrite,
  isSwBackfillStagedForLive,
  swBackfillStagedKey,
  swBackfillStagedSpillKeys
} from './swBackfillStaging.js';
import { foldSwBackfillStagingOnce, planSwBackfillStagingAfterFold } from './swBackfillStagingFold.js';

/**
 * 取り置き(nls_swbf_staged_<lv>)は 1 配信 30,000 行までで、超えると古い行を黙って捨てていた。
 *   SW が大きな配信の過去ログを遡って取り置く(タブが閉じている間)と、30,000 行より古い分が
 *   記録にも書き出しにも出なくなっていた。30,000 行の上限は残す(このキーは書き足すたびに読み直して
 *   丸ごと書き直す=大きくすると毎回の書き込みが重くなる)。あふれた古い行は書き直さない別の鍵
 *   (nls_swbf_staged_<lv>__spill_…)へ1回だけ書き、取り置き本体がその鍵を覚える。
 */

const LV = 'lv777';
const KEY = swBackfillStagedKey(LV);
const NOW = 1_700_000_000_000;

function memoryStorage() {
  /** @type {Map<string, unknown>} */
  const bag = new Map();
  const clone = (/** @type {unknown} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  return {
    bag,
    get: async (/** @type {string} */ key) => clone(bag.get(key)),
    set: async (/** @type {string} */ key, /** @type {unknown} */ value) => {
      bag.set(key, clone(value));
    },
    remove: async (/** @type {string} */ key) => {
      bag.delete(key);
    },
    getMany: async (/** @type {string[]} */ keys) => {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (bag.has(k)) out[k] = clone(bag.get(k));
      return out;
    }
  };
}

/** @param {number} no */
const row = (no) => ({ commentNo: String(no), text: `c${no}`, userId: `u${no}`, liveId: LV, capturedAt: NOW - 3_600_000 + no });
/** @param {number} from @param {number} to */
const rows = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i));
/** @param {unknown[]} list */
const nos = (list) => new Set(list.map((r) => String(/** @type {any} */ (r).commentNo)));

describe('★取り置きは 30,000 行を超えても黙って捨てない', () => {
  it('30,000 + 100 行を取り置いても、書き出し(読む側)に 30,100 行すべて出る', async () => {
    const storage = memoryStorage();
    await parkRowsForCapturedLive({ lid: LV, rows: rows(1, 30_000), storageKey: KEY, storage, now: NOW });
    await parkRowsForCapturedLive({ lid: LV, rows: rows(30_001, 30_100), storageKey: KEY, storage, now: NOW + 1 });
    const base = /** @type {any} */ (storage.bag.get(KEY));
    // 書き直す本体は 30,000 行のまま(毎回の書き込みを重くしない)
    expect(base.rows).toHaveLength(SW_BACKFILL_STAGED_ROWS_MAX);
    const read = await readAllCommentsForLive(LV, { readAllFromCommentDb: async () => null, getMany: storage.getMany, nowMs: NOW });
    expect(nos(read).size).toBe(30_100);
  });

  it('畳み込み(記録へ入れる)も、あふれた分を含めて 30,100 行すべて入れ、取り置きを片付ける', async () => {
    const storage = memoryStorage();
    await parkRowsForCapturedLive({ lid: LV, rows: rows(1, 30_000), storageKey: KEY, storage, now: NOW });
    await parkRowsForCapturedLive({ lid: LV, rows: rows(30_001, 30_100), storageKey: KEY, storage, now: NOW + 1 });
    /** @type {Set<string>} */
    const persisted = new Set();
    let maxBatch = 0;
    for (let i = 0; i < 10; i++) {
      const r = await foldSwBackfillStagingOnce({
        lid: LV,
        storage,
        storageKey: KEY,
        persistRows: (batch) => {
          maxBatch = Math.max(maxBatch, batch.length);
          for (const x of batch) persisted.add(String(/** @type {any} */ (x).commentNo));
          return true;
        },
        flush: async () => {}
      });
      if (r.outcome === 'done' || r.outcome === 'empty') break;
    }
    expect(persisted.size).toBe(30_100);
    // 1回に畳み込むのは今までどおり 30,000 行まで
    expect(maxBatch).toBeLessThanOrEqual(SW_BACKFILL_STAGED_ROWS_MAX);
    expect([...storage.bag.keys()]).toEqual([]);
  });
});

describe('buildSwBackfillStagedWrite(あふれた分は別の鍵へ1回だけ書く)', () => {
  it('30,000 行の本体に 100 行足すと、古い 100 行が spill の鍵へ移り、本体がその鍵を覚える', () => {
    const existing = buildSwBackfillStagedWrite({ lid: LV, existingStaged: null, newRows: rows(1, 30_000), stopReason: '', now: NOW }).payload;
    const { payload, items } = buildSwBackfillStagedWrite({ lid: LV, existingStaged: existing, newRows: rows(30_001, 30_100), stopReason: 'x', now: NOW + 5, spillSuffix: 'a' });
    const spillKey = `${KEY}__spill_a`;
    expect(payload.rows).toHaveLength(SW_BACKFILL_STAGED_ROWS_MAX);
    expect(payload.spills).toEqual([spillKey]);
    expect(Object.keys(items).sort()).toEqual([KEY, spillKey].sort());
    expect(items[KEY]).toBe(payload);
    const spill = /** @type {any} */ (items[spillKey]);
    expect(spill.rows.map((/** @type {any} */ r) => r.commentNo)).toEqual(rows(1, 100).map((r) => r.commentNo));
  });

  it('あふれなければ鍵は本体だけ・spills 欄も付けない(今までの形のまま)', () => {
    const { payload, items } = buildSwBackfillStagedWrite({ lid: LV, existingStaged: null, newRows: rows(1, 3), stopReason: '', now: NOW });
    expect(Object.keys(items)).toEqual([KEY]);
    expect('spills' in payload).toBe(false);
  });

  it('既に覚えている spill の鍵は次の書き込みでも引き継ぐ(本体の行が空でも取り置きとして有効)', () => {
    const prev = { v: 1, lid: LV, rows: [], stopReason: '', done: 1, ts: 1, spills: [`${KEY}__spill_a`, 'nls_other_key'] };
    expect(isSwBackfillStagedForLive(prev, LV)).toBe(true);
    // 他の鍵の名前は spill として読まない
    expect(swBackfillStagedSpillKeys(prev, LV)).toEqual([`${KEY}__spill_a`]);
    const { payload } = buildSwBackfillStagedWrite({ lid: LV, existingStaged: prev, newRows: rows(1, 2), stopReason: '', now: NOW });
    expect(payload.spills).toEqual([`${KEY}__spill_a`]);
  });

  it('畳み込みの後、読んだ後に足された spill の鍵は消さずに残す', () => {
    const current = { v: 1, lid: LV, rows: [row(1)], stopReason: '', done: 1, ts: 1, spills: [`${KEY}__spill_new`] };
    const plan = planSwBackfillStagingAfterFold({ lid: LV, foldedIdentities: new Set(['n:1']), current });
    expect(plan).toMatchObject({ action: 'write', payload: { rows: [], spills: [`${KEY}__spill_new`] } });
  });
});

describe('spill と本体に同じ番号があるとき', () => {
  it('読む側は1行だけ出す(本体の新しい方)', async () => {
    const storage = memoryStorage();
    const spillKey = `${KEY}__spill_a`;
    storage.bag.set(spillKey, { v: 1, lid: LV, rows: [row(1), row(2)], ts: 1 });
    storage.bag.set(KEY, { v: 1, lid: LV, rows: [{ ...row(2), text: '新' }, row(3)], stopReason: '', done: 1, ts: 2, spills: [spillKey] });
    const read = await readAllCommentsForLive(LV, { readAllFromCommentDb: async () => null, getMany: storage.getMany, nowMs: NOW });
    expect(read.map((r) => /** @type {any} */ (r).commentNo).sort()).toEqual(['1', '2', '3']);
    expect(read.find((r) => /** @type {any} */ (r).commentNo === '2').text).toBe('新');
  });
});
