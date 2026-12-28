/**
 * 会場と PICK UP のどちらを前に出すか(りんく 2026-12-28「会場モードとピックアップを前面にする・背面にするみたいなのあってもいい」)。全サービス共通。
 *   切り替えは PICK UP のボタン1つ。背面の間は会場の一番上の段にもボタンを出す(会場に全部隠れても戻せる)。
 *   覚える値は KEY_VENUE_PICKUP_BEHIND。重なりの CSS は lib/venuePickupBanner.js の data-behind。
 *   会場の箱は映像の上では透けるので、後ろの枠は箱の下になる所を切り抜く(席の名前に本文が重なって読めなくなる)。
 * @module venuePickupLayer
 */
import { KEY_VENUE_PICKUP_BEHIND } from '../lib/storageKeys.js';
import { safeStorageLocalGet, safeStorageLocalSet } from '../lib/safeStorageLocal.js';

/**
 * @param {HTMLElement} root PICK UP の枠
 * @param {{ toggle: HTMLButtonElement, bar: HTMLButtonElement, isOut: () => boolean, onChange: () => void }} parts toggle は枠の上、bar は会場の一番上の段
 */
export function createVenuePickupLayer(root, { toggle, bar, isOut, onChange }) {
  /** 前に来る会場の箱 @type {HTMLElement | null} */
  let cover = null;
  /**
   * 箱の下になる所を切り抜く。切り抜いた残りは、観客の絵など箱のほかの飾りより前に出す。
   * 動かしている間は切り抜きがずれるので、止まるまでは切り抜かず、会場全体の下に置く(data-behind="under")。
   */
  const clip = (/** @type {boolean} */ on) => {
    const p = root.getBoundingClientRect();
    if (isBehind()) root.setAttribute('data-behind', on ? '' : 'under');
    const c = on && isBehind() && cover?.getBoundingClientRect();
    if (!c || c.left >= p.right || c.right <= p.left || c.top >= p.bottom || c.bottom <= p.top) return root.style.removeProperty('clip-path');
    const [l, t, r, b] = [c.left - p.left, c.top - p.top, c.right - p.left, c.bottom - p.top].map((v) => `${Math.round(v)}px`);
    root.style.clipPath = `polygon(evenodd, -99px -99px, 9999px -99px, 9999px 9999px, -99px 9999px, -99px -99px, ${l} ${t}, ${r} ${t}, ${r} ${b}, ${l} ${b}, ${l} ${t})`;
  };
  const isBehind = () => root.hasAttribute('data-behind');
  bar.textContent = 'PICK UP を前へ';
  bar.title = '会場の後ろにある PICK UP を前に出します';
  /** 枠が空・別ウィンドウの間は、前へ出す物が無い。 */
  const sync = () => {
    bar.hidden = !isBehind() || isOut() || root.hasAttribute('data-empty');
    clip(!root.hasAttribute('data-dragging'));
  };
  const paint = (/** @type {boolean} */ behind) => {
    root.toggleAttribute('data-behind', behind);
    toggle.textContent = behind ? '前へ' : '後ろへ';
    toggle.title = behind ? 'PICK UP を会場の前に出す' : 'PICK UP を会場の後ろに回す';
    sync();
    onChange();
  };
  const choose = (/** @type {boolean} */ behind) => {
    paint(behind);
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_BEHIND]: behind }).catch(() => {});
  };
  toggle.addEventListener('click', () => choose(!isBehind()));
  bar.addEventListener('click', () => choose(false));
  paint(false);
  void safeStorageLocalGet(KEY_VENUE_PICKUP_BEHIND).then((bag) => {
    if (bag?.[KEY_VENUE_PICKUP_BEHIND] === true) paint(true);
  }).catch(() => {});
  return {
    isBehind,
    sync,
    unclip: () => { if (root.getAttribute('data-behind') === '') clip(false); },
    coverBy: (/** @type {HTMLElement} */ el) => { cover = el; }
  };
}
