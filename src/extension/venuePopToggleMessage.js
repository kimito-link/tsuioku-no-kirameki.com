/**
 * 横の欄(POP)の補助ボタンから、ページの会場モードを開く・ページ内パネルを閉じる。
 * ページの会場ボタン(.nlsb-toggle)と、ページ内パネルの × を押したのと同じ動きにする。
 */
import { POP_VENUE_MESSAGE } from '../lib/popHelpers.js';

export function installVenuePopToggleMessage() {
  try {
    // ニコ生など all_frames: true の子フレームが先に { ok: false } を返してトップ枠の応答を奪うのを防ぐ。
    if (typeof window !== 'undefined' && window.top !== window) return;
    if (typeof document !== 'undefined' && document.documentElement) {
      if (document.documentElement.hasAttribute('data-nl-pop-venue-msg')) return;
      document.documentElement.setAttribute('data-nl-pop-venue-msg', '1');
    }
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== POP_VENUE_MESSAGE) return false;
      if (msg.action === 'close-inline') {
        const btn = /** @type {HTMLElement|null} */ (document.querySelector('[data-nls-inline-close]'));
        const host = document.getElementById('nls-inline-popup-host');
        if (!btn || !host || getComputedStyle(host).display === 'none') { sendResponse({ ok: false }); return false; }
        btn.click();
        sendResponse({ ok: true });
        return false;
      }
      const toggle = /** @type {HTMLElement|null} */ (document.querySelector('#nlsb-early-entry .nlsb-toggle') || document.querySelector('.nlsb-toggle')); // 会場の本体が届く前・一覧のページでは、先に出したボタンを押す
      const root = toggle?.closest('#nlsb-venue-root');
      if (!toggle || (root instanceof HTMLElement && root.hidden)) {
        sendResponse({ ok: false });
        return false;
      }
      const isOpen = () => document.documentElement.classList.contains('nlsb-venue-open')
        || toggle.getAttribute('aria-expanded') === 'true';
      if (msg.action === 'open' && !isOpen()) toggle.click();
      else if (msg.toggle === true) toggle.click();
      sendResponse({ ok: true, open: isOpen() });
      return false;
    });
  } catch { /* 拡張の外では何もしない */ }
}
