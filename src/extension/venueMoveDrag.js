// venueMoveDrag.js — 会場の箱を上の持ち手で動かす配線。位置の計算は lib の venueMoveDrag.js。
import {
  VENUE_MOVE_THRESHOLD_PX,
  clampVenueMove,
  isVenueMoveStart,
  normalizeVenueMoveSaved
} from '../lib/venueMoveDrag.js';
import { setFixedLabel } from '../lib/noPageTranslate.js';
import { isOutsideVenueWindow, venueWindowDragPosition } from '../lib/venueWindowGeometry.js';

/** 覚えた位置（chrome.storage.local） */
export const KEY_VENUE_MOVE_POS = 'nls_venue_move_pos';

export const VENUE_MOVE_DRAG_CSS = `
  .nlsb-toprow, .nlsb-seating > .nlsb-atm { cursor: move; }
  .nlsb-toprow { position: relative; }
  .nlsb-toprow a, .nlsb-toprow button, .nlsb-toprow .nlsb-topbar-list { cursor: pointer; }
  .nlsb-move-grip {
    flex: 0 0 auto;
    align-self: center;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin: 0 6px 0 8px;
    padding: 3px 10px;
    border: 1px dashed rgb(141 200 255 / 60%);
    border-radius: 6px;
    background: rgb(30 41 56 / 70%);
    color: #cfe6ff;
    font: inherit;
    font-size: 12px;
    line-height: 1.2;
    white-space: nowrap;
    cursor: move;
    touch-action: none;
    user-select: none;
  }
  .nlsb-move-grip:hover { color: #fff; border-style: solid; }
  .nlsb-move-grip:focus-visible { outline: 2px solid rgb(141 200 255); outline-offset: 2px; }
  .nlsb-move-out-hint {
    position: absolute;
    z-index: 5;
    left: 8px;
    top: calc(100% + 6px);
    padding: 5px 12px;
    border: 1px solid rgb(141 200 255 / 60%);
    border-radius: 6px;
    background: rgb(15 23 42 / 95%);
    color: #fff;
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
  }
  .nlsb-move-out-hint:hover { border-color: #fff; }
`;

/** 窓のふちでこれ以上押し出そうとしたら「別ウィンドウ」を案内する */
const OUT_PUSH_PX = 40;

/**
 * @param {HTMLElement} seating 会場の箱
 * @param {{ button: HTMLButtonElement, isMaximized: () => boolean }} maximize
 * @param {HTMLButtonElement | null} [windowBtn] 別ウィンドウで開くボタン（窓の外へ出したいときの案内先）
 * @param {((at: { x: number, y: number }) => void) | null} [openWindow] 窓の外で離したとき、その画面上の点に別ウィンドウで開く
 */
