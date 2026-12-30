import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { createRecordingConsentOwner, RECORDING_KEYS, commitRecordingSwitch } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/** 保存の代わり。知らせはためて、あとで届ける。 */
function store() {
  const bag = {};
  const queued = [];
  const storage = {
    async get(keys) {
      return Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
    },
    async set(items) {
      const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
      Object.assign(bag, items);
      if (Object.keys(changes).length) queued.push(changes);
    }
  };
  return { bag, queued, storage };
}
const [A, B] = RECORDING_KEYS;
const rec = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意の知らせでは、裏方はスイッチを書き直さない', () => {
  it('スイッチで同意したあと OFF に戻し、知らせの前に裏方が再起動しても、OFF のまま', async () => {
    const s = store();
    let owner = createRecordingConsentOwner(s.storage);
    await owner.begin();
    s.queued.length = 0;
    // スイッチ A を ON。スイッチを動かした場所が、同意済みと A の ON を同じ1回で書く
    await commitRecordingSwitch(s.storage, A, true);
    expect(s.bag[K]).toBe('agreed');
    expect(rec(s.bag)).toEqual([true, false]);
    // 利用者が A を OFF に戻す
    await commitRecordingSwitch(s.storage, A, false);
    // 知らせが届く前に裏方が再起動し、たまっていた知らせを処理する
    owner = createRecordingConsentOwner(s.storage);
    while (s.queued.length) await owner.onChanged(s.queued.shift());
    // OFF にした A も、触っていない B も、書き戻されない
    expect(rec(s.bag)).toEqual([false, false]);
  });

  it('同意済みの知らせを受けても、裏方はスイッチを書かない', async () => {
    const s = store();
    const owner = createRecordingConsentOwner(s.storage);
    await owner.begin();
    s.bag[K] = 'agreed';
    await owner.onChanged({ [K]: { oldValue: 'pending', newValue: 'agreed' } });
    expect(rec(s.bag)).toEqual([false, false]);
  });

  it('スイッチで同意したあと両方 OFF にし、知らせの前に裏方が再起動しても、両方 OFF のまま', async () => {
    const s = store();
    let owner = createRecordingConsentOwner(s.storage);
    await owner.begin();
    s.queued.length = 0;
    await commitRecordingSwitch(s.storage, A, true);
    await commitRecordingSwitch(s.storage, A, false);
    await commitRecordingSwitch(s.storage, B, false);
    owner = createRecordingConsentOwner(s.storage);
    while (s.queued.length) await owner.onChanged(s.queued.shift());
    expect(rec(s.bag)).toEqual([false, false]);
  });
});
