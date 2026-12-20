// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { applyVenuePickupView, createVenuePickupBanner } from './venuePickupBanner.js';
import { resetFaceImgMemoryForTests } from './faceImg.js';
import { avatarUrlKey, sharedAvatarLoadMemory } from './supportGrowthAvatarLoad.js';

/** 会場の PICK UP の顔: 404 の人で発言のたびに src を書き直して点滅していた件 */
const UID = '87654321';
const REAL = `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/8765/${UID}.jpg`;
const FAKE = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>';
const speaker = { uid: UID, anon: false, name: 'なまえ', idLine: `ID:${UID}`, href: `https://www.nicovideo.jp/user/${UID}`, avatar: REAL, fallbackAvatar: FAKE };
/** @param {number} i */
const view = (i) => ({ text: `発言 ${i}`, meta: 'なまえ', empty: false, speaker });

afterEach(() => {
  resetFaceImgMemoryForTests();
  sharedAvatarLoadMemory().failedKeys.delete(avatarUrlKey(REAL));
  sharedAvatarLoadMemory().succeededKeys.delete(avatarUrlKey(REAL));
});

describe('applyVenuePickupView の顔', () => {
  it('読めなかった URL は覚え、同じ人の2回目以降は src に入れない', () => {
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, view(0));
    expect(els.face.getAttribute('src')).toBe(REAL);
    /** @type {any} */ (els.face).onerror();
    expect(els.face.getAttribute('src')).toBe(FAKE);
    expect(sharedAvatarLoadMemory().failedKeys.has(avatarUrlKey(REAL))).toBe(true);
    for (let i = 1; i < 5; i += 1) {
      applyVenuePickupView(els, view(i));
      expect(els.face.getAttribute('src')).toBe(FAKE);
    }
  });
  it('src が今と同じなら書き直さない', () => {
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, view(0));
    let writes = 0;
    const set = els.face.setAttribute.bind(els.face);
    els.face.setAttribute = (k, v) => {
      if (k === 'src') writes += 1;
      set(k, v);
    };
    for (let i = 1; i < 10; i += 1) applyVenuePickupView(els, view(i));
    expect(writes).toBe(0);
    expect(els.body.textContent).toBe('発言 9');
  });
  it('読めた本物の顔は、avatar が仮の絵で来ても戻さない', () => {
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, view(0));
    /** @type {any} */ (els.face).onload();
    applyVenuePickupView(els, { ...view(1), speaker: { ...speaker, avatar: FAKE } });
    expect(els.face.getAttribute('src')).toBe(REAL);
  });
});
