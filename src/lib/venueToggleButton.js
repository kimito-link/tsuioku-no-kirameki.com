// venueToggleButton.js — 「🏟 会場モード」ボタンの正本(文字・見た目・先に出す・会場へ渡す。全サービス共通)。
//   会場の本体(1.8MB)は裏方の返事を待って載るので、それを待って出すと、裏方がふさがった秒数だけボタンも遅れた(2026-12-26 りんく「ひらいた瞬間会場モードがでなかった」)。
//   → ページの入口がこのボタンだけ先に出し、会場は届いたら同じボタンを引き取る。先に押された分は覚えておいて、引き取ったときに開く。
// @layer L2
import { LOADING_MARK_CSS, markLoading } from './loadingMark.js';
import { appendPageUi } from './noPageTranslate.js';

export const VENUE_TOGGLE_LABEL = '🏟 会場モード';
export const VENUE_TOGGLE_OPENING_LABEL = '会場をひらいています';
const EARLY_HOST_ID = 'nlsb-early-entry';
const PRESSED_ATTR = 'data-nl-early-pressed';
const HELD_ATTR = 'data-nl-early-held';
/** 会場がボタンを引き取ったときに document へ出す合図(入口の計器が受ける) */
export const VENUE_TOGGLE_ADOPTED_EVENT = 'nlsb-toggle-adopted';

export const VENUE_TOGGLE_CSS = `
  .nlsb-toggle {
    position: fixed;
    right: 20px;
    bottom: 20px;
    /* 画面の下いっぱいに出るパネル(2147483646)に隠れない。同じ値なら後ろに置かれたこちらが上になる */
    z-index: 2147483646;
    min-height: 44px;
    padding: 12px 20px;
    border: 2px solid rgb(255 255 255 / 90%);
    border-radius: 999px;
    background: linear-gradient(135deg, #ff8fb1, #ff6f9c);
    color: #fff;
    letter-spacing: 0.02em;
    box-shadow: 0 6px 20px rgb(214 51 108 / 45%), 0 2px 6px rgb(0 0 0 / 25%);
    cursor: pointer;
    pointer-events: auto;
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    line-height: 1;
    transition: transform 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;
  }
  .nlsb-toggle:hover {
    background: linear-gradient(135deg, #ff7ea6, #ff5e91);
    transform: translateY(-2px);
    box-shadow: 0 10px 26px rgb(214 51 108 / 55%), 0 2px 6px rgb(0 0 0 / 25%);
  }
  .nlsb-toggle:focus-visible {
    outline: 2px solid #8dc8ff;
    outline-offset: 2px;
  }
  @media (width <= 900px) {
    /* 狭い窓では、ページの右下の操作(コメント入力欄まわり)と重ならないよう少し上へ寄せる */
    .nlsb-toggle {
      right: 12px;
      bottom: 76px;
      font-size: 14px;
      padding: 10px 16px;
    }
  }
  /* 動きを減らす設定の人には拡大アニメを出さない */
  @media (prefers-reduced-motion: reduce) {
    .nlsb-toggle {
      transition: none;
    }
    .nlsb-toggle:hover {
      transform: none;
    }
  }
`;

/** @param {Document} doc @returns {HTMLButtonElement} */
function createVenueToggle(doc) {
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'nlsb-toggle';
  toggle.textContent = VENUE_TOGGLE_LABEL;
  toggle.title = '応援してくれた人を会場の席に並べて見る画面を開きます';
  return toggle;
}

/** @param {Document} doc @returns {HTMLButtonElement | null} */
export function earlyVenueToggle(doc) {
  return doc.querySelector(`#${EARLY_HOST_ID} .nlsb-toggle`);
}

/** @param {HTMLButtonElement} toggle @param {boolean} opening */
function paintOpening(toggle, opening) {
  toggle.textContent = opening ? VENUE_TOGGLE_OPENING_LABEL : VENUE_TOGGLE_LABEL;
  markLoading(toggle, opening ? 'text' : '');
  if (opening) toggle.setAttribute(PRESSED_ATTR, '');
  else toggle.removeAttribute(PRESSED_ATTR);
}

