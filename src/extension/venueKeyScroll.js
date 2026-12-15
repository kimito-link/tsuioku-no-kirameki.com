// venueKeyScroll.js
// 2026-12-16 りんく(タッチパッドのノートPC)「マウスなしでも会場を動かせるように」。
//   2本指スクロールは会場(.nlsb-seats)の overflow-y:auto のまま効く。ここで足すのは2つ:
//   - 会場を押したあと、矢印キー・PageUp/Down・Home/End で動かす(ページ側のショートカット=YouTube の矢印で早送り等へは渡さない)
//   - 下へ進んだら「先頭へ戻る」ボタンを出す
//   動かす量の決まりは venueDragScroll.js の venueKeyScrollDelta(ドラッグと同じ正本ファイル)。
import { venueKeyScrollDelta, VENUE_KEY_STEP_PX } from '../lib/venueDragScroll.js';

/** 「先頭へ戻る」を出す位置(px)。1段目が見えなくなったくらい。 */
const TOP_BUTTON_AFTER_PX = 40;

export const VENUE_KEY_SCROLL_CSS = `
  .nlsb-seats:focus-visible {
    outline: 2px solid #8dc8ff;
    outline-offset: -2px;
  }
  .nlsb-seats-top-btn {
    position: absolute;
    right: 20px; /* 縦のスクロールバーに重ねない */
    bottom: 10px;
    z-index: 3;
  }
`;

/**
 * @param {HTMLElement} seatsHost 会場の席(縦にスクロールする箱)
 * @returns {HTMLButtonElement} 「先頭へ戻る」ボタン(呼び出し側が席の箱の親に置く)
 */
export function wireVenueKeyScroll(seatsHost) {
  seatsHost.tabIndex = 0;
  seatsHost.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const delta = venueKeyScrollDelta(e.key, seatsHost.clientHeight);
    if (delta === null) return;
    e.preventDefault();
    e.stopPropagation();
    const max = Math.max(0, seatsHost.scrollHeight - seatsHost.clientHeight);
    const top = Math.min(max, Math.max(0, seatsHost.scrollTop + delta));
    // 矢印は押しっぱなしで続けて動くので即座に、大きく飛ぶときだけなめらかに
    seatsHost.scrollTo({ top, behavior: Math.abs(delta) <= VENUE_KEY_STEP_PX ? 'auto' : 'smooth' });
  });

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nlsb-comeview-btn nlsb-seats-top-btn';
  button.textContent = '先頭へ戻る';
  button.hidden = true;
  button.addEventListener('click', () => {
    seatsHost.scrollTo({ top: 0, behavior: 'smooth' });
    seatsHost.focus({ preventScroll: true });
  });
  seatsHost.addEventListener('scroll', () => {
    const away = seatsHost.scrollTop > TOP_BUTTON_AFTER_PX;
    if (button.hidden === away) button.hidden = !away;
  }, { passive: true });
  return button;
}
