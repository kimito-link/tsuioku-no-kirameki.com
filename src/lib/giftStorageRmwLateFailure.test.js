import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { giftEventsArchiveKeyForEventsKey } from './giftEventsArchive.js';

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'nls_gift_events_lv1';

/**
 * chrome.storage と同じく、読み書きを頼んだ順に1つずつ行う保存先(実物の Chrome で、待たずに出した書き込みの直後の読みが、40回とも新しい値を返した)。
 * @param {Array<{ ms?: number, fail?: boolean }>} plan 書き込みごとの、かかる時間と断るかどうか。無い分はすぐ書ける
 */
function makeStore(plan) {
  /** @type {Record<string, any>} */
  const data = {};
  /** @type {any[]} */
  const writes = [];
  /** @type {Promise<any>} */
  let chain = Promise.resolve();
  const inOrder = (/** @type {() => any} */ job) => {
    const run = chain.then(job);
    chain = run.catch(() => {});
    return run;
  };
  return {
    data,
    writes,
    get: (/** @type {string} */ k) => inOrder(async () => ({ [k]: data[k] })),
    set: (/** @type {Record<string, any>} */ items) => {
      const { ms = 0, fail = false } = plan[writes.length] ?? {};
      writes.push(items);
      return inOrder(async () => {
        await sleep(ms);
        if (fail) throw new Error('Resource::kQuotaBytes quota exceeded');
        Object.assign(data, structuredClone(items));
      });
    }
  };
}

const add = (/** @type {string} */ id, /** @type {any[] | undefined} */ overflow = undefined) => (/** @type {any[]} */ ex) => ({ next: ex.concat([{ id }]), storageTouched: true, overflow });
const ids = (/** @type {any[]} */ rows) => rows.map((r) => r.id);
/** @param {ReturnType<typeof makeStore>} s */
const makeRmw = (s) => createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 40, readRetryDelaysMs: [5], unwrittenRetryDelaysMs: [20] });

describe('ギフトの書き込みが時間切れのあとで断られたとき', () => {
  it('覚えておいて書き直し、失敗を1度知らせる', async () => {
    const s = makeStore([{ ms: 80, fail: true }]);
    /** @type {any[]} */
    const errors = [];
    await makeRmw(s)(KEY, add('A'), (e) => errors.push(e));
    await sleep(300);
    expect(ids(s.data[KEY])).toEqual(['A']);
    expect(errors.map((e) => e.message)).toEqual(['Resource::kQuotaBytes quota exceeded']);
  });

  it('時間切れのあとで書けていたら、書き直さない(二重にしない)', async () => {
    const s = makeStore([{ ms: 80 }]);
    await makeRmw(s)(KEY, add('A'));
    await sleep(300);
    expect(s.writes.length).toBe(1);
    expect(ids(s.data[KEY])).toEqual(['A']);
  });

  it('断られるのを待つ間に読めずに覚えた次のギフトも、1件ずつ残る', async () => {
    const s = makeStore([{ ms: 400, fail: true }]);
    const rmw = makeRmw(s);
    await rmw(KEY, add('A'));
    await rmw(KEY, add('B'));
    await rmw(KEY, add('C'));
    await sleep(700);
    expect(ids(s.data[KEY]).sort()).toEqual(['A', 'B', 'C']);
  });

  it('続けて2回断られても、どちらも残る', async () => {
    const s = makeStore([{ ms: 60, fail: true }, { ms: 60, fail: true }]);
    const rmw = makeRmw(s);
    await rmw(KEY, add('A'));
    await rmw(KEY, add('B'));
    await sleep(500);
    expect(ids(s.data[KEY]).sort()).toEqual(['A', 'B']);
  });

  it('あふれた分も、置き場へ1度だけ入る', async () => {
    const s = makeStore([{ ms: 80, fail: true }]);
    await makeRmw(s)(KEY, add('A', [{ id: 'old', capturedAt: 1 }]));
    await sleep(300);
    expect(ids(s.data[KEY])).toEqual(['A']);
    expect(JSON.stringify(s.data[giftEventsArchiveKeyForEventsKey(KEY)]).split('"old"').length - 1).toBe(1);
  });
});
