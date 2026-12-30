// recording-consent-sw-entry.js — 記録の同意と記録のスイッチを揃える裏方(lib/recordingConsent.js)。background.js が importScripts で読む。
import { createRecordingConsentOwner, RECORDING_CONSENT_MSG } from '../lib/recordingConsent.js';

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
