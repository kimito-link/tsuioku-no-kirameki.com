/**
 * 横の欄(POP)の外で押されたスクロールキーを、POP の中へ転送する。
 *  - installSidepanelOuterKeyForward: サイドパネルの外側(sidepanel.html)。開いた直後は焦点が外の body にあり、
 *    キーが中の popup(iframe)に届かないので、外で受けた上下キーを中へ送る。
 *  - installInlinePanelKeyForward: 視聴ページのページ内パネル。ポインタがパネルの上にあるとき、
 *    ページではなくパネルを動かす(ページの入力欄に焦点があるときはページのまま)。
 * 中の popup は wirePopKeyboardScroll が合図を受けて .nl-main を動かす。
 * どのプラットフォームも同じ sidepanel.html とページ内パネルの入れ物(#nls-inline-popup-host)を使うので、ここ1か所で効く。
 */
import { POP_KEY_SCROLL_MESSAGE, POP_POINTER_OVER_MESSAGE, shouldForwardPopScrollKey, popScrollKeyTargetIsEditor } from '../lib/popScrollKeyForward.js';

/** @param {HTMLIFrameElement|null|undefined} ifr @param {string} key */
function postKey(ifr, key) {
  try {
    if (!ifr || !ifr.contentWindow) return false;
    ifr.contentWindow.postMessage({ type: POP_KEY_SCROLL_MESSAGE, key }, '*');
    return true;
  } catch {
    return false;
  }
}

export function installSidepanelOuterKeyForward() {
  try {
    if (window.parent !== window) return;
    if (document.documentElement.hasAttribute('data-nl-pop-outer-keys')) return;
    document.documentElement.setAttribute('data-nl-pop-outer-keys', '1');
    document.addEventListener('keydown', (e) => {
      if (!shouldForwardPopScrollKey(e)) return;
      // 中の iframe に焦点があれば、キーは中で直接処理される(ここには届かない)。
      const ifr = /** @type {HTMLIFrameElement|null} */ (document.querySelector('iframe[data-nl-src]'));
      if (!ifr || document.activeElement === ifr) return;
      if (popScrollKeyTargetIsEditor(e.target)) return;
      if (postKey(ifr, e.key)) e.preventDefault();
    });
  } catch { /* 転送できなくても中をクリックすればキーは効く */ }
}

export function installInlinePanelKeyForward() {
  try {
    if (window.top !== window) return;
    if (document.documentElement.hasAttribute('data-nl-pop-inline-keys')) return;
    document.documentElement.setAttribute('data-nl-pop-inline-keys', '1');
    // ポインタがページ内パネルの上にあるか。パネルの中(iframe)に入ると親ページには pointer の出来事が届かないので、
    // 中の popup が pointerenter/pointerleave を合図(NLS_POP_POINTER_OVER)で知らせてくる。
    let over = false;
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || typeof d !== 'object' || d.type !== POP_POINTER_OVER_MESSAGE) return;
      const host = document.getElementById('nls-inline-popup-host');
      const ifr = host && host.querySelector('iframe');
      if (!ifr || e.source !== ifr.contentWindow) return;
      over = d.over === true;
    });
    // パネルから外へ出ると、中の pointerleave は届かないことがある。親ページに pointer の動きが届けば、ポインタはパネルの外にある。
    document.addEventListener('pointermove', (e) => {
      if (!over) return;
      const host = document.getElementById('nls-inline-popup-host');
      if (!host || !(e.target instanceof Node) || !host.contains(e.target)) over = false;
    }, { passive: true, capture: true });
    document.addEventListener('keydown', (e) => {
      if (!shouldForwardPopScrollKey(e)) return;
      const host = document.getElementById('nls-inline-popup-host');
      if (!host || !(over || host.matches(':hover'))) return;
      if (getComputedStyle(host).visibility === 'hidden' || getComputedStyle(host).display === 'none') return;
      const active = document.activeElement;
      if (popScrollKeyTargetIsEditor(active) || popScrollKeyTargetIsEditor(e.target)) return;
      const ifr = /** @type {HTMLIFrameElement|null} */ (host.querySelector('iframe'));
      if (!ifr || active === ifr) return;
      if (postKey(ifr, e.key)) e.preventDefault();
    });
  } catch { /* 転送できなくてもホイールとタッチパッドは効く */ }
}
