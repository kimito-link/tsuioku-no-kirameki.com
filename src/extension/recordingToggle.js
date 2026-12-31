// recordingToggle.js — 横の欄の記録スイッチ。ON も OFF も共通の鍵の同じ列に並べる。
import { commitRecordingSwitch } from '../lib/recordingConsent.js';
import { KEY_RECORDING, isRecordingEnabled } from '../lib/storageKeys.js';

/**
 * @param {HTMLInputElement | null | undefined} toggle
 * @param {{ hasExtensionContext: () => boolean, onSaved: (next: boolean) => void }} opts
 */
export function bindRecordingToggle(toggle, { hasExtensionContext, onSaved }) {
  if (!toggle) return;
  let seq = 0;
  toggle.addEventListener('change', async () => {
    const next = toggle.checked;
    const mine = ++seq;
    // 失敗したら、あとの操作が無いときだけ保存されている状態へ表示を戻す
    const revert = async () => {
      let actual = !next;
      /** @type {any} */
      let timer;
      try {
        /** @type {any} */
        const bag = await Promise.race([
          chrome.storage.local.get([KEY_RECORDING]),
          new Promise((resolve) => { timer = setTimeout(() => resolve(null), 1500); })
        ]);
        if (bag && typeof bag === 'object') actual = isRecordingEnabled(bag[KEY_RECORDING]);
      } catch {
        /* 読めなければ押す前の表示へ */
      } finally {
        clearTimeout(timer);
      }
      if (mine === seq) toggle.checked = actual;
    };
    try {
      if (!hasExtensionContext()) {
        await revert();
        return;
      }
      // 同意待ちのときに ON にしたら、同意済みとこの側のスイッチ ON を同じ1回で書く
      await commitRecordingSwitch({
        get: (keys) => chrome.storage.local.get(keys),
        set: (items) => chrome.storage.local.set(items),
        raw: chrome.storage.local
      }, KEY_RECORDING, next);
      onSaved(next);
    } catch {
      await revert();
    }
  });
}
