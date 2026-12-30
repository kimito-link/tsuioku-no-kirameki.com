import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { createRecordingConsentOwner, RECORDING_KEYS, commitRecordingAgree, commitRecordingSwitch } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/**
 * 保存の代わり。書いた知らせはためて、あとで届いた順に1つずつ届ける。
 * 読み出し・書き込みを、回数を指定して遅らせたり失敗させたりできる。
 */
function setup() {
  const bag = {};
  const queued = [];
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
  const owner = createRecordingConsentOwner(storage);
  return {
    bag, owner, queued,
    user: (items) => storage.set(items),
    get: (keys) => storage.get(keys),
    async pressAgree() {
      await commitRecordingAgree(storage);
    },
    async flip(key, next) {
      await commitRecordingSwitch(storage, key, next);
    },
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

/**
 * 期待する結果。利用者の操作を届いた順に見て、最後のスイッチ操作と、そのあとの実際の状態で決める。
 * ops: 'onA' 'offA' 'onB' 'offB' 'button'
 */
function expected(ops) {
  const state = { [A]: false, [B]: false };
  let consent = 'pending';
  for (const o of ops) {
    if (o === 'button') {
      if (consent === 'pending') { state[A] = true; state[B] = true; }
      consent = 'agreed';
    } else {
      const key = o.endsWith('A') ? A : B;
      const on = o.startsWith('on');
      state[key] = on;
      if (on && consent === 'pending') consent = 'agreed'; // 触った側だけ ON
    }
  }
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
    if (o === 'button') await s.pressAgree();
    else await s.flip(o.endsWith('A') ? A : B, o.startsWith('on'));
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
        expect(await run(ops)).toEqual(expected(ops));
      });
    }
  }
});

describe('読み書きの遅れと失敗', () => {
  it('知らせが届く前に OFF → ON なら、最後が ON の側だけ始まる', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.flip(A, true);
    await s.flip(A, false);
    await s.flip(A, true);
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([true, false]);
  });

  it('両スイッチ ON で同意したあと、片方だけ OFF なら、もう片方は ON のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.flip(A, true);
    await s.flip(B, true);
    await s.deliverAll();
    await s.flip(A, false);
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([false, true]);
  });

  it('最後の読み出しのあと・書き込みの前に OFF が保存されても、裏方は書き戻さない', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.flip(A, true);
    // 同意済みの知らせがまだ届いていない間に OFF
    await s.user({ [A]: false });
    await s.user({ [B]: false });
    await s.deliverAll();
    expect(rec(s.bag)).toEqual([false, false]);
  });

  it('ボタンの読み出しが失敗したら、記録しない側のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    s.failGets(1);
    await s.pressAgree();
    await s.deliverAll();
    expect(s.bag[K]).toBe('pending');
    expect(rec(s.bag)).toEqual([false, false]);
  });
});
