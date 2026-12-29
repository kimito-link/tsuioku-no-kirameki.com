import { describe, expect, it } from 'vitest';
import { createPersistCoalescer } from './persistThrottle.js';
import {
  createPersistRowLiveIdTags,
  normalizePersistLiveId,
  parkRowsForCapturedLive,
  partitionRowsByCapturedLiveId
} from './persistRowLiveIdRoute.js';
import { swBackfillStagedKey } from './swBackfillStaging.js';
import { foldSwBackfillStagingOnce } from './swBackfillStagingFold.js';
import { createLiveWriteChain } from './liveWriteChain.js';

/** chrome.storage.local の代わり(get/set だけ)。 */
function memoryStorage() {
  /** @type {Map<string, unknown>} */
  const bag = new Map();
  return {
    bag,
    get: async (/** @type {string} */ key) => (bag.has(key) ? JSON.parse(JSON.stringify(bag.get(key))) : undefined),
    set: async (/** @type {string} */ key, /** @type {unknown} */ value) => {
      bag.set(key, JSON.parse(JSON.stringify(value)));
    },
    remove: async (/** @type {string} */ key) => {
      bag.delete(key);
    }
  };
}

/**
 * content-entry.js の保存の流れを本物の部品で組む:
 *   persistCommentRows(印を付けてコアレッサへ) → コアレッサ → 書き込みの詰まり → flushBatchByCapturedLiveId
 *   (今の配信の行は記録へ・他の配信の行はその配信の取り置き nls_swbf_staged_<lv> へ)。
 */
function buildPipeline() {
  const storage = memoryStorage();
  const tags = createPersistRowLiveIdTags();
  /** @type {Record<string, Array<{ commentNo: string, text: string }>>} 配信ごとの記録 */
  const records = {};
  const state = { liveId: 'lv100', stall: /** @type {Promise<void>} */ (Promise.resolve()) };
  const writeCurrent = (/** @type {any[]} */ rows) => {
    if (!rows.length) return;
    const lid = normalizePersistLiveId(state.liveId);
    const list = (records[lid] ||= []);
    for (const r of rows) if (!list.some((x) => x.commentNo === r.commentNo)) list.push(r);
  };
  const coalescer = createPersistCoalescer(
    async (batch) => {
      await state.stall; // storage が詰まっている間、書き込みは待たされる
      const lid = normalizePersistLiveId(state.liveId);
      const { current, parked } = partitionRowsByCapturedLiveId(batch, lid, tags.lidOf);
      for (const [own, rows] of parked) {
        await parkRowsForCapturedLive({ lid: own, rows, storageKey: swBackfillStagedKey(own), storage, now: 1 });
      }
      writeCurrent(current);
    },
    0,
    0,
    async () => {}
  );
  const persist = (/** @type {any[]} */ rows) => {
    tags.tag(rows, state.liveId);
    coalescer.enqueue(rows);
    return true;
  };
  return { storage, tags, records, state, coalescer, persist };
}

