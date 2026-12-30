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
