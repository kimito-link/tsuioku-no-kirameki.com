// 会場の「大きさ」をボタンと Ctrl+ホイールで変え、選んだ段をこの PC に残す。
// 段と zoom は lib の venueScale.js。ここは保存の読み書きだけ。
import { createVenueScaleControl } from '../lib/venueScale.js';
import { KEY_VENUE_USER_SCALE } from '../lib/storageKeys.js';

/**
 * @param {HTMLElement} seating
 * @param {Document} doc
 * @returns {HTMLButtonElement}
 */
export function mountVenueUserScale(seating, doc) {
  const venueScale = createVenueScaleControl(seating, {
    doc,
    onChange: (id) => {
      try { chrome.storage.local.set({ [KEY_VENUE_USER_SCALE]: id }).catch(() => {}); } catch { /* 次も既定の大きさ */ }
    }
  });
  try {
    chrome.storage.local.get(KEY_VENUE_USER_SCALE).then((bag) => {
      venueScale.setId(bag?.[KEY_VENUE_USER_SCALE]);
    }).catch(() => {});
  } catch { /* 既定の大きさのまま */ }
  return venueScale.button;
}
