// recording-consent-sw-entry.js — 記録の同意と記録のスイッチを揃える裏方(lib/recordingConsent.js)。background.js が importScripts で読む。
import { createRecordingConsentOwner, RECORDING_CONSENT_MSG } from '../lib/recordingConsent.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import { isRecordingConsentPending } from './recordingConsentGate.js';

const owner = createRecordingConsentOwner({
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items)
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== RECORDING_CONSENT_MSG) return false;
  if (!sender || sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: 'recording_consent_bad_sender' });
    return false;
  }
  void owner.handleMessage(msg).then(sendResponse);
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') void owner.onChanged().catch((e) => console.warn('[NLS] recording consent', e));
});

/** @type {any} */ (globalThis).__nlsRecordingConsent = owner;
/** @type {any} */ (globalThis).__nlsIsRecordingConsentPending = isRecordingConsentPending;

/** @type {any} */
const g = globalThis;
/** 新しく入れたとき、「同意待ち」を書き終えるまで自動の通信を待たせる。 */
/** @type {Promise<void>} */
let initialConsentWrite = Promise.resolve();
let initialConsentOk = true;
/** @type {(() => void) | null} */
let finishInitialConsentWrite = null;
g.__nlsBeginInitialConsentWrite = () => {
  initialConsentOk = true;
  initialConsentWrite = new Promise((resolve) => { finishInitialConsentWrite = resolve; });
};
/** @param {boolean} ok */
g.__nlsEndInitialConsentWrite = (ok) => {
  initialConsentOk = ok;
  finishInitialConsentWrite?.();
  finishInitialConsentWrite = null;
};
g.__nlsWaitForInitialConsentWrite = async () => {
  await initialConsentWrite;
  if (initialConsentOk) return true;
  // 時間切れのあとに書けていることがある。保存に値があれば、その値で決めてよい
  const bag = await chrome.storage.local.get([KEY_RECORDING_CONSENT]);
  return bag[KEY_RECORDING_CONSENT] !== undefined;
};
