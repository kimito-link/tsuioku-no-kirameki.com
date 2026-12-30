import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS, recordingConsentAgreeItems, recordingSwitchItems } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/** 変更の知らせをためておき、あとで届ける chrome.storage.local の代わり */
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
  // 画面の操作。ボタンとスイッチは共通の関数が作った中身を1回で書く
  const pressAgree = async () => { const items = await recordingConsentAgreeItems(get); if (items) await set(items); };
  const flip = async (key, next) => set(await recordingSwitchItems(get, key, next));
  return { bag, owner, set, get, deliverAll, pressAgree, flip };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('同意待ちのスイッチ操作(レビューの続き)', () => {
  it('スイッチ ON で同意済みになった直後、その知らせが届く前に OFF へ戻したら、OFF のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.flip(RECORDING_KEYS[0], true);
    expect(s.bag[K]).toBe('agreed');
    expect(recording(s.bag)).toEqual([true, false]);
    await s.flip(RECORDING_KEYS[0], false);
    await s.flip(RECORDING_KEYS[1], false);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('「同意して始める」を押したときは、今までどおり両方の記録が始まる', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.pressAgree();
    await s.deliverAll();
    expect(s.bag[K]).toBe('agreed');
    expect(recording(s.bag)).toEqual([true, true]);
  });

  it('ボタンを押したときの読み出しが失敗したら、何も書かない(同意待ちのまま・止まったまま)', async () => {
    const items = await recordingConsentAgreeItems(async () => { throw new Error('storage'); });
    expect(items).toBeNull();
  });

  it('スイッチ ON のときの読み出しが失敗したら、スイッチだけを書き、同意済みにしない', async () => {
    const items = await recordingSwitchItems(async () => { throw new Error('storage'); }, RECORDING_KEYS[0], true);
    expect(items).toEqual({ [RECORDING_KEYS[0]]: true });
  });

  it('「わかりました」(notice)では、スイッチを変えない', async () => {
    const items = await recordingConsentAgreeItems(async () => ({ [K]: 'notice' }));
    expect(items).toEqual({ [K]: 'agreed' });
  });

  it('古い版で同意済みだがスイッチが未設定の人は、更新後も書き換えない', async () => {
    const s = setup({ [K]: 'agreed' });
    await s.owner.noticeOnUpdate();
    await s.owner.onChanged({ [K]: { oldValue: 'pending', newValue: 'agreed' } });
    expect(recording(s.bag)).toEqual([undefined, undefined]);
    expect(s.bag[K]).toBe('agreed');
  });
});
