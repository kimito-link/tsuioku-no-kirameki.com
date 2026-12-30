import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { createRecordingConsentOwner, RECORDING_KEYS, commitRecordingSwitch } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

function setup(bag = {}) {
  const get = async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
  const set = async (items) => { Object.assign(bag, items); };
  const owner = createRecordingConsentOwner({ get, set });
  const flip = (key, next) => commitRecordingSwitch({ get, set }, key, next);
  return { bag, owner, set, flip };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意待ちのスイッチ操作', () => {
  it('同意前に A を ON → OFF にしたら、両方 OFF のまま。同意は ON を押した時点で済んでいる', async () => {
    const { bag, owner, flip } = setup();
    await owner.begin();
    await flip(RECORDING_KEYS[0], true);
    await flip(RECORDING_KEYS[0], false);
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([false, false]);
  });

  it('スイッチを ON にしたままなら、同意として触った側だけ始まる', async () => {
    const { bag, owner, flip } = setup();
    await owner.begin();
    await flip(RECORDING_KEYS[1], true);
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([false, true]);
  });
});
