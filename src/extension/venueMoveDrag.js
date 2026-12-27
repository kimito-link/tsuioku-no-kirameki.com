// venueMoveDrag.js — 会場の箱を上の持ち手で動かす配線。位置の計算は lib の venueMoveDrag.js。
import {
  VENUE_MOVE_THRESHOLD_PX,
  clampVenueMove,
  isVenueMoveStart,
  normalizeVenueMoveSaved
} from '../lib/venueMoveDrag.js';
import { setFixedLabel } from '../lib/noPageTranslate.js';
import { isOutsideVenueWindow, isVenueWindowRescaled, VENUE_WINDOW_SETTLE_MS, venueWindowDragPosition } from '../lib/venueWindowGeometry.js';

/** 覚えた位置（chrome.storage.local） */
export const KEY_VENUE_MOVE_POS = 'nls_venue_move_pos';

export const VENUE_MOVE_DRAG_CSS = `
  /* つかんでいる間だけ1枚の絵として運ぶ(中の顔を描き直さない)。離したら戻す */
  .nlsb-is-moving { will-change: translate; }
  .nlsb-bar { position: relative; cursor: move; }
  .nlsb-bar button { cursor: pointer; }
  .nlsb-bar .nlsb-move-grip {
    cursor: move;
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
 * 窓の外まで引っぱった会場を別ウィンドウにして、つかんでいる間ポインタについてこさせる。
 * 頼みは1つずつ送り、待っている間に動いた分は最後の位置だけ送る。
 * @param {(extra: object) => Promise<{ ok?: boolean, windowId?: number, width?: number, height?: number } | undefined>} request 裏方への頼み
 * @param {{ x: number, y: number }} at 画面上のポインタ
 * @param {{ onDone: () => void, onFail: () => void }} on 離したあと窓が残った / 窓を開けなかった
 */
export function carryVenueWindow(request, at, on) {
  /** @type {{ x: number, y: number } | null} */
  let next = null;
  let dropped = false;
  let running = true;
  /** 運ぶ窓と、開いたときの大きさ。表示倍率の違うモニターをまたぐと窓の大きさが変わるので、位置と一緒に送り直す。 */
  let win = {};
  const run = async () => {
    running = true;
    while (next) {
      const to = next;
      next = null;
      await request({ ...win, at: to }).catch(() => {}); // 画面の端などで断られても、次の位置へ進む
    }
    running = false;
    if (!dropped) return;
    await request({ ...win, drop: true }).catch(() => {});
    on.onDone();
  };
  request({ at, carrying: true }).then((reply) => {
    if (!reply?.ok) return on.onFail();
    win = { windowId: reply.windowId, width: reply.width, height: reply.height };
    return run();
  }).catch(on.onFail);
  return {
    move: (/** @type {{ x: number, y: number }} */ to) => { next = to; if (!running) void run(); },
    drop: () => { dropped = true; if (!running) void run(); }
  };
}

/**
 * @param {HTMLElement} seating 会場の箱
 * @param {{ button: HTMLButtonElement, isMaximized: () => boolean, restore: () => void }} maximize
 * @param {HTMLButtonElement | null} [windowBtn] 別ウィンドウで開くボタン（窓の外へ出したいときの案内先）
 * @param {{ request: (extra: object) => Promise<any>, close: () => void } | null} [windowed] 窓の外まで引っぱったとき、別ウィンドウにして運ぶ頼み先と、ページ側の会場の閉じ方
 * @param {(by: { dx: number, dy: number } | null) => void} [follow] 箱と一緒に運ぶ物(吹き出しの層)へ、つかんでから動いた分を渡す。離したら null
 */
export function bindVenueMoveDrag(seating, maximize, windowBtn = null, windowed = null, follow = () => {}) {
  const bar = seating.querySelector(':scope > .nlsb-bar');
  if (!(bar instanceof HTMLElement) || bar.querySelector('.nlsb-move-grip')) return;
  const doc = seating.ownerDocument;
  const grip = doc.createElement('button');
  grip.type = 'button';
  grip.className = 'nlsb-move-grip';
  setFixedLabel(grip, '⋮⋮ 動かす');
  grip.title = 'つかんで会場を動かす（ダブルクリックで元の位置）。ブラウザの外まで引っぱると、ほかのモニターへも動かせます';
  grip.setAttribute('aria-label', '会場を動かす');
  bar.prepend(grip);

  let offset = { dx: 0, dy: 0 };
  const view = () => ({ width: doc.documentElement.clientWidth || window.innerWidth, height: doc.documentElement.clientHeight || window.innerHeight });
  const measure = () => ({ rect: seating.getBoundingClientRect(), offset, view: view() });
  /** 今の箱を測って窓の中へ収める。つかんでいる間は、つかんだ時に測った値(from)を使い回す */
  const inside = (/** @type {{ dx: number, dy: number }} */ next, from = measure()) => clampVenueMove(next, from.rect, from.offset, from.view);
  const place = (/** @type {{ dx: number, dy: number }} */ next) => {
    offset = next;
    if (offset.dx || offset.dy) seating.style.translate = offset.dx + 'px ' + offset.dy + 'px';
    else seating.style.removeProperty('translate');
  };
  // 最大化中は CSS が translate を無効にする。通常時の位置は元の高さに戻ってから画面内に収める。
  const apply = (/** @type {{ dx: number, dy: number }} */ next) => place(maximize.isMaximized() ? next : inside(next));
  // 窓のふちより外へ持っていこうとしたら、その場で別ウィンドウにできるボタンを出す
  //   （狭い窓では「別ウィンドウ」がメニューの中にあって、動かしている最中には見えないため）
  const outHint = doc.createElement('button');
  outHint.type = 'button';
  outHint.className = 'nlsb-move-out-hint';
  outHint.textContent = '↗ 別ウィンドウにして、ほかの画面へ動かす';
  outHint.hidden = true;
  outHint.addEventListener('click', () => windowBtn?.click());
  bar.append(outHint);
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

  const stopMoving = () => { seating.classList.remove('nlsb-is-moving'); follow(null); };
  /** @type {{ id: number, x: number, y: number, dx: number, dy: number, moved: boolean, from?: ReturnType<typeof measure>, carry?: ReturnType<typeof carryVenueWindow> } | null} */
  let drag = null;
  let onGrip = false;
  maximize.button.addEventListener('click', () => {
    drag = null;
    if (!maximize.isMaximized()) apply(offset);
    stopMoving();
  });
  seating.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    onGrip = e.target instanceof Element && !!e.target.closest('.nlsb-move-grip');
    if (!isVenueMoveStart(e.target, bar)) return; // 一番上のバー（持ち手・会場参加者・場の空気・空いている所）が持ち手
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: offset.dx, dy: offset.dy, moved: false };
    if (onGrip) {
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
      if (maximize.isMaximized()) {
        // 最大化したままつかんだら元の高さに戻し、つかんだ点の下に上のバーを持ってくる
        maximize.restore();
        const box = bar.getBoundingClientRect();
        drag.dx = offset.dx;
        drag.dy = offset.dy + drag.y - (box.top + box.height / 2);
      }
      // 動かすたびに測ると、席の並べ直しを毎回待つ。測るのはここで1回だけ
      drag.from = measure();
      seating.classList.add('nlsb-is-moving');
    }
    const at = { x: e.screenX, y: e.screenY };
    e.preventDefault();
    if (drag.carry) return drag.carry.move(at);
    const to = { dx: Math.round(drag.dx + mx), dy: Math.round(drag.dy + my) };
    if (windowed && isOutsideVenueWindow({ ...at, pageX: e.clientX }, window)) {
      // 窓の外(ほかのモニター・横の欄の上)まで来た: 別ウィンドウになってポインタについてくる。
      //   ページ側の箱は、消すとつかんだ手が外れるので、離すまで見えなくするだけ
      showOutHint(false);
      seating.style.opacity = '0';
      const back = () => { seating.style.opacity = ''; apply(offset); };
      drag.carry = carryVenueWindow(windowed.request, at, {
        onDone: () => { back(); stopMoving(); windowed.close(); },
        onFail: () => { drag = null; back(); stopMoving(); showOutHint(true); }
      });
      return;
    }
    // つかんでいる間は窓のふちを越えてついてくる(ふちで止めると、動かないように見える)。離したら窓の中へ戻す
    const kept = inside(to, drag.from);
    if (Math.hypot(to.dx - kept.dx, to.dy - kept.dy) > OUT_PUSH_PX) showOutHint(true);
    place(to);
    if (drag.from) follow({ dx: to.dx - drag.from.offset.dx, dy: to.dy - drag.from.offset.dy });
  });
  const end = (/** @type {PointerEvent} */ e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const { moved, carry } = drag;
    drag = null;
    if (carry) return carry.drop();
    if (moved) { apply(offset); stopMoving(); }
    if (!outHint.hidden) outHintTimer = setTimeout(() => showOutHint(false), 6000);
    if (moved) save();
  };
  seating.addEventListener('pointerup', end);
  seating.addEventListener('pointercancel', end);
  seating.addEventListener('lostpointercapture', end); // 窓が増えたときに OS がつかみを外しても、運んだ所で終わる
  // つかんだ間は seating がポインタを受け取るので、ダブルクリックも seating に届く。持ち手の上かは押した時に見ておく
  seating.addEventListener('dblclick', (e) => {
    if (!onGrip || maximize.isMaximized()) return;
    e.preventDefault();
    apply({ dx: 0, dy: 0 });
    save();
  });
}

/**
 * 別ウィンドウの会場: 持ち手で窓そのものを動かす(ほかのモニターへも)。会場の箱は窓いっぱいなので中では動かさない。
 * @param {HTMLElement} seating 会場の箱
 */
export function bindVenueWindowGrip(seating) {
  const bar = seating.querySelector(':scope > .nlsb-bar');
  const windows = globalThis.chrome?.windows;
  if (!(bar instanceof HTMLElement) || !windows || bar.querySelector('.nlsb-move-grip')) return;
  const grip = seating.ownerDocument.createElement('button');
  grip.type = 'button';
  grip.className = 'nlsb-move-grip';
  setFixedLabel(grip, '⋮⋮ 動かす');
  grip.title = 'つかんでこのウィンドウごと動かす(ほかのモニターへも)';
  bar.prepend(grip);
  bindWindowDrag(bar, (target) => isVenueMoveStart(target, bar));
}

/**
 * つかんだ所で、この別ウィンドウを窓ごと動かす(会場の持ち手と、PICK UP だけの窓)。
 * @param {HTMLElement} handle
 * @param {(target: EventTarget | null) => boolean} canStart
 */
export function bindWindowDrag(handle, canStart) {
  const windows = globalThis.chrome.windows;
  /** @type {{ id: number, left: number, top: number, x: number, y: number, width: number, height: number } | null} */
  let drag = null;
  /** @type {{ left: number, top: number, width: number, height: number } | null} */
  let pending = null;
  let busy = false;
  /** 離したときの位置と大きさ。離したあとしばらく見張る。 @type {{ left: number, top: number, width: number, height: number, until: number } | null} */
  let dropped = null;
  const flush = () => {
    if (busy || !pending) return;
    const pos = pending;
    pending = null;
    busy = true;
    windows.update(windows.WINDOW_ID_CURRENT, pos).catch(() => {}).finally(() => { busy = false; flush(); });
  };
  /** 表示倍率の違うモニターへ移ると窓の大きさが変わるので、つかんだときの大きさも一緒に送る。 */
  const move = (/** @type {PointerEvent} */ e) => {
    if (!drag) return;
    pending = { ...venueWindowDragPosition(drag, { x: e.screenX, y: e.screenY }), width: drag.width, height: drag.height };
    flush();
  };
  handle.addEventListener('pointerdown', (e) => {
    dropped = null;
    if (e.button !== 0 || !canStart(e.target)) return;
    drag = { id: e.pointerId, left: window.screenX, top: window.screenY, x: e.screenX, y: e.screenY, width: window.outerWidth, height: window.outerHeight };
    try { handle.setPointerCapture(e.pointerId); } catch { /* 掴めなくても上の段の中では動く */ }
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    move(e);
  });
  const end = (/** @type {PointerEvent} */ e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (pending || window.outerWidth !== drag.width || window.outerHeight !== drag.height) move(e);
    const { width, height } = drag;
    dropped = { ...venueWindowDragPosition(drag, { x: e.screenX, y: e.screenY }), width, height, until: Date.now() + VENUE_WINDOW_SETTLE_MS };
    drag = null;
  };
  // 素早く運んですぐ離すと、Windows が倍率に合わせて窓を広げるのは離したあとになる。そのときは離した大きさへ戻す
  window.addEventListener('resize', () => {
    if (!dropped || Date.now() > dropped.until || !isVenueWindowRescaled(dropped, { width: window.outerWidth, height: window.outerHeight })) return;
    const { left, top, width, height } = dropped;
    pending = { left, top, width, height };
    flush();
  });
  window.addEventListener('keydown', () => { dropped = null; }); // 矢印キーで変えた大きさは戻さない
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
