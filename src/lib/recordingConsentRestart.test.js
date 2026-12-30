import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS } from './recordingConsent.js';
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
    // スイッチ A を ON。同意する場所が同意済みとスイッチを一緒に書く(新しい書き方)。古い書き方なら A だけ ON
    await s.storage.set({ [A]: true });
    // スイッチ ON の知らせだけ処理する。裏方が同意済みを書く
    while (s.queued.length && s.bag[K] !== 'agreed') await owner.onChanged(s.queued.shift());
    // 利用者が A を OFF に戻す
    await s.storage.set({ [A]: false, [B]: false });
    // 同意済みの知らせが届く前に裏方が再起動
    owner = createRecordingConsentOwner(s.storage);
    while (s.queued.length) await owner.onChanged(s.queued.shift());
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
});
