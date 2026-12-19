// 会場の「最大化」をボタンで切り替え、選んだ状態をこの PC に残す。
// クラス・文言・CSS は lib の venueMaximize.js。ここは保存の読み書きだけ。
import { createVenueMaximizeControl, normalizeVenueMaximized } from '../lib/venueMaximize.js';
import { KEY_VENUE_MAXIMIZED } from '../lib/storageKeys.js';

/**
 * @param {HTMLElement} root 会場の土台(.nlsb-root)
 * @param {Document} doc
 * @param {() => boolean} hasContext
 */
export function mountVenueMaximize(root, doc, hasContext) {
  const ctl = createVenueMaximizeControl(root, {
    doc,
    onChange: (maximized) => {
      if (!hasContext()) return;
      try {
        chrome.storage.local.set({ [KEY_VENUE_MAXIMIZED]: maximized }).catch(() => {});
      } catch { /* 次も既定の通常高さ */ }
    }
  });
  if (hasContext()) {
    try {
      chrome.storage.local.get(KEY_VENUE_MAXIMIZED).then((bag) => {
        if (normalizeVenueMaximized(bag?.[KEY_VENUE_MAXIMIZED])) {
          ctl.setMaximized(true);
        }
      }).catch(() => {});
    } catch { /* 既定の通常高さのまま */ }
  }
  return ctl;
}
