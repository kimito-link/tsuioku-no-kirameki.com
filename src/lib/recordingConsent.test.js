import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { createRecordingConsentOwner, RECORDING_CONSENT_TEXT, RECORDING_KEYS, commitRecordingAgree, commitRecordingSwitch } from './recordingConsent.js';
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
  const get = async (keys) => Object.fromEntries(keys.filter((k) => k in bag).map((k) => [k, bag[k]]));
  // 画面の操作: ボタンとスイッチは、共通の関数が作った中身を1回で書く
  const pressAgree = () => commitRecordingAgree({ get, set });
  const flip = (key, next) => commitRecordingSwitch({ get, set }, key, next);
  return { bag, owner, set, pressAgree, flip };
}
const recording = (/** @type {Record<string, unknown>} */ bag) => RECORDING_KEYS.map((k) => bag[k]);

describe('記録の同意', () => {
  it('入れた直後は両方の記録が止まり、同意すると両方始まる', async () => {
    const { bag, owner, pressAgree } = setup();
    await owner.begin();
    expect(recording(bag)).toEqual([false, false]);
    await pressAgree();
    expect(recording(bag)).toEqual([true, true]);
  });

  it('同意の代わりに横の欄のスイッチを ON にしたら、同意として触った側だけ始まる', async () => {
    const { bag, owner, flip } = setup();
    await owner.begin();
    await flip(RECORDING_KEYS[1], true);
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([false, true]);
  });
  it('同意待ちで A を ON にしたら B は OFF のまま。A を OFF に戻すと両方 OFF', async () => {
    const { bag, owner, flip } = setup();
    await owner.begin();
    await flip(RECORDING_KEYS[0], true);
    expect(recording(bag)).toEqual([true, false]);
    await flip(RECORDING_KEYS[0], false);
    expect(recording(bag)).toEqual([false, false]);
  });
  it('片方のスイッチで同意したあと、もう片方を ON にすれば再確認なしで始まる', async () => {
    const { bag, owner, flip } = setup();
    await owner.begin();
    await flip(RECORDING_KEYS[0], true);
    await flip(RECORDING_KEYS[1], true);
    expect(bag[K]).toBe('agreed');
    expect(recording(bag)).toEqual([true, true]);
  });
  it('同意ボタンでは両方 ON', async () => {
    const writes = [];
    await commitRecordingAgree({ get: async () => ({ [K]: 'pending' }), set: async (items) => { writes.push(items); } });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual({ [K]: 'agreed', [RECORDING_KEYS[0]]: true, [RECORDING_KEYS[1]]: true });
  });
  for (const initial of [{}, { a: false, b: false }, { a: true, b: false }, { a: false, b: true }, { a: true, b: true }]) {
    it('すでに同意済みの人の設定は、触っていない側も変えない ' + JSON.stringify(initial), async () => {
      const [A, B] = RECORDING_KEYS;
      const init = { [K]: 'agreed' };
      if ('a' in initial) { init[A] = initial.a; init[B] = initial.b; }
      const { bag, owner, flip, pressAgree } = setup({ ...init });
      await owner.noticeOnUpdate();
      await pressAgree();
      expect(bag).toEqual(init);
      const writes = [];
      await commitRecordingSwitch({ get: async () => ({ ...bag }), set: async (items) => { writes.push(items); } }, A, true);
      expect(writes).toEqual([{ [A]: true }]);
      await flip(A, true);
      expect(bag[B]).toEqual(init[B]);
      await flip(A, false);
      expect(bag[B]).toEqual(init[B]);
    });
  }

  it('更新した人の記録の設定は変えず、知らせは一度だけ', async () => {
    const { bag, owner, pressAgree } = setup({ [RECORDING_KEYS[0]]: false });
    await owner.noticeOnUpdate();
    expect(bag[K]).toBe('notice');
    await pressAgree();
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