export function bindVenueMoveDrag(seating, maximize, windowBtn = null, openWindow = null) {
  const toprow = seating.querySelector(':scope > .nlsb-toprow');
  if (!(toprow instanceof HTMLElement) || toprow.querySelector('.nlsb-move-grip')) return;
  const doc = seating.ownerDocument;
  const grip = doc.createElement('button');
  grip.type = 'button';
  grip.className = 'nlsb-move-grip';
  setFixedLabel(grip, '⋮⋮ 動かす');
  grip.title = 'つかんで会場を動かす（ダブルクリックで元の位置）。別のウィンドウやモニターへは「↗ 別ウィンドウ」';
  grip.setAttribute('aria-label', '会場を動かす');
  toprow.prepend(grip);

  let offset = { dx: 0, dy: 0 };
  const view = () => ({ width: doc.documentElement.clientWidth || window.innerWidth, height: doc.documentElement.clientHeight || window.innerHeight });
  const apply = (/** @type {{ dx: number, dy: number }} */ next) => {
    // 最大化中は CSS が translate を無効にする。通常時の位置は元の高さに戻ってから画面内に収める。
    offset = maximize.isMaximized() ? next : clampVenueMove(next, seating.getBoundingClientRect(), offset, view());
    if (offset.dx || offset.dy) seating.style.translate = offset.dx + 'px ' + offset.dy + 'px';
    else seating.style.removeProperty('translate');
    return Math.hypot(next.dx - offset.dx, next.dy - offset.dy);
  };
  // 窓のふちより外へ持っていこうとしたら、その場で別ウィンドウにできるボタンを出す
  //   （「↗ 別ウィンドウ」は畳んだ「ほか」の中にあって、動かしている最中には見えないため）
  const outHint = doc.createElement('button');
  outHint.type = 'button';
  outHint.className = 'nlsb-move-out-hint';
  outHint.textContent = '↗ 別ウィンドウにして、ほかの画面へ動かす';
  outHint.hidden = true;
  const OUT_HINT_TEXT = outHint.textContent;
  const DROP_HINT_TEXT = '↗ ここで離すと、この場所に別ウィンドウで出ます';
  outHint.addEventListener('click', () => windowBtn?.click());
  toprow.append(outHint);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let outHintTimer;
  const showOutHint = (/** @type {boolean} */ on) => {
    if (!windowBtn) return;
    clearTimeout(outHintTimer);
    outHint.hidden = !on;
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
  // 上の段（持ち手・会場参加者・空いている所）と、その下の「場の空気」の帯が持ち手
  const handles = () => [toprow, seating.querySelector(':scope > .nlsb-atm')].filter((h) => h instanceof Element);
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
    if (apply({ dx: drag.dx + mx, dy: drag.dy + my }) > OUT_PUSH_PX) showOutHint(true);
    // 窓の外(ほかのモニター)まで引っぱったら、離せばそこに出ると知らせる
    if (!outHint.hidden) outHint.textContent = openWindow && droppedOutside(e) ? DROP_HINT_TEXT : OUT_HINT_TEXT;
    e.preventDefault();
  });
  const droppedOutside = (/** @type {PointerEvent} */ e) => isOutsideVenueWindow({ x: e.screenX, y: e.screenY }, window);
  const end = (/** @type {PointerEvent} */ e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const moved = drag.moved;
    drag = null;
    outHint.textContent = OUT_HINT_TEXT;
    if (moved && openWindow && e.type === 'pointerup' && droppedOutside(e)) {
      showOutHint(false);
      openWindow({ x: e.screenX, y: e.screenY });
      return;
    }
    if (!outHint.hidden) outHintTimer = setTimeout(() => showOutHint(false), 6000);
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

/**
 * 別ウィンドウの会場: 持ち手で窓そのものを動かす(ほかのモニターへも)。会場の箱は窓いっぱいなので中では動かさない。
 * @param {HTMLElement} seating 会場の箱
 */
export function bindVenueWindowGrip(seating) {
  const toprow = seating.querySelector(':scope > .nlsb-toprow');
  const windows = globalThis.chrome?.windows;
  if (!(toprow instanceof HTMLElement) || !windows || toprow.querySelector('.nlsb-move-grip')) return;
  const grip = seating.ownerDocument.createElement('button');
  grip.type = 'button';
  grip.className = 'nlsb-move-grip';
  setFixedLabel(grip, '⋮⋮ 動かす');
  grip.title = 'つかんでこのウィンドウごと動かす(ほかのモニターへも)';
  toprow.prepend(grip);
  /** @type {{ id: number, left: number, top: number, x: number, y: number } | null} */
  let drag = null;
  /** @type {{ left: number, top: number } | null} */
  let pending = null;
  let busy = false;
  const flush = () => {
    if (busy || !pending) return;
    const pos = pending;
    pending = null;
    busy = true;
    windows.update(windows.WINDOW_ID_CURRENT, pos).catch(() => {}).finally(() => { busy = false; flush(); });
  };
  toprow.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isVenueMoveStart(e.target, toprow)) return;
    drag = { id: e.pointerId, left: window.screenX, top: window.screenY, x: e.screenX, y: e.screenY };
    try { toprow.setPointerCapture(e.pointerId); } catch { /* 掴めなくても上の段の中では動く */ }
    e.preventDefault();
  });
  toprow.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    pending = venueWindowDragPosition(drag, { x: e.screenX, y: e.screenY });
    flush();
  });
  const end = (/** @type {PointerEvent} */ e) => { if (drag && e.pointerId === drag.id) drag = null; };
  toprow.addEventListener('pointerup', end);
  toprow.addEventListener('pointercancel', end);
}
