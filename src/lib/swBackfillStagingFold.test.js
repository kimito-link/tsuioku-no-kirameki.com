import { describe, expect, it } from 'vitest';
import {
  buildSwBackfillStagedPayload,
  swBackfillStagedKey
} from './swBackfillStaging.js';
import {
  foldSwBackfillStagingOnce,
  planSwBackfillStagingAfterFold,
  swBackfillStagedRowIdentity
} from './swBackfillStagingFold.js';

const LID = 'lv350000001';
const KEY = swBackfillStagedKey(LID);

/** chrome.storage.local の get/set/remove だけを真似る(値は JSON 往復でコピー)。 */
function createFakeStorage(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = JSON.parse(JSON.stringify(initial));
  const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  return {
    data,
    get: async (key) => copy(data[key]),
    set: async (key, value) => {
      data[key] = copy(value);
    },
    remove: async (key) => {
      delete data[key];
    }
  };
}

/** SW の writeStagedRows と同じ read-merge-write を同期的に再現する。 */
function swWriteStaged(storage, newRows, now = 2000) {
  storage.data[KEY] = JSON.parse(
    JSON.stringify(
      buildSwBackfillStagedPayload({
        lid: LID,
        existingStaged: storage.data[KEY],
        newRows,
        stopReason: '',
        now
      })
    )
  );
}

const rowsOf = (...nos) => nos.map((n) => ({ commentNo: String(n), text: `c${n}` }));

describe('swBackfillStagedRowIdentity', () => {
  it('commentNo があれば commentNo(trim)で同一視する', () => {
    expect(swBackfillStagedRowIdentity({ commentNo: ' 7 ', text: 'a' })).toBe(
      swBackfillStagedRowIdentity({ commentNo: 7, text: 'b' })
    );
  });

  it('commentNo が無い行は中身で区別する', () => {
    expect(swBackfillStagedRowIdentity({ text: 'a' })).not.toBe(
      swBackfillStagedRowIdentity({ text: 'b' })
    );
  });
});

describe('planSwBackfillStagingAfterFold', () => {
  const folded = new Set(rowsOf(1, 2).map(swBackfillStagedRowIdentity));

  it('畳み込んだ行しか残っていなければ消す', () => {
    const current = { v: 1, lid: LID, rows: rowsOf(1, 2), stopReason: '', done: 1, ts: 1 };
    expect(planSwBackfillStagingAfterFold({ lid: LID, foldedIdentities: folded, current }))
      .toEqual({ action: 'remove', remaining: 0 });
  });

  it('読んだ後に足された行だけを書き戻す(ほかの欄はそのまま)', () => {
    const current = { v: 1, lid: LID, rows: rowsOf(1, 2, 3), stopReason: 'x', done: 1, ts: 9 };
    const plan = planSwBackfillStagingAfterFold({ lid: LID, foldedIdentities: folded, current });
    expect(plan.action).toBe('write');
    expect(plan.remaining).toBe(1);
    expect(plan.payload).toEqual({ ...current, rows: rowsOf(3) });
  });

  it('畳み込んだ行が1件も無ければ触らない', () => {
    const current = { v: 1, lid: LID, rows: rowsOf(5), stopReason: '', done: 1, ts: 1 };
    expect(planSwBackfillStagingAfterFold({ lid: LID, foldedIdentities: folded, current }))
      .toEqual({ action: 'none', remaining: 1 });
  });

  it('キーが無い・別の live・壊れた値なら触らない', () => {
    for (const current of [undefined, null, { v: 1, lid: 'lv9', rows: rowsOf(1) }, { v: 1, lid: LID, rows: 'x' }]) {
      expect(planSwBackfillStagingAfterFold({ lid: LID, foldedIdentities: folded, current }).action)
        .toBe('none');
    }
  });
});

