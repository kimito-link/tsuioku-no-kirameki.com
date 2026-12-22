/**
 * updateReadyNoticeUi.js — 横の欄・ポップアップに「新しい版の用意ができました」を出す(ストア版)。
 * 版を覚えるのは storeUpdateReady.js。開きっぱなしの横の欄にも、覚えた時点で出す。
 */
import { shouldShowUpdateReady } from '../lib/updateReady.js';
import { UPDATE_READY_KEY } from './storeUpdateReady.js';

/** 「あとで」を押した版。 */
export const UPDATE_READY_DISMISSED_KEY = 'nls_update_ready_dismissed_v1';

/** @param {Document} [root] */
export async function wireUpdateReadyNotice(root = document) {
  const box = root.getElementById('updateReadyNotice');
  if (!box) return;
  const version = /** @type {HTMLElement} */ (root.getElementById('updateReadyVersion'));
  const note = /** @type {HTMLElement} */ (root.getElementById('updateReadyNote'));
  let ready = '';

  const paint = async () => {
    const bag = await chrome.storage.local.get([UPDATE_READY_KEY, UPDATE_READY_DISMISSED_KEY]);
    const info = /** @type {{ version?: string, note?: string } | undefined} */ (bag[UPDATE_READY_KEY]);
    ready = String(info?.version || '');
    version.textContent = `v${ready}`;
    note.textContent = String(info?.note || '');
    box.hidden = !shouldShowUpdateReady({
      running: chrome.runtime.getManifest().version,
      ready,
      dismissed: bag[UPDATE_READY_DISMISSED_KEY]
    });
  };

  root.getElementById('updateReadyApply')?.addEventListener('click', () => chrome.runtime.reload());
  root.getElementById('updateReadyLater')?.addEventListener('click', () => {
    box.hidden = true;
    void chrome.storage.local.set({ [UPDATE_READY_DISMISSED_KEY]: ready }).catch(() => {});
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[UPDATE_READY_KEY] || changes[UPDATE_READY_DISMISSED_KEY])) void paint().catch(() => {});
  });
  await paint();
}
