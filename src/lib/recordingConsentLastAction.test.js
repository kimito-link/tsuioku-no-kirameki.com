import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { createRecordingConsentOwner, RECORDING_KEYS, commitRecordingAgree, commitRecordingSwitch } from './recordingConsent.js';

function setup(bag = {}) {
  const queued = [];
  const get = async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
  const set = async (items) => {
    const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
    Object.assign(bag, items);
    if (Object.keys(changes).length) queued.push(changes);
  };
  const owner = createRecordingConsentOwner({ get, set });
  const deliverAll = async () => { while (queued.length) await owner.onChanged(queued.shift()); };
  const pressAgree = () => commitRecordingAgree({ get, set });
  const flip = (key, next) => commitRecordingSwitch({ get, set }, key, next);
  return { bag, owner, set, deliverAll, pressAgree, flip };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意の処理と、利用者の最後の操作', () => {
  it('スイッチで同意して、そのスイッチを OFF にしたら、両方 OFF', async () => {
    const s = setup();
    await s.owner.begin();
    await s.flip(RECORDING_KEYS[0], true);
    await s.deliverAll();
    await s.flip(RECORDING_KEYS[0], false);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('「同意して始める」のあとは、片方だけ OFF にしてももう一方は ON のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.pressAgree();
    await s.deliverAll();
    await s.flip(RECORDING_KEYS[1], false);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([true, false]);
  });

  it('同意の知らせのあとで OFF にしても、裏方は書き戻さない', async () => {
    const s = setup();
    await s.owner.begin();
    await s.pressAgree();
    await s.flip(RECORDING_KEYS[0], false);
    await s.flip(RECORDING_KEYS[1], false);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });
});
