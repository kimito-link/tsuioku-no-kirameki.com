// 「ほか N件」の開閉をこの PC に残す。ボタンと件数は lib の venueHeaderFold.js。
import { createVenueHeaderFold, venueHeaderExtrasOpen } from '../lib/venueHeaderFold.js';
import { KEY_VENUE_HEADER_EXTRAS } from '../lib/storageKeys.js';

/**
 * @param {Document} doc
 * @param {() => boolean} hasContext
 */
export function mountVenueHeaderFold(doc, hasContext) {
  const headerFold = createVenueHeaderFold(doc, {
    onChange: (open) => {
      if (!hasContext()) return;
      chrome.storage.local.set({ [KEY_VENUE_HEADER_EXTRAS]: open }).catch(() => {});
    }
  });
  if (hasContext()) {
    chrome.storage.local.get(KEY_VENUE_HEADER_EXTRAS).then((bag) => {
      if (headerFold.touched()) return;
      if (venueHeaderExtrasOpen(bag?.[KEY_VENUE_HEADER_EXTRAS])) headerFold.setOpen(true);
    }).catch(() => {});
  }
  return headerFold;
}
