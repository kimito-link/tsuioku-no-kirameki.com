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
      timeoutMs: 5000,
      readRetryDelaysMs: [0, 0]
    });
    const inc = [{ userId: '', nickname: 'C', itemName: 'ハート', point: 1 }];
    await Promise.all([
      rmw(KEY, (ex) => appendGiftEvents(ex, inc, Date.now()), (e) => errors.push(e)),
      rmw(KEY, (ex) => appendGiftEvents(ex, inc, Date.now()), (e) => errors.push(e))
    ]);
    expect(errors).toEqual([]);
    // 2026-12-16: 以前は 1(読み込みが timeout した1件目が消えていた)。同じ物の2回投げは両方残るのが正しい。
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(2);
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

// ─────────────────────────────────────────────────────────────────────────────
// 2026-12-14: 読み書きの待ち時間がばらばらでも、同じキーへの更新が1件も消えないことを乱数で確かめる。動作は変えていない。
// ─────────────────────────────────────────────────────────────────────────────

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** get/set の待ち時間が毎回ばらばら(0〜3ms)のストア。書いた回数も数える。 */
function makeJitteryStore(seed, initial = {}) {
  const rnd = seededRandom(seed);
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
  const wait = () => new Promise((r) => setTimeout(r, Math.floor(rnd() * 4)));
  const store = {
    data,
    sets: 0,
    /** @param {string} key */
    get: async (key) => {
      await wait();
      return { [key]: structuredClone(data[key]) };
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await wait();
      store.sets += 1;
      Object.assign(data, structuredClone(items));
    }
  };
  return store;
}

