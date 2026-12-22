/**
 * storeUpdateReady.js — ストア版で、新しい版のダウンロードが済んだことを覚える(service worker 側)。
 *
 * Chrome は拡張を自動で更新するが、横の欄や会場を開いている間は入れ替えを待つ。
 * そのとき onUpdateAvailable が届く。審査を通って配られた版でしか届かないので、審査中の版は案内されない。
 * 開発版(展開して読み込み)では届かない。そちらは self-update.js が入れ替える。
 */
import { UPDATE_NOTES_PATH, pickUpdateNote } from '../lib/updateReady.js';

/** { version, note } 画面側(updateReadyNoticeUi.js)が読む。 */
export const UPDATE_READY_KEY = 'nls_update_ready_v1';
const NOTES_URL = `https://tsuioku-no-kirameki.com${UPDATE_NOTES_PATH}`;

/** @param {{ version?: string }} details @param {typeof fetch} [fetchImpl] */
export async function rememberUpdateReady(details, fetchImpl = fetch) {
  const version = String(details?.version || '');
  if (!version) return;
  // 一言を待たずに先に覚える。一言が読めなくても案内は出る。
  await chrome.storage.local.set({ [UPDATE_READY_KEY]: { version, note: '' } });
  try {
    const res = await fetchImpl(NOTES_URL, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return;
    const note = pickUpdateNote((await res.json())?.extension, { running: chrome.runtime.getManifest().version, ready: version });
    if (note) await chrome.storage.local.set({ [UPDATE_READY_KEY]: { version, note } });
  } catch {
    /* 一言なしの案内のまま */
  }
}

export function listenForStoreUpdate() {
  chrome.runtime.onUpdateAvailable.addListener((details) => {
    void rememberUpdateReady(details).catch(() => {});
  });
}
