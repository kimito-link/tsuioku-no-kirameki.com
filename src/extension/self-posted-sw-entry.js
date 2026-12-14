// self-posted-sw-entry.js — 自分の投稿の控え(nls_self_posted_recents)の書き手を裏方1人にする(lib/selfPostedRecentsOwner.js)。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
//   popup・横の欄・配信タブの content は控えを直接書かず、足す/消す操作をこのメッセージで送る。
import { SELF_POSTED_RECENTS_OPS_MSG, createSelfPostedRecentsOwner } from '../lib/selfPostedRecentsOwner.js';

const owner = createSelfPostedRecentsOwner({
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items)
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || msg.type !== SELF_POSTED_RECENTS_OPS_MSG) return false;
  if (!sender || sender.id !== chrome.runtime.id) return false;
  owner
    .apply(Array.isArray(msg.ops) ? msg.ops : [])
    .then((wrote) => sendResponse({ ok: true, wrote }))
    .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
  return true;
});
