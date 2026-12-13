import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { appendGiftEvents } from './giftEventStore.js';
import { STORAGE_OP_TIMED_OUT } from './storageOpTimeout.js';

/** get/set のたびに一度 macrotask へ譲る、chrome.storage.local 相当の非同期ストア。 */
function makeYieldingStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return {
    data,
    /** @param {string} key */
    get: async (key) => {
      await tick();
      return { [key]: data[key] };
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await tick();
      Object.assign(data, items);
    }
  };
}

const KEY = 'nls_gift_events_lv1';

describe('createGiftStorageRmw', () => {
  it('NDGR のギフトとコメント本文のギフトが同時に来ても、両方とも残る', async () => {
    const store = makeYieldingStore();
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    const ndgr = [{ userId: '111', nickname: 'A', itemId: 'g1', itemName: 'ハート', point: 100 }];
    const fromText = [{ userId: '', nickname: 'B', itemName: 'スター', point: 50 }];
    await Promise.all([
      rmw(KEY, (ex) => appendGiftEvents(ex, ndgr, Date.now())),
      rmw(KEY, (ex) => appendGiftEvents(ex, fromText, Date.now()))
    ]);
    const saved = /** @type {any[]} */ (store.data[KEY]);
    expect(saved.map((e) => e.nickname).sort()).toEqual(['A', 'B']);
  });

  it('同じ経路から立て続けに5件来ても、5件とも残る(コメント1バッチに複数ギフト)', async () => {
    const store = makeYieldingStore();
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    const calls = [1, 2, 3, 4, 5].map((n) =>
      rmw(KEY, (ex) =>
        appendGiftEvents(ex, [{ userId: '', nickname: `U${n}`, itemName: 'ハート', point: n }], Date.now())
      )
    );
    await Promise.all(calls);
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(5);
  });

  it('別のキーは互いを待たない', async () => {
    const order = /** @type {string[]} */ ([]);
    /** @type {(v?: unknown) => void} */
    let releaseA = () => {};
    const rmw = createGiftStorageRmw({
      get: (key) =>
        key === 'a' ? new Promise((r) => { releaseA = () => r({}); }) : Promise.resolve({}),
      set: async (items) => {
        order.push(Object.keys(items)[0]);
      },
      timeoutMs: 5000
    });
    const touch = () => ({ next: [1], storageTouched: true });
    const pa = rmw('a', touch);
    await rmw('b', touch);
    expect(order).toEqual(['b']);
    releaseA();
    await pa;
    expect(order).toEqual(['b', 'a']);
  });

  it('前の更新が失敗・timeout しても、次の更新は止まらない', async () => {
    const store = makeYieldingStore();
    let failNext = true;
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({
      get: async (key) => {
        if (failNext) {
          failNext = false;
          throw STORAGE_OP_TIMED_OUT;
        }
        return store.get(key);
      },
      set: store.set,
      timeoutMs: 5000
    });
    const inc = [{ userId: '', nickname: 'C', itemName: 'ハート', point: 1 }];
    await Promise.all([
      rmw(KEY, (ex) => appendGiftEvents(ex, inc, Date.now()), (e) => errors.push(e)),
      rmw(KEY, (ex) => appendGiftEvents(ex, inc, Date.now()), (e) => errors.push(e))
    ]);
    expect(errors).toEqual([]);
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(1);
  });

  it('timeout 以外のエラーは onError に渡す', async () => {
    const boom = new Error('boom');
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({
      get: async () => ({}),
      set: async () => {
        throw boom;
      },
      timeoutMs: 5000
    });
    await rmw(KEY, () => ({ next: [1], storageTouched: true }), (e) => errors.push(e));
    expect(errors).toEqual([boom]);
  });
});
