import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { giftEventsArchiveKeyForEventsKey } from './giftEventsArchive.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeStore() {
  const store = {};
  const calls = [];
  let chain = Promise.resolve();
  const set = (items) => {
    const c = { items, settled: false };
    calls.push(c);
    const p = new Promise((res, rej) => {
      c.ok = () => { if (c.settled) return; c.settled = true; res(); };
      c.fail = () => { if (c.settled) return; c.settled = true; rej(new Error('QUOTA')); };
    });
    chain = chain.then(() => p).then(() => { Object.assign(store, items); }, () => {});
    return p;
  };
  const get = async (k) => ({ [k]: store[k] });
  return { store, calls, set, get };
}
const add = (id) => (ex) => ({ next: (Array.isArray(ex) ? ex : []).concat([{ id }]), storageTouched: true });
const addOverflow = (id) => (ex) => ({ next: (Array.isArray(ex) ? ex : []).concat([{ id }]), storageTouched: true, overflow: [{ id: 'old-' + id }] });
const ids = (rows) => (Array.isArray(rows) ? rows.map((r) => r.id) : []);
const settleRest = async (s) => {
  for (let i = 0; i < 8; i += 1) {
    for (const c of s.calls) if (!c.settled) c.ok();
    await sleep(30);
  }
};

describe('ギフトの時間切れ書き込みと、そのあとの書き込み', () => {
  it('置き場つきの書き込みが返事をしないまま書けていても、次のギフトは書ける', async () => {
    const s = makeStore();
    const key = 'nls_gift_events_lv1';
    const archive = giftEventsArchiveKeyForEventsKey(key);
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw(key, addOverflow('A'));
    expect(s.calls[0].items[archive]).toBeTruthy();
    // 返事は来ないが、実際には書けている
    s.calls[0].ok();
    await sleep(40);
    await rmw(key, add('B'));
    await sleep(120);
    await settleRest(s);
    expect(ids(s.store[key])).toEqual(['A', 'B']);
  });

  it('次のギフトが待っている間に前の書き込みが断られても、届いた順に残る', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 40, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    const pb = rmw('k', add('B'));
    await sleep(10);
    s.calls[0].fail();
    await pb;
    await sleep(150);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('前の書き込みが返事もせず書けてもいないときは、一度だけ知らせて次のギフトを書く', async () => {
    const s = makeStore();
    const errs = [];
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'), (e) => errs.push(String(e && e.message || e)));
    const started = Date.now();
    await rmw('k', add('B'), (e) => errs.push(String(e && e.message || e)));
    expect(Date.now() - started).toBeLessThan(500);
    await sleep(80);
    await rmw('k', add('C'), (e) => errs.push(String(e && e.message || e)));
    await sleep(80);
    expect(errs.filter((m) => m.includes('前の書き込み')).length).toBe(1);
    // A はまだ着いていない。B と C は止まらず、A も一緒に書く
    for (const c of s.calls) if (!c.settled) c.ok();
    await sleep(80);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B', 'C']);
  });

  it('書く前と同じ中身の書き込みが遅れて着いても、次のギフトを消さない', async () => {
    const s = makeStore();
    s.store.k = [{ id: 'A' }];
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    // 中身が今の保存と同じ書き込み
    await rmw('k', (ex) => ({ next: ex.slice(), storageTouched: true }));
    await rmw('k', add('B'));
    await sleep(80);
    // 遅れて、同じ中身の古い書き込みが着く
    s.calls[0].ok();
    await sleep(80);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('A が先に断られ、書き直した A を、遅れて断られた B の書き直しが消さない', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    await rmw('k', add('B'));
    s.calls[0].fail();
    await sleep(120);
    if (s.calls[1]) s.calls[1].fail();
    await sleep(150);
    await settleRest(s);
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });

  it('B が先に断られても、A と B が届いた順に残る', async () => {
    const s = makeStore();
    const rmw = createGiftStorageRmw({ get: s.get, set: s.set, timeoutMs: 20, unwrittenRetryDelaysMs: [30] });
    await rmw('k', add('A'));
    await rmw('k', add('B'));
    if (s.calls[1]) s.calls[1].fail();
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
    if (s.calls[1]) s.calls[1].fail();
    await pb;
    await sleep(60);
    s.calls[0].fail();
    await sleep(150);
    await settleRest(s);
    expect(errs).toContain('A');
    expect(ids(s.store.k)).toEqual(['A', 'B']);
  });
});
