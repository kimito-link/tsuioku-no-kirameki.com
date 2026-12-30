import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/**
 * 保存の代わり。書いた知らせはためて、あとで届いた順に1つずつ届ける。
 * 読み出し・書き込みを、回数を指定して遅らせたり失敗させたりできる。
 */
function setup() {
  const bag = {};
  const queued = [];
  const owner = createRecordingConsentOwner(storage);
  let getDelay = 0;
  let releaseGet = () => {};
  let failGets = 0;
  let failSets = 0;
  const storage = {
    async get(keys) {
      const snap = Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
      if (getDelay > 0) {
        getDelay--;
        await new Promise((r) => { releaseGet = r; });
      }
      if (failGets > 0) {
        failGets--;
        throw new Error('get');
      }
      return snap;
    },
    async set(items) {
      if (failSets > 0) {
        failSets--;
        throw new Error('set');
      }
      const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
      Object.assign(bag, items);
      if (Object.keys(changes).length) queued.push(changes);
    }
  };
  return {
    bag, owner, queued,
    user: (items) => storage.set(items),
    deliverOne: () => { return queued.length ? owner.onChanged(queued.shift()) : Promise.resolve(); },
    async deliverAll() {
      for (let i = 0; i < 80 && queued.length; i++) await owner.onChanged(queued.shift());
    },
    delayGet: () => { getDelay++; },
    release: () => releaseGet(),
    failGets: (n) => { failGets = n; },
    failSets: (n) => { failSets = n; }
  };
}
const [A, B] = RECORDING_KEYS;
const rec = (bag) => RECORDING_KEYS.map((k) => bag[k]);
const tick = () => new Promise((r) => setTimeout(r, 5));

/**
 * 期待する結果。利用者の操作を届いた順に見て、最後のスイッチ操作と、そのあとの実際の状態で決める。
 * ops: 'onA' 'offA' 'onB' 'offB' 'button'
 */
function expected(ops, mode) {
  const state = { [A]: false, [B]: false };
  let agreed = false;
  let processed = false;
  let last = null;
  let turnedOn = false;
  const off = new Set();
  const decide = () => {
    processed = true;
    if (last === null || last === 'on') {
      if (last === 'on' && !state[A] && !state[B]) return;
      state[A] = true;
      state[B] = true;
      return;
    }
    if (turnedOn && !state[A] && !state[B]) return;
    state[A] = !off.has(A);
    state[B] = !off.has(B);
  };
  for (const o of ops) {
    if (o === 'button') {
      if (!agreed) agreed = true;
    } else {
      const key = o.endsWith('A') ? A : B;
      const on = o.startsWith('on');
      if (state[key] === on) continue; // 変わらない操作は知らせが出ない
      state[key] = on;
      if (on) { last = 'on'; turnedOn = true; off.clear(); if (!agreed) agreed = true; }
      else { last = 'off'; off.add(key); }
    }
    if (mode === 'eager' && agreed && !processed) decide();
  }
  if (agreed && !processed) decide();
  return [state[A], state[B]];
}

const OPS = ['onA', 'offA', 'onB', 'offB', 'button'];
function sequences(len) {
  let out = [[]];
  for (let i = 0; i < len; i++) out = out.flatMap((s) => OPS.map((o) => [...s, o]));
  return out;
}

async function run(ops) {
  const s = setup();
  await s.owner.begin();
  await s.deliverAll();
  for (const o of ops) {
    if (o === 'button') await s.user({ [K]: 'agreed' });
    else await s.user({ [o.endsWith('A') ? A : B]: o.startsWith('on') });
    // すぐ届ける / ためておく
    await s.deliverAll(); // 知らせは書いた直後に届く(本物と同じ)。処理の遅れは読み出しの遅れで作る
  }
  await s.deliverAll();
  return rec(s.bag);
}

describe('スイッチ操作の順番を総当たり', () => {
  for (const mode of ['eager']) {
    for (const ops of sequences(4)) {
      it(`${mode}: ${ops.join(' ') || '(なし)'}`, async () => {
        expect(await run(ops)).toEqual(expected(ops, 'eager'));
      });
    }
  }
});

describe('読み書きの遅れと失敗', () => {
  it('同意の知らせの読み直し中に OFF → ON なら、最後が ON なので両方始まる', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.user({ [A]: true });
    while (s.queued.length && s.bag[K] !== 'agreed') await s.deliverOne();
    s.delayGet();
    const p = s.deliverOne();
    await tick();
    await s.user({ [A]: false });
    const off = s.deliverOne();
    await s.user({ [A]: true });
    const on = s.deliverOne();
    s.release();
    await Promise.all([p, off, on]);
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([true, true]);
  });

  it('両スイッチ ON で同意したあと、読み直し中に片方だけ OFF なら、もう片方は ON のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.user({ [A]: true });
    await s.user({ [B]: true });
    while (s.queued.length > 1 && s.bag[K] !== 'agreed') await s.deliverOne();
    expect(s.bag[K]).toBe('agreed');
    s.delayGet();
    const p = s.deliverOne(); // 同意済みの知らせ
    await tick();
    await s.user({ [A]: false });
    const off = s.deliverOne();
    s.release();
    await Promise.all([p, off]);
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([false, true]);
  });

  it('同意の処理の読み出しが2回とも失敗したら、記録しない側(両方 OFF)', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.user({ [K]: 'agreed' });
    s.failGets(2);
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([false, false]);
  });

  it('同意の処理の書き込みが失敗しても、後ろに並んだ知らせは処理される', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.user({ [K]: 'agreed' });
    s.failSets(1); // 同意の処理が両方 ON を書くところで失敗する
    await s.deliverAll();
    await s.user({ [A]: true });
    await s.deliverAll();
    // 書き込み失敗のあと、スイッチ ON の知らせまで届いて止まらない
    expect(s.queued.length).toBe(0);
    await s.user({ [B]: true });
    await s.deliverAll();
    expect(s.bag[B]).toBe(true);
  });

  it('同意済みの書き込みが失敗しても、次にスイッチを ON にすれば同意して始まる', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.user({ [A]: true });
    s.failSets(1); // 同意済みを書くところで失敗する
    await s.deliverAll();
    await s.user({ [A]: false });
    await s.deliverAll();
    await s.user({ [A]: true });
    await s.deliverAll();
    expect(s.bag[K]).toBe('agreed');
    expect(rec(s.bag)).toEqual([true, true]);
  });
});
