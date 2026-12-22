import { describe, it, expect } from 'vitest';
import { createRecordingConsentOwner, RECORDING_CONSENT_TEXT, RECORDING_KEYS } from './recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from './storageKeys.js';

/** 変化を owner へ返す、chrome.storage.local の代わり @param {Record<string, unknown>} bag */
function setup(bag = {}) {
  /** @type {any} */ let owner;
  const set = async (/** @type {Record<string, unknown>} */ items) => {
    const changes = Object.fromEntries(Object.entries(items).filter(([k, v]) => bag[k] !== v).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
    Object.assign(bag, items);
    await owner.onChanged(changes);
  };
  owner = createRecordingConsentOwner({ get: async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]])), set });
  return { bag, owner, set };
}
const recording = (/** @type {Record<string, unknown>} */ bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('記録の同意', () => {
  it('入れた直後は両方の記録が止まり、同意すると両方始まる', async () => {
    const { bag, owner, set } = setup();
    await owner.begin();
    expect(recording(bag)).toEqual([false, false]);
    await set({ [K]: 'agreed' });
    expect(recording(bag)).toEqual([true, true]);
  });

  it('同意の代わりに横の欄のスイッチを ON にしても、同意として両方始まる', async () => {
    const { bag, owner, set } = setup();
    await owner.begin();
    await set({ [RECORDING_KEYS[1]]: true });
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([true, true]);
  });

  it('更新した人の記録の設定は変えず、知らせは一度だけ', async () => {
    const { bag, owner, set } = setup({ [RECORDING_KEYS[0]]: false });
    await owner.noticeOnUpdate();
    expect(bag[K]).toBe('notice');
    await set({ [K]: 'agreed' });
    await owner.noticeOnUpdate();
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([false, undefined]);
  });

  it('同意がまだの人は、更新しても同意待ちのまま', async () => {
    const { bag, owner } = setup();
    await owner.begin();
    await owner.noticeOnUpdate();
    expect(bag[K]).toBe('pending');
  });

  it('説明にサービス名を並べない', () => {
    expect(JSON.stringify(RECORDING_CONSENT_TEXT)).not.toMatch(/ニコニコ|YouTube|Twitch|Kick|TikTok/);
  });
});