describe('foldSwBackfillStagingOnce', () => {
  it('flush 中に SW が書いた行は消さずに残り、次の畳み込みで記録される', async () => {
    const storage = createFakeStorage();
    swWriteStaged(storage, rowsOf(1, 2, 3), 1000);
    /** @type {object[]} */
    const persisted = [];
    let swWritesDuringFlush = 1;
    const deps = {
      lid: LID,
      storage,
      storageKey: KEY,
      persistRows: (rows) => {
        persisted.push(...rows);
        return true;
      },
      flush: async () => {
        // 正本への書き込み(~1.5秒)の最中に SW が次の 2.5秒分を取り置きへ書く。
        if (swWritesDuringFlush-- > 0) swWriteStaged(storage, rowsOf(4, 5), 2000);
      }
    };

    const first = await foldSwBackfillStagingOnce(deps);
    expect(first).toEqual({ outcome: 'remainder', folded: 3, remaining: 2 });
    expect(storage.data[KEY].rows.map((r) => r.commentNo)).toEqual(['4', '5']);

    const second = await foldSwBackfillStagingOnce(deps);
    expect(second).toEqual({ outcome: 'done', folded: 2, remaining: 0 });
    expect(KEY in storage.data).toBe(false);
    expect(persisted.map((r) => r.commentNo)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('記録の関門で落とされたら取り置きを消さない(flush もしない)', async () => {
    const storage = createFakeStorage();
    swWriteStaged(storage, rowsOf(1, 2), 1000);
    const before = JSON.parse(JSON.stringify(storage.data[KEY]));
    let flushed = 0;
    const result = await foldSwBackfillStagingOnce({
      lid: LID,
      storage,
      storageKey: KEY,
      persistRows: () => false,
      flush: async () => {
        flushed += 1;
      }
    });
    expect(result).toEqual({ outcome: 'rejected', folded: 0, remaining: 2 });
    expect(storage.data[KEY]).toEqual(before);
    expect(flushed).toBe(0);
  });

  it('flush が失敗したら取り置きを消さない', async () => {
    const storage = createFakeStorage();
    swWriteStaged(storage, rowsOf(1), 1000);
    await expect(
      foldSwBackfillStagingOnce({
        lid: LID,
        storage,
        storageKey: KEY,
        persistRows: () => true,
        flush: async () => {
          throw new Error('write failed');
        }
      })
    ).rejects.toThrow('write failed');
    expect(storage.data[KEY].rows).toHaveLength(1);
  });

  it('persist が行に印を足しても(commentNo 無しの行でも)畳み込み済みと分かる', async () => {
    const storage = createFakeStorage();
    swWriteStaged(storage, [{ text: 'no-number' }, { commentNo: '1', text: 'a' }], 1000);
    const result = await foldSwBackfillStagingOnce({
      lid: LID,
      storage,
      storageKey: KEY,
      persistRows: (rows) => {
        for (const r of rows) r.arrivalSource = 'backfill';
        return true;
      },
      flush: async () => {}
    });
    expect(result.outcome).toBe('done');
    expect(KEY in storage.data).toBe(false);
  });

  it('同じ commentNo を SW が書き直しても(再走)二重には残さない', async () => {
    const storage = createFakeStorage();
    swWriteStaged(storage, rowsOf(1, 2), 1000);
    const result = await foldSwBackfillStagingOnce({
      lid: LID,
      storage,
      storageKey: KEY,
      persistRows: () => true,
      flush: async () => {
        swWriteStaged(storage, [{ commentNo: '2', text: 'again' }, ...rowsOf(3)], 2000);
      }
    });
    expect(result).toEqual({ outcome: 'remainder', folded: 2, remaining: 1 });
    expect(storage.data[KEY].rows.map((r) => r.commentNo)).toEqual(['3']);
  });

  it('取り置きが無ければ何もしない', async () => {
    const storage = createFakeStorage();
    let persistCalls = 0;
    const result = await foldSwBackfillStagingOnce({
      lid: LID,
      storage,
      storageKey: KEY,
      persistRows: () => {
        persistCalls += 1;
        return true;
      },
      flush: async () => {}
    });
    expect(result).toEqual({ outcome: 'empty', folded: 0, remaining: 0 });
    expect(persistCalls).toBe(0);
  });
});
