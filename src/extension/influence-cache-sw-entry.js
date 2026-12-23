// influence-cache-sw-entry.js — 影響力の人数の控え(nls_influence_v1)の書き手を裏方1人にする(lib/influenceCacheOwner.js)。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
//   配信タブ・横の欄・動画ページは控えを直接書かず、人数をこのメッセージで送る。
import { INFLUENCE_CACHE_WRITE_MSG, createInfluenceCacheOwner } from '../lib/influenceCacheOwner.js';
import { isRecordingConsentPending } from './recordingConsentGate.js';

const owner = createInfluenceCacheOwner({
  get: (key) => chrome.storage.local.get(key),
  set: (items) => chrome.storage.local.set(items),
  consentPending: () => isRecordingConsentPending((key) => chrome.storage.local.get(key)),
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || msg.type !== INFLUENCE_CACHE_WRITE_MSG) return false;
  if (!sender || sender.id !== chrome.runtime.id) return false;
  owner
    .apply(Array.isArray(msg.pairs) ? msg.pairs.slice(0, 200) : [])
    .then((wrote) => sendResponse({ ok: true, wrote }))
    .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
  return true;
});
