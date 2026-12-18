// venueMoveDrag.js — 会場の箱を上の持ち手で動かす配線。位置の計算は lib の venueMoveDrag.js。
import {
  VENUE_MOVE_THRESHOLD_PX,
  clampVenueMove,
  isVenueMoveStart,
  normalizeVenueMoveSaved
} from '../lib/venueMoveDrag.js';

/** 覚えた位置（chrome.storage.local） */
export const KEY_VENUE_MOVE_POS = 'nls_venue_move_pos';

export const VENUE_MOVE_DRAG_CSS = `
  .nlsb-toprow, .nlsb-seating > .nlsb-vgrid-mood { cursor: move; }
  .nlsb-toprow a, .nlsb-toprow button, .nlsb-toprow .nlsb-topbar-list { cursor: pointer; }
  .nlsb-move-grip {
    flex: 0 0 auto;
    align-self: stretch;
    display: inline-flex;
    align-items: center;
    margin: 0;
    padding: 0 8px 0 10px;
    border: 0;
    background: transparent;
    color: rgb(207 230 255 / 80%);
    font: inherit;
    font-size: 14px;
    line-height: 1;
    letter-spacing: -1px;
    cursor: move;
    touch-action: none;
    user-select: none;
  }
  .nlsb-move-grip:hover { color: #fff; }
  .nlsb-move-grip:focus-visible { outline: 2px solid rgb(141 200 255); outline-offset: -2px; }
`;

/**
 * @param {HTMLElement} seating 会場の箱
 * @param {{ button: HTMLButtonElement, isMaximized: () => boolean }} maximize
 */
export function bindVenueMoveDrag(seating, maximize) {
  const toprow = seating.querySelector(':scope > .nlsb-toprow');
  if (!(toprow instanceof HTMLElement) || toprow.querySelector('.nlsb-move-grip')) return;
  const doc = seating.ownerDocument;
  const grip = doc.createElement('button');
  grip.type = 'button';
  grip.className = 'nlsb-move-grip';
  grip.textContent = '⋮⋮';
  grip.title = 'つかんで動かす（ダブルクリックで元の位置）';
  grip.setAttribute('aria-label', '会場を動かす');
  toprow.prepend(grip);

  let offset = { dx: 0, dy: 0 };
  const view = () => ({ width: doc.documentElement.clientWidth || window.innerWidth, height: doc.documentElement.clientHeight || window.innerHeight });
  const apply = (/** @type {{ dx: number, dy: number }} */ next) => {
    // 最大化中は CSS が translate を無効にする。通常時の位置は元の高さに戻ってから画面内に収める。
    offset = maximize.isMaximized() ? next : clampVenueMove(next, seating.getBoundingClientRect(), offset, view());
    if (offset.dx || offset.dy) seating.style.translate = offset.dx + 'px ' + offset.dy + 'px';
    else seating.style.removeProperty('translate');
  };
  const storage = globalThis.chrome?.storage?.local;
  try {
    storage?.get(KEY_VENUE_MOVE_POS).then((bag) => {
      const saved = normalizeVenueMoveSaved(bag?.[KEY_VENUE_MOVE_POS]);
      if (saved) apply(saved);
    }).catch(() => {});
  } catch { /* 覚えた位置が無くても既定の位置で出る */ }
  const save = () => {
    try { storage?.set({ [KEY_VENUE_MOVE_POS]: offset }).catch(() => {}); } catch { /* 次に開いたとき既定の位置 */ }
  };
  window.addEventListener('resize', () => apply(offset));

  /** @type {{ id: number, x: number, y: number, dx: number, dy: number, moved: boolean } | null} */
  let drag = null;
  maximize.button.addEventListener('click', () => {
    drag = null;
    if (!maximize.isMaximized()) apply(offset);
  });
  // 上の段（持ち手・会場参加者・空いている所）と、その下の「会場の空気」の帯が持ち手
  const handles = () => [toprow, seating.querySelector(':scope > .nlsb-vgrid-mood')].filter((h) => h instanceof Element);
  const startOk = (/** @type {EventTarget | null} */ t) => handles().some((h) => isVenueMoveStart(t, /** @type {Element} */ (h)));
  seating.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || maximize.isMaximized()) return;
    if (!startOk(/** @type {Element | null} */ (e.target))) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: offset.dx, dy: offset.dy, moved: false };
    if (e.target instanceof Element && e.target.closest('.nlsb-move-grip')) {
      try { seating.setPointerCapture(e.pointerId); } catch { /* 掴めなくても上の段の中では動く */ }
      e.preventDefault();
    }
  });
  seating.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x;
    const my = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(mx, my) < VENUE_MOVE_THRESHOLD_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      try { seating.setPointerCapture(e.pointerId); } catch { /* 同上 */ }
    }
    apply({ dx: drag.dx + mx, dy: drag.dy + my });
    e.preventDefault();
  });
  const end = (/** @type {PointerEvent} */ e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const moved = drag.moved;
    drag = null;
    if (moved) save();
  };
  seating.addEventListener('pointerup', end);
  seating.addEventListener('pointercancel', end);
  grip.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (maximize.isMaximized()) return;
    apply({ dx: 0, dy: 0 });
    save();
  });
}
