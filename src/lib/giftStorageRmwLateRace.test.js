import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 呼び出し順に1つずつ適用する保存先。各 set は外から決着させる。 */
function makeStore() {
  const store = { k: [] };
  /** @type {Array<{ items: any, ok: () => void, fail: () => void, settled: boolean }>} */
  const calls = [];
  let chain = Promise.resolve();
  const set = (items) => {
    /** @type {any} */
    const c = { items, settled: false };
    calls.push(c);
    const p = new Promise((res, rej) => {
      c.ok = () => { c.settled = true; res(); };
      c.fail = () => { c.settled = true; rej(new Error('QUOTA')); };
    });
    chain = chain.then(() => p).then(() => { Object.assign(store, items); }, () => {});
    return p;
  };
  return { store, calls, set, get: async (k) => ({ [k]: store[k] }) };
}
const add = (id) => (ex) => ({ next: ex.concat([{ id }]), storageTouched: true });
const ids = (rows) => rows.map((r) => r.id);
const settleRest = async (s) => {
  for (let i = 0; i < 6; i += 1) {
    for (const c of s.calls) if (!c.settled) c.ok();
    await sleep(40);
  }
};

describe('時間切れのまま終わっていないギフトの書き込みがあるとき', () => {
  it('A が先に断られ、書き直した A を、遅れて断られた B の書き直しが消さない', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    await rmw('k', add('B'));
    s.calls[0].fail();
    await sleep(120);
    s.calls[1].fail();
    await sleep(150);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('B が先に断られても、A と B が届いた順に残る', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    await rmw('k', add('B'));
    // B は A の書き込みが終わるまで書かないので、B の書き込みはまだ無い
    s.calls[1]?.fail();
    await sleep(120);
    s.calls[0].fail();
    await sleep(150);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('先に覚えている更新へ合流するときも、遅れた失敗を知らせる', async () => {
    const s = makeStore();
    const errs = [];
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'), () => errs.push('A'));
    const pb = rmw('k', add('B'), () => errs.push('B'));
    await sleep(5);
    s.calls[1]?.fail();
    await pb;
    await sleep(60);
    s.calls[0].fail();
    await sleep(150);
    await settleRest(s);
    expect(errs).toContain('A');
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('前の書き込みが終わらないままなら、待つのをやめて覚え、書き込みの列を止めない', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    const started = Date.now();
    await rmw('k', add('B'));
    expect(Date.now() - started).toBeLessThan(500);
    s.calls[0].ok();
    await sleep(200);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });
});