/**
 * 会場の本体より先にボタンだけを出す。会場がもうあるページでは何もしない。
 * @param {Document} doc
 * @param {() => void} onPress 押されたとき(会場を頼み直す)
 * @param {{ besideVenue?: boolean }} [opts] besideVenue=会場が隠れて残っている一覧のページでも出す
 * @returns {boolean} 出したか
 */
export function showEarlyVenueToggle(doc, onPress, { besideVenue = false } = {}) {
  if (besideVenue ? earlyVenueToggle(doc) : doc.querySelector('.nlsb-toggle')) return false;
  const host = doc.createElement('div');
  host.id = EARLY_HOST_ID;
  host.style.cssText = 'font: 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const style = doc.createElement('style');
  style.textContent = VENUE_TOGGLE_CSS + LOADING_MARK_CSS;
  const toggle = createVenueToggle(doc);
  toggle.addEventListener('click', () => {
    if (!toggle.closest(`#${EARLY_HOST_ID}`)) return; // 会場が引き取ったあとは、会場が受ける
    paintOpening(toggle, true);
    onPress();
  });
  // 指は、離すと位置の下のボタンへブラウザが押した合図を送り直すので、数えない
  toggle.addEventListener('pointerdown', (ev) => { if (ev.button === 0 && ev.pointerType !== 'touch') toggle.setAttribute(HELD_ATTR, ''); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) toggle.addEventListener(type, () => toggle.removeAttribute(HELD_ATTR));
  host.append(style, toggle);
  appendPageUi(doc.documentElement, host);
  return true;
}

/** 会場を出さないページへ移った・設定で隠しているとき。会場が引き取ったボタンには触らない @param {Document} doc */
export function removeEarlyVenueToggle(doc) {
  doc.getElementById(EARLY_HOST_ID)?.remove();
}

/** 会場がいつまでも届かないとき、押す前の見た目に戻す @param {Document} doc */
export function resetEarlyVenueToggle(doc) {
  const toggle = earlyVenueToggle(doc);
  if (toggle) paintOpening(toggle, false);
}

/** 押しても開けなかった理由を、ボタンの中に出す @param {Document} doc @param {string} text */
export function explainEarlyVenueToggle(doc, text) {
  const toggle = earlyVenueToggle(doc);
  if (!toggle) return;
  paintOpening(toggle, false);
  toggle.textContent = text;
  setTimeout(() => { if (toggle.textContent === text) toggle.textContent = VENUE_TOGGLE_LABEL; }, 4000);
}

/**
 * マウスのボタンを下ろしている間に要素を差し替えると、Chrome は離してもクリックを出さない(押したのに開かない)。
 * 離した所が会場ボタンなら、代わりに押す。
 * @param {Document} doc
 */
function finishHeldPress(doc) {
  const end = (/** @type {Event} */ ev) => {
    doc.removeEventListener('pointerup', end, true);
    doc.removeEventListener('pointercancel', end, true);
    if (ev.type !== 'pointerup') return;
    const toggle = /** @type {HTMLElement | null} */ (/** @type {Element} */ (ev.target)?.closest?.('.nlsb-toggle') ?? null);
    if (!toggle) return;
    let clicked = false;
    const mark = () => { clicked = true; };
    toggle.addEventListener('click', mark, { once: true });
    setTimeout(() => {
      toggle.removeEventListener('click', mark);
      if (!clicked) toggle.click();
    }, 0);
  };
  doc.addEventListener('pointerup', end, true);
  doc.addEventListener('pointercancel', end, true);
}

/**
 * 会場の本体が使うボタン。先に出したものがあれば同じ要素を引き取る(ちらつかず、押しかけの指も空振りしない)。
 * @param {Document} doc
 * @returns {{ toggle: HTMLButtonElement, pressed: boolean }} pressed=会場が届く前に押されていた
 */
export function takeVenueToggle(doc) {
  const early = earlyVenueToggle(doc);
  if (!early) return { toggle: createVenueToggle(doc), pressed: false };
  const pressed = early.hasAttribute(PRESSED_ATTR);
  paintOpening(early, false);
  if (early.hasAttribute(HELD_ATTR)) finishHeldPress(doc);
  early.removeAttribute(HELD_ATTR);
  early.remove();
  removeEarlyVenueToggle(doc);
  doc.dispatchEvent(new CustomEvent(VENUE_TOGGLE_ADOPTED_EVENT));
  return { toggle: early, pressed };
}
