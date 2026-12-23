// recordingConsentGate.js — 記録のスイッチを見ない控え(動画のカード・フォロワー数・顔)を書く所が、書く前に同意を確かめる(lib/recordingConsent.js)。
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

/** 同意がまだか。 @param {(key: string) => Promise<Record<string, unknown>>} [get] */
export async function isRecordingConsentPending(get = (key) => chrome.storage.local.get(key)) {
  const bag = await get(KEY_RECORDING_CONSENT);
  return bag?.[KEY_RECORDING_CONSENT] === 'pending';
}
