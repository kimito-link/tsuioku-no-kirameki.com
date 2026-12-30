import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/** 変更の知らせをためておき、あとで届ける chrome.storage.local の代わり */
function setup(bag = {}) {
  let owner;
  const queued = [];
  const set = async (items) => {
    const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
    Object.assign(bag, items);
    if (Object.keys(changes).length) queued.push(changes);
  };
  owner = createRecordingConsentOwner({ get: async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]])), set });
  const deliverOne = async () => { if (queued.length) await owner.onChanged(queued.shift()); };
  const deliverAll = async () => { while (queued.length) await deliverOne(); };
  return { bag, owner, set, deliverOne, deliverAll };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意待ちのスイッチ操作(レビューの続き)', () => {
  it('スイッチ ON で同意済みになった直後、その知らせが届く前に OFF へ戻したら、OFF のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.set({ [RECORDING_KEYS[0]]: true });
    await s.deliverOne(); // スイッチ ON の知らせ。裏方が同意済みを書く
    expect(s.bag[K]).toBe('agreed');
    await s.set({ [RECORDING_KEYS[0]]: false }); // 同意済みの知らせが届く前に OFF
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('「同意して始める」を押したときは、今までどおり両方の記録が始まる', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.set({ [K]: 'agreed' });
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([true, true]);
  });

  it('読み出しが1回失敗しても、読み直して同意済みにする', async () => {
    const bag = { [K]: 'pending', [RECORDING_KEYS[0]]: true };
    let n = 0;
    const owner = createRecordingConsentOwner({
      get: async () => { n++; if (n === 1) throw new Error('storage'); return { ...bag }; },
      set: async (items) => { Object.assign(bag, items); }
    });
    await owner.onChanged({ [RECORDING_KEYS[0]]: { oldValue: false, newValue: true } });
    expect(bag[K]).toBe('agreed');
  });

  it('読み出しが null でも例外にならず、同意待ちのまま', async () => {
    const bag = { [K]: 'pending' };
    const owner = createRecordingConsentOwner({ get: async () => null, set: async (items) => { Object.assign(bag, items); } });
    await expect(owner.onChanged({ [RECORDING_KEYS[0]]: { oldValue: false, newValue: true } })).resolves.toBeUndefined();
    expect(bag[K]).toBe('pending');
  });
});
