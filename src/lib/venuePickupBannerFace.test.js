// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyVenuePickupView, createVenuePickupBanner, refreshVenuePickupFace } from './venuePickupBanner.js';
import { setNicoAnonymousEnabled } from './nicoAnonymousDisplay.js';
import { setPersonFaceResolver } from './personDisplayResolver.js';
import { resolvePickupSpeaker } from './venuePickupSpeaker.js';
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
  setPersonFaceResolver(null);
  setNicoAnonymousEnabled(true);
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

/** 2026-12-26 りんく「PICKUPが自分のサムネになってない」: ニコ生以外の全員が頭文字の丸になっていた */
describe('ニコ生以外の人の PICK UP の顔', () => {
  const OTHER = '8123456789';
  const MINE = 'https://yt4.ggpht.com/own-face=s64';
  const other = () => ({ text: 'おはよう', meta: '', empty: false, speaker: resolvePickupSpeaker({ userId: OTHER, name: '@jibun' }) });

  beforeEach(() => setNicoAnonymousEnabled(false));
  it('本人のアイコンが分かっていれば、それを出す', () => {
    setPersonFaceResolver((uid) => (uid === OTHER ? MINE : ''));
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, other());
    expect(els.face.getAttribute('src')).toBe(MINE);
    expect(els.root.dataset.nlPickupAvatar).toBe(MINE);
  });
  it('発言のあとでアイコンが分かったら、同じ発言のまま顔を替える', () => {
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, other());
    expect(els.face.getAttribute('src')).toMatch(/^data:image/);
    refreshVenuePickupFace(els);
    expect(els.face.getAttribute('src')).toMatch(/^data:image/);
    setPersonFaceResolver(() => MINE);
    refreshVenuePickupFace(els);
    expect(els.face.getAttribute('src')).toBe(MINE);
    expect(els.root.dataset.nlPickupAvatar).toBe(MINE);
  });
  it('アイコンが読めなかった人は、描き直しても仮の絵のまま', () => {
    setPersonFaceResolver(() => MINE);
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, other());
    /** @type {any} */ (els.face).onerror();
    refreshVenuePickupFace(els);
    expect(els.face.getAttribute('src')).toMatch(/^data:image/);
    sharedAvatarLoadMemory().failedKeys.delete(avatarUrlKey(MINE));
  });
});
