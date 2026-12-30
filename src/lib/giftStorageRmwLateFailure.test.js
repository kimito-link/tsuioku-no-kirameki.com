import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('ギフトの書き込みが時間切れのあとで断られたとき', () => {
  it('あとで容量切れなどで断られたら、覚えておいて書き直す', async () => {
    const store = { k: [] };
    let calls = 0;
    let errors = 0;
    const rmw = createGiftStorageRmw({
      get: async (k) => ({ [k]: store[k] }),
      set: async (items) => {
        calls += 1;
        if (calls === 1) {
          await sleep(60);
          throw new Error('Resource::kQuotaBytes quota exceeded');
        }
        Object.assign(store, items);
      },
      timeoutMs: 20,
      unwrittenRetryDelaysMs: [10]
    });
    await rmw('k', (ex) => ({ next: ex.concat([{ id: 'A' }]), storageTouched: true }), () => { errors += 1; });
    await sleep(250);
    expect(store.k).toEqual([{ id: 'A' }]);
    expect(errors).toBe(1);
  });

  it('時間切れのあとで書けていたら、書き直さない(二重にしない)', async () => {
    const store = { k: [] };
    let calls = 0;
    const rmw = createGiftStorageRmw({
      get: async (k) => ({ [k]: store[k] }),
      set: async (items) => {
        calls += 1;
        await sleep(60);
        Object.assign(store, items);
      },
      timeoutMs: 20,
      unwrittenRetryDelaysMs: [10]
    });
    await rmw('k', (ex) => ({ next: ex.concat([{ id: 'A' }]), storageTouched: true }));
    await sleep(250);
    expect(calls).toBe(1);
    expect(store.k).toEqual([{ id: 'A' }]);
  });
});
