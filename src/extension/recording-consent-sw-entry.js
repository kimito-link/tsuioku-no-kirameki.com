// recording-consent-sw-entry.js — 記録の同意と記録のスイッチを揃える裏方(lib/recordingConsent.js)。background.js が importScripts で読む。
import { createRecordingConsentOwner } from '../lib/recordingConsent.js';
import { isRecordingConsentPending } from './recordingConsentGate.js';

const owner = createRecordingConsentOwner({
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items)
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') void owner.onChanged(changes).catch((e) => console.warn('[NLS] recording consent', e));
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
  return initialConsentOk;
};
