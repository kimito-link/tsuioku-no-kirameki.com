import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/** chrome.storage.local の代わり。書いた変更を owner へ返し、次の読み出しだけ遅らせられる */
function setup(bag = {}) {
  let owner;
  let delayNextGet = false;
  const set = async (items) => {
    const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
    Object.assign(bag, items);
    if (Object.keys(changes).length) await owner.onChanged(changes);
  };
  const get = async (keys) => {
    if (delayNextGet) {
      delayNextGet = false;
      await new Promise((r) => setTimeout(r, 20));
    }
    // 返事は返る時点の中身(待っている間の書き換えも映る)
    return Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
  };
  owner = createRecordingConsentOwner({ get, set });
  return { bag, owner, set, delay: () => { delayNextGet = true; } };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意待ちのスイッチ操作', () => {
  it('ON にした直後に OFF へ戻したら、同意済みにも ON にもならない', async () => {
    const { bag, owner, set, delay } = setup();
    await owner.begin();
    delay();
    bag[RECORDING_KEYS[0]] = true;
    const p = owner.onChanged({ [RECORDING_KEYS[0]]: { oldValue: false, newValue: true } });
    await set({ [RECORDING_KEYS[0]]: false });
    await p;
    await new Promise((r) => setTimeout(r, 30));
    expect(bag[K]).toBe('pending');
    expect(recording(bag)).toEqual([false, false]);
  });

  it('ON にしたままなら、今までどおり同意として両方始まる', async () => {
    const { bag, owner, set } = setup();
    await owner.begin();
    await set({ [RECORDING_KEYS[1]]: true });
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([true, true]);
  });
});
