import { describe, expect, it } from 'vitest';
import { createRecordingConsentOwner, RECORDING_KEYS } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/**
 * chrome.storage.local の代わり。書いた変更はためておき、あとで1つずつ届ける(本物と同じく書き込みの外で届く)。
 * 読み出しを遅らせたり失敗させたりできる。
 */
function setup(bag = {}) {
  let owner;
  const queued = [];
  let delayGets = 0;
  let failGets = 0;
  let release = () => {};
  const set = async (items) => {
    const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
    Object.assign(bag, items);
    if (Object.keys(changes).length) queued.push(changes);
  };
  const get = async (keys) => {
    // 返事は読み始めた時点の中身(待っている間の書き換えは映らない)
    const snapshot = Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
    if (delayGets > 0) {
      delayGets--;
      await new Promise((r) => { release = r; });
    }
    if (failGets === 0) return snapshot;
    if (failGets > 0) {
      failGets--;
      throw new Error('storage');
    }
    return Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
  };
  owner = createRecordingConsentOwner({ get, set });
  const deliverOne = () => (queued.length ? owner.onChanged(queued.shift()) : Promise.resolve());
  const deliverAll = async () => {
    for (let i = 0; i < 50 && queued.length; i++) await deliverOne();
  };
  return {
    bag, owner, set, queued, deliverOne, deliverAll,
    delayNextGet: () => { delayGets++; },
    releaseGet: () => release(),
    failGets: (n) => { failGets = n; }
  };
}
const recording = (bag) => RECORDING_KEYS.map((k) => bag[k]);
const tick = () => new Promise((r) => setTimeout(r, 5));

/** 同意待ちでスイッチを ON にし、同意済みを書いたところまで進める */
async function agreeBySwitch(s, keys = [RECORDING_KEYS[0]]) {
  await s.owner.begin();
  await s.deliverAll();
  for (const k of keys) await s.set({ [k]: true });
  while (s.queued.length && s.bag[K] !== 'agreed') await s.deliverOne();
  expect(s.bag[K]).toBe('agreed');
}

describe('同意の処理と、利用者の最後の操作', () => {
  it('同意の知らせがスイッチを読み直している間に OFF へ戻したら、両方止まる', async () => {
    const s = setup();
    await agreeBySwitch(s);
    s.delayNextGet();
    console.log('Q', JSON.stringify(s.queued), JSON.stringify(s.bag));
    const p = s.deliverOne(); // 同意済みの知らせ。読み直しで止まる
    await tick();
    await s.set({ [RECORDING_KEYS[0]]: false });
    const off = s.deliverOne(); // 読み直しの間に届いた OFF の知らせ
    s.releaseGet();
    await Promise.all([p, off]);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('スイッチ ON の知らせが読んでいる間に OFF へ戻したら、同意済みにせず両方止まったまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.set({ [RECORDING_KEYS[0]]: true });
    s.delayNextGet();
    const p = s.deliverOne();
    await tick();
    await s.set({ [RECORDING_KEYS[0]]: false });
    const off = s.deliverOne();
    s.releaseGet();
    await Promise.all([p, off]);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('両スイッチが先に ON で同意済みになったあと、片方だけ OFF にしたら、もう一方は ON のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    s.bag[RECORDING_KEYS[0]] = true;
    s.bag[RECORDING_KEYS[1]] = true;
    await s.owner.onChanged({ [RECORDING_KEYS[0]]: { oldValue: false, newValue: true } });
    await s.owner.onChanged({ [RECORDING_KEYS[1]]: { oldValue: false, newValue: true } });
    await s.deliverAll();
    expect(s.bag[K]).toBe('agreed');
    expect(recording(s.bag)).toEqual([true, true]);
    await s.set({ [RECORDING_KEYS[0]]: false });
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, true]);
  });

  it('同意の知らせの読み直しが2回とも失敗しても、その前に OFF へ戻していれば両方止まる', async () => {
    const s = setup();
    await agreeBySwitch(s);
    await s.set({ [RECORDING_KEYS[0]]: false });
    s.failGets(2);
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([false, false]);
  });

  it('「同意して始める」のあとは、片方だけ OFF にしてももう一方は ON のまま', async () => {
    const s = setup();
    await s.owner.begin();
    await s.deliverAll();
    await s.set({ [K]: 'agreed' });
    await s.deliverAll();
    await s.set({ [RECORDING_KEYS[1]]: false });
    await s.deliverAll();
    expect(recording(s.bag)).toEqual([true, false]);
  });
});