describe('保存待ちの行は拾った配信の記録へ書く(配信を移った直後も混ぜない)', () => {
  it('lvA で拾った行が詰まっている間に lvB へ移っても、lvB の記録に入らず、lvA を開くと lvA の記録へ入る', async () => {
    const p = buildPipeline();
    /** @type {() => void} */
    let release = () => {};
    p.state.stall = new Promise((r) => { release = r; });
    p.persist([
      { commentNo: '1', text: 'lvA のコメント1' },
      { commentNo: '2', text: 'lvA のコメント2' }
    ]);
    const flushing = p.coalescer.flush();
    p.state.liveId = 'lv200'; // SPA の移動(再読み込みなし)
    p.persist([{ commentNo: '1', text: 'lvB のコメント1' }]);
    release();
    await flushing;
    await p.coalescer.flush();

    expect(p.records.lv200.map((r) => r.text)).toEqual(['lvB のコメント1']);
    expect(p.records.lv100).toBeUndefined();
    const staged = /** @type {any} */ (p.storage.bag.get('nls_swbf_staged_lv100'));
    expect(staged.rows.map((/** @type {any} */ r) => r.text)).toEqual(['lvA のコメント1', 'lvA のコメント2']);

    // lvA を開いたタブ: SW の取り置きと同じ畳み込みで記録へ入る(捨てない)
    p.state.liveId = 'lv100';
    const folded = await foldSwBackfillStagingOnce({
      lid: 'lv100',
      storage: p.storage,
      storageKey: swBackfillStagedKey('lv100'),
      persistRows: (rows) => p.persist(rows),
      flush: () => p.coalescer.flush()
    });
    expect(folded.outcome).toBe('done');
    expect(p.records.lv100.map((r) => r.text)).toEqual(['lvA のコメント1', 'lvA のコメント2']);
    expect(p.records.lv200.map((r) => r.text)).toEqual(['lvB のコメント1']);
    expect(p.storage.bag.has('nls_swbf_staged_lv100')).toBe(false);
  });

  it('時間切れの再投入(同じ行をもう一度)が移った後に来ても、最初に拾った配信のまま', async () => {
    const p = buildPipeline();
    const rows = [{ commentNo: '7', text: 'lvA の再投入' }];
    p.tags.tag(rows, 'lv100'); // persistCommentRowsImpl の入口で付く印
    p.state.liveId = 'lv200';
    p.persist(rows); // requeuePersistAfterStorageStall → persistCommentRows
    await p.coalescer.flush();
    expect(p.records.lv200).toBeUndefined();
    expect(/** @type {any} */ (p.storage.bag.get('nls_swbf_staged_lv100')).rows).toHaveLength(1);
  });

  it('同時に取り置くと、両方のコメントが残る', async () => {
    const storage = memoryStorage();
    let active = 0;
    let maxActive = 0;
    const rawGet = storage.get;
    storage.get = async (key) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 20));
      try {
        return await rawGet(key);
      } finally {
        active -= 1;
      }
    };
    const enqueue = createLiveWriteChain();
    const park = (rows, now) => enqueue('lv100', () => parkRowsForCapturedLive({
      lid: 'lv100',
      rows,
      storageKey: swBackfillStagedKey('lv100'),
      storage,
      now
    }));
    await Promise.all([
      park([{ commentNo: '1', text: 'タブA' }], 1),
      park([{ commentNo: '2', text: 'タブB' }], 2)
    ]);
    expect(maxActive).toBe(1);
    const staged = /** @type {any} */ (storage.bag.get('nls_swbf_staged_lv100'));
    expect(staged.rows.map((/** @type {any} */ r) => r.text).sort()).toEqual(['タブA', 'タブB']);
  });

  it('取り置きは既にある行(SW の取り置き)を消さずに足す', async () => {
    const storage = memoryStorage();
    await storage.set('nls_swbf_staged_lv100', { v: 1, lid: 'lv100', rows: [{ commentNo: '5', text: 'SW' }], stopReason: 'reached_start', done: 1, ts: 0 });
    const n = await parkRowsForCapturedLive({ lid: 'LV100', rows: [{ commentNo: '6', text: '移る前' }], storageKey: swBackfillStagedKey('lv100'), storage, now: 9 });
    expect(n).toBe(2);
    const staged = /** @type {any} */ (storage.bag.get('nls_swbf_staged_lv100'));
    expect(staged.rows.map((/** @type {any} */ r) => r.text)).toEqual(['SW', '移る前']);
    expect(staged.stopReason).toBe('reached_start');
  });

  it('印の無い行は今の配信の行(従来どおり)、印は最初の配信を守る', () => {
    const tags = createPersistRowLiveIdTags();
    const a = { commentNo: '1' };
    const b = { commentNo: '2' };
    const c = { commentNo: '3' };
    tags.tag([a], 'LV1');
    tags.tag([a, b], 'lv2');
    const { current, parked } = partitionRowsByCapturedLiveId([a, b, c], 'lv2', tags.lidOf);
    expect(current).toEqual([b, c]);
    expect([...parked.entries()]).toEqual([['lv1', [a]]]);
  });
});
