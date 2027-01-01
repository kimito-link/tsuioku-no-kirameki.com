import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

beforeEach(() => { installTestLocks(); });
afterEach(() => { removeTestLocks(); });
import { agreeToRecording } from './recordingConsentUi.js';
import { installYtMergedIsolation } from '../lib/youtube/ytMergedIsolation.js';
import { RECORDING_KEYS, commitRecordingSwitch } from '../lib/recordingConsent.js';
import { KEY_RECORDING_CONSENT as K } from '../lib/storageKeys.js';

const [A, B] = RECORDING_KEYS;
function setup(initial) {
  const bag = { ...initial };
  const writes = [];
  const listeners = { addListener() {} };
  const local = {
    async get(keys) {
      return Object.fromEntries([].concat(keys).filter((k) => k in bag).map((k) => [k, bag[k]]));
    },
    async set(items) { writes.push({ ...items }); Object.assign(bag, items); },
    onChanged: listeners
  };
  const chrome = { runtime: {}, storage: { local, onChanged: listeners } };
  installYtMergedIsolation({ chrome });
  return { bag, writes, storage: chrome.storage };
}

describe('他サービスの画面の「同意して始める」', () => {
  it('同意待ちなら、同意済みと両方の ON を1回で書く', async () => {
    const s = setup({ [K]: 'pending', [A]: false, [B]: false });
    await agreeToRecording(s.storage);
    expect(s.writes).toEqual([{ [K]: 'agreed', [A]: true, [B]: true }]);
  });
  it('同意済みの人の設定は変えない', async () => {
    const s = setup({ [K]: 'agreed', [A]: false, [B]: true });
    await agreeToRecording(s.storage);
    expect(s.bag).toEqual({ [K]: 'agreed', [A]: false, [B]: true });
  });
  it('スイッチで始めたときは、この側だけ ON', async () => {
    const s = setup({ [K]: 'pending', [A]: false, [B]: false });
    await commitRecordingSwitch(s.storage.local, A, true);
    expect(s.bag).toEqual({ [K]: 'agreed', [A]: false, [B]: true });
  });
});