describe('createGiftStorageRmw: 待ち時間がばらばらでも消えない・二重にならない', () => {
  it('★同時に20件(再送まじり)来ても、別の投げは全部残り、再送は足されない・並びは来た順', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const store = makeJitteryStore(seed);
      const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
      const rnd = seededRandom(seed + 100);
      const ids = Array.from({ length: 20 }, () => `m${Math.floor(rnd() * 12)}`);
      await Promise.all(
        ids.map((id) =>
          rmw(KEY, (ex) => appendGiftEvents(ex, [{ userId: '1', nickname: 'A', itemId: 'g', itemName: 'ハート', point: 1, messageId: id }], Date.now()))
        )
      );
      const saved = /** @type {any[]} */ (store.data[KEY]);
      expect(saved.map((e) => e.messageId), `seed=${seed}`).toEqual([...new Set(ids)]);
    }
  });

  it('★2つの配信のキーが入り乱れても、それぞれの配信の更新が全部残る', async () => {
    const store = makeJitteryStore(42);
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    const keys = ['nls_gift_events_lvA', 'nls_gift_events_lvB'];
    const calls = [];
    for (let i = 0; i < 16; i += 1) {
      const key = keys[i % 2];
      calls.push(rmw(key, (ex) => appendGiftEvents(ex, [{ userId: '', nickname: `N${i}`, itemName: 'ハート', point: i }], Date.now())));
    }
    await Promise.all(calls);
    expect(/** @type {any[]} */ (store.data[keys[0]]).map((e) => e.nickname)).toEqual(['N0', 'N2', 'N4', 'N6', 'N8', 'N10', 'N12', 'N14']);
    expect(/** @type {any[]} */ (store.data[keys[1]]).map((e) => e.nickname)).toEqual(['N1', 'N3', 'N5', 'N7', 'N9', 'N11', 'N13', 'N15']);
  });

  it('変える物が無い(storageTouched=false)ときは書かない', async () => {
    const store = makeJitteryStore(7, { [KEY]: [{ messageId: 'x' }] });
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    await rmw(KEY, (ex) => ({ next: ex, storageTouched: false }));
    expect(store.sets).toBe(0);
  });

  it('保存されていた値が配列でない(壊れた値)ときは空として読み、新しい記録で直す', async () => {
    const store = makeJitteryStore(8, { [KEY]: 'broken' });
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    /** @type {unknown} */
    let seen;
    await rmw(KEY, (ex) => {
      seen = ex;
      return appendGiftEvents(ex, [{ userId: '1', itemId: 'g', itemName: 'ハート', point: 1 }], Date.now());
    });
    expect(seen).toEqual([]);
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(1);
  });

  it('統合が投げても onError に渡し、あとの更新は止まらない', async () => {
    const store = makeJitteryStore(9);
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    const errors = /** @type {unknown[]} */ ([]);
    const boom = new Error('merge failed');
    await Promise.all([
      rmw(KEY, () => { throw boom; }, (e) => errors.push(e)),
      rmw(KEY, (ex) => appendGiftEvents(ex, [{ userId: '2', itemId: 'g', itemName: 'ハート', point: 1 }], Date.now()), (e) => errors.push(e))
    ]);
    expect(errors).toEqual([boom]);
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(1);
  });

  it('書き込みが timeout しても静かに諦め(onError に出さない)、次の更新は書ける', async () => {
    const store = makeJitteryStore(10);
    let failSet = true;
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({
      get: store.get,
      set: async (items) => {
        if (failSet) {
          failSet = false;
          throw STORAGE_OP_TIMED_OUT;
        }
        return store.set(items);
      },
      timeoutMs: 5000
    });
    const inc = (n) => (ex) => appendGiftEvents(ex, [{ userId: '', nickname: n, itemName: 'ハート', point: 1 }], Date.now());
    await Promise.all([rmw(KEY, inc('first'), (e) => errors.push(e)), rmw(KEY, inc('second'), (e) => errors.push(e))]);
    expect(errors).toEqual([]);
    // 時間切れでも印が残っていなければ、その書き込みは着いていない。次の更新と一緒に残す
    expect(/** @type {any[]} */ (store.data[KEY]).map((e) => e.nickname)).toEqual(['first', 'second']);
  });

  it('返された Promise が終わった時点で書き込みは済んでいる(続けて読めば見える)', async () => {
    const store = makeJitteryStore(11);
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    await rmw(KEY, (ex) => appendGiftEvents(ex, [{ userId: '3', itemId: 'g', itemName: 'ハート', point: 1 }], Date.now()));
    const bag = await store.get(KEY);
    expect(/** @type {any[]} */ (bag[KEY])).toHaveLength(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2026-12-16: 読み込みが timeout したギフトは、次のギフトでは書かれない(次のギフトは自分の分だけを足す)。
//   以前は timeout を「静かに諦め」ていたので、共有 storage が詰まった数秒のあいだに届いたギフトが
//   記録から跡形もなく消えていた。読み込みの timeout は何も書いていないので、読み直してやり直す。
// ─────────────────────────────────────────────────────────────────────────────

describe('createGiftStorageRmw: 読み込みが timeout したギフトを消さない', () => {
  it('★読み込みが1回 timeout しても、そのギフトは読み直して保存される(次のギフトも残る)', async () => {
    const store = makeYieldingStore();
    let failGets = 1;
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({
      get: async (key) => {
        if (failGets > 0) {
          failGets -= 1;
          throw STORAGE_OP_TIMED_OUT;
        }
        return store.get(key);
      },
      set: store.set,
      timeoutMs: 5000,
      readRetryDelaysMs: [0, 0]
    });
    const inc = (n) => (ex) => appendGiftEvents(ex, [{ userId: '1', nickname: 'A', itemId: 'g', itemName: 'ハート', point: 100, messageId: n }], Date.now());
    await Promise.all([rmw(KEY, inc('m1'), (e) => errors.push(e)), rmw(KEY, inc('m2'), (e) => errors.push(e))]);
    expect(errors).toEqual([]);
    expect(/** @type {any[]} */ (store.data[KEY]).map((e) => e.messageId)).toEqual(['m1', 'm2']);
  });

  it('★読み込みが何度やり直しても timeout するときは、黙らず onError に知らせる(画面の「保存に失敗しました」)', async () => {
    const errors = /** @type {unknown[]} */ ([]);
    let gets = 0;
    let sets = 0;
    const rmw = createGiftStorageRmw({
      get: async () => {
        gets += 1;
        throw STORAGE_OP_TIMED_OUT;
      },
      set: async () => {
        sets += 1;
      },
      timeoutMs: 5000,
      readRetryDelaysMs: [0, 0]
    });
    await rmw(KEY, () => ({ next: [1], storageTouched: true }), (e) => errors.push(e));
    expect(gets).toBe(3);
    expect(sets).toBe(0);
    expect(errors).toHaveLength(1);
    expect(String(/** @type {Error} */ (errors[0]).message)).toContain('ギフト');
  });
});
