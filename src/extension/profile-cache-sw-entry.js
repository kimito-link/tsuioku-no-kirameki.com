// profile-cache-sw-entry.js — 名前・顔の控えとフォロワー数の控えの書き手を裏方1人にする(lib/profileCacheOwner.js)。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
//   横の欄・配信タブ・書き出しは控えを直接書かず、覚えた人だけをこのメッセージで送る。
import { PROFILE_CACHE_WRITE_MSG, createProfileCacheOwner } from '../lib/profileCacheOwner.js';
import { YT_MERGED_KEY_PREFIX } from '../lib/youtube/ytMergedIsolation.js';

const owner = createProfileCacheOwner({
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items),
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || msg.type !== PROFILE_CACHE_WRITE_MSG) return false;
  if (!sender || sender.id !== chrome.runtime.id) return false;
  owner
    .apply({
      profiles: Array.isArray(msg.profiles) ? msg.profiles : [],
      follows: Array.isArray(msg.follows) ? msg.follows : [],
      keyPrefix: msg.keyPrefix === YT_MERGED_KEY_PREFIX ? YT_MERGED_KEY_PREFIX : '',
    })
    .then((wrote) => sendResponse({ ok: true, wrote }))
    .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
  return true;
});
