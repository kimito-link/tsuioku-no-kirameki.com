// venueBubblePlacer.js — 会場(PC)の吹き出しを DOM の実寸から置く薄い層。
// v0.1.1760: 判定(どこに置くか)は src/lib/bubblePlacement.js の純関数。ここは測って・書くだけ。
//   ★被せたくない物=PICK UP 枠・会場の見出し・一覧の案内文・他の吹き出し。会場の帯の外(配信映像)は軽く避ける。
//   ★席が一覧のスクロールの外にあるときは、一覧の見えている縁に寄せ、誰の発言かを名前で添える(.nlsb-bubble--away)。

import { chooseBubblePlacement, resolveVisibleAnchor } from '../lib/bubblePlacement.js';

/** 被せたくない物の重み。数字が大きいほど避ける。 */
export const VENUE_BUBBLE_OBSTACLE_WEIGHTS = { bubble: 5, pickup: 3, header: 3, guide: 2 };

/** @type {WeakMap<Element, { clip: boolean, scroll: boolean }>} */
const _overflowKindCache = new WeakMap();
/** 短時間(100ms)の連続吹き出し配置で getBoundingClientRect を共有する */
let _rectBurstAt = 0;
/** @type {WeakMap<Element, DOMRect>} */
let _rectBurstMap = new WeakMap();

/** @param {Element} el @returns {DOMRect} */
function cachedRect(el) {
  const now = Date.now();
  if (now - _rectBurstAt > 100) {
    _rectBurstAt = now;
    _rectBurstMap = new WeakMap();
  }
  const hit = _rectBurstMap.get(el);
  if (hit) return hit;
  const r = el.getBoundingClientRect();
  _rectBurstMap.set(el, r);
  return r;
}

/**
 * 席を切り取っている枠(overflow が visible でない祖先)の見えている範囲。無ければ null。
 * @param {Element} el @param {Element} stopAt
 * @returns {DOMRect|{left:number,top:number,right:number,bottom:number}|null}
 */
function visibleClipRect(el, stopAt) {
  /** @type {{left:number,top:number,right:number,bottom:number}|null} */
  let clip = null;
  /** @type {DOMRect|null} 一番外側のスクロール枠(会場の一覧) */
  let outerScroll = null;
  for (let p = el.parentElement; p && p !== stopAt; p = p.parentElement) {
    let kind = _overflowKindCache.get(p);
    if (!kind) {
      const cs = getComputedStyle(p);
      kind = {
        clip: !(cs.overflowX === 'visible' && cs.overflowY === 'visible'),
        scroll: /auto|scroll/.test(cs.overflowY),
      };
      _overflowKindCache.set(p, kind);
    }
    if (!kind.clip) continue;
    const r = cachedRect(p);
    if (kind.scroll) outerScroll = r;
    clip = clip
      ? { left: Math.max(clip.left, r.left), top: Math.max(clip.top, r.top), right: Math.min(clip.right, r.right), bottom: Math.min(clip.bottom, r.bottom) }
      : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }
  // ★v0.1.1761: 段がまるごと一覧の外(下)にあると、枠の重なりが空(上端>下端)になる。そのまま使うと縁が段の位置=
  //   一覧の外になり、吹き出しが PICK UP 枠より下(会場の外)に出ていた。空なら一覧のスクロール枠そのものの縁に寄せる。
  if (clip && (clip.bottom <= clip.top || clip.right <= clip.left) && outerScroll) {
    return { left: outerScroll.left, top: outerScroll.top, right: outerScroll.right, bottom: outerScroll.bottom };
  }
  return clip;
}

/** @param {DOMRect|{left:number,top:number,right:number,bottom:number}} r @param {{left:number,top:number}} o */
const rel = (r, o) => ({ left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top });

/**
 * 吹き出し1つを置く。戻り値=置いた箱(レイヤー基準)と向き。次の吹き出しの「避ける物」に使う。
 * @param {object} p
 * @param {HTMLElement} p.layer 吹き出しレイヤー(座標の原点)
 * @param {HTMLElement} p.bubbleEl 吹き出し
 * @param {HTMLElement|null} p.anchorEl 話した人のアバター(無ければ fallback を使う)
 * @param {{x:number,y:number}|null} [p.fallback] 席が無い人の決定座標(レイヤー基準)
 * @param {HTMLElement|null} p.seating 会場の席の帯(ここから外=配信映像は軽く避ける)
 * @param {HTMLElement|null} [p.viewport] 席の一覧のスクロール枠。席が無い人の吹き出しはこの中(下の縁)に出す
 * @param {Element|null} [p.viewportFloor] 一覧の最後にある行(診断)。見えていれば、席が無い人の吹き出しはその上に出す
 * @param {Array<{ el: Element|null, weight: number, clipTo?: Element|null }>} p.obstacleEls clipTo=その枠(一覧のスクロール)で見えている部分だけを避ける
 * @param {Array<{left:number,top:number,right:number,bottom:number}>} p.otherBubbles 他の吹き出しの箱(レイヤー基準)
 * @param {import('../lib/bubblePlacement.js').BubbleSide|null} [p.prefer]
 * @returns {{ box: {left:number,top:number,right:number,bottom:number}, side: string }|null}
 */
export function placeVenueBubble(p) {
  const prepared = prepareVenueBubble(p);
  if (!prepared) return null;
  mountVenueBubble(prepared);
  return commitVenueBubble(measureVenueBubble(prepared), p.otherBubbles);
}

/** 会場の配置ポリシーと同じ場所で、避ける DOM を組み立てる。
 * @param {Element|null} storyDiagHost @param {{root:Element|null}} pickupEls
 * @param {Element|null} header @param {HTMLElement} seatsHost
 */
export function venueBubbleObstacles(storyDiagHost, pickupEls, header, seatsHost) {
  const W = VENUE_BUBBLE_OBSTACLE_WEIGHTS;
  return [
    { el: storyDiagHost, weight: W.guide, clipTo: seatsHost },
    { el: pickupEls.root, weight: W.pickup },
    { el: header, weight: W.header },
    ...Array.from(seatsHost.querySelectorAll('.nl-story-userlane-guide'), (el) => ({ el, weight: W.guide, clipTo: seatsHost }))
  ];
}

/** 同じ束の追加・実寸読取・配置を順にまとめる。衝突判定の順序は変えない。
 * @param {Array<{params:any, prepared?:any, others:()=>any[], done:(result:any)=>void}>} jobs
 */
export function placeVenueBubbleBatch(jobs) {
  const prepared = jobs.map((job) => job.prepared || prepareVenueBubble(job.params));
  for (const item of prepared) if (item) mountVenueBubble(item);
  const measured = prepared.map((item) => item ? measureVenueBubble(item) : null);
  for (let i = 0; i < jobs.length; i++) {
    if (measured[i]) jobs[i].done(commitVenueBubble(measured[i], jobs[i].others()));
  }
}

/** 描画より前に同じ束を配置する。隠れている間は rAF を待たず、閉じたときは discard する。
 * @param {{ requestFrame?:(cb:()=>void)=>number, cancelFrame?:(id:number)=>void,
 *           microtask?:(cb:()=>void)=>void, isHidden?:()=>boolean }} [opts]
 */
export function createVenueBubblePlacementQueue(opts = {}) {
  const request = opts.requestFrame || requestAnimationFrame;
  const cancel = opts.cancelFrame || cancelAnimationFrame;
  const microtask = opts.microtask || queueMicrotask;
  const hidden = opts.isHidden || (() => document.visibilityState === 'hidden');
  /** @type {Set<any>} */
  const pending = new Set();
  /** @type {any[]} */
  const jobs = [];
  /** @type {number|null} */
  let frame = null;
  let scheduled = false;
  /** 既存の箱は依頼時点で確定し、先に依頼された未配置の箱だけ配置後の結果を使う。
   * @param {any[]} bubbles */
  const captureBoxes = (bubbles) => {
    const snapshots = bubbles.map((bubble) => ({ bubble, box: bubble._box, pending: pending.has(bubble) }));
    return () => snapshots.map((item) => item.pending ? item.bubble._box : item.box);
  };
  const take = () => {
    if (frame !== null) cancel(frame);
    frame = null; scheduled = false;
    return jobs.splice(0);
  };
  const flush = () => {
    const batch = take();
    try { placeVenueBubbleBatch(batch); }
    finally { for (const job of batch) job.cleanup(); }
  };
  return {
    captureBoxes, flush,
    discard() { for (const job of take()) job.cleanup(); },
    /** @param {{ bubble:any, params:Parameters<typeof placeVenueBubble>[0], others:any[], afterPlaced?:()=>void }} input */
    add({ bubble, params, others, afterPlaced }) {
      const boxes = captureBoxes(others);
      pending.add(bubble);
      jobs.push({ params, prepared: prepareVenueBubble(params), others: () => boxes().filter(Boolean),
        /** @param {ReturnType<typeof placeVenueBubble>} result */
        done: (result) => {
          if (!result) return;
          bubble._box = result.box; bubble._side = result.side;
          afterPlaced?.();
        },
        cleanup: () => { pending.delete(bubble); if (bubble.removed) bubble.element.remove(); }
      });
      // 描画が止まった窓でも取り消し済みの要素をため続けない。省略せず32件ずつ確定する。
      if (jobs.length >= 32) { flush(); return; }
      if (!scheduled) {
        scheduled = true;
        if (hidden()) microtask(flush);
        else frame = request(flush);
      }
    }
  };
}

/** DOM を変える前に席・枠・避ける物の座標を確定する。 @param {any} p */
export function prepareVenueBubble(p) {
  const { layer, bubbleEl, anchorEl } = p;
  const L = cachedRect(layer);
  /** @type {{left:number,top:number,right:number,bottom:number}} */
  let anchor;
  let away = false;
  let edge = null;
  /** @type {{left:number,top:number,right:number,bottom:number}|null} */
  let clip = null;
  if (anchorEl) {
    clip = visibleClipRect(anchorEl, layer.parentElement || layer);
    const v = resolveVisibleAnchor(rel(anchorEl.getBoundingClientRect(), L), clip ? rel(clip, L) : null);
    anchor = v.anchor;
    away = !v.visible;
    edge = v.edge;
  } else if (p.fallback && p.viewport) {
    const v = rel(cachedRect(p.viewport), L);
    const x = Math.min(Math.max(p.fallback.x, v.left + 24), v.right - 24);
    let floor = v.bottom;
    if (p.viewportFloor && p.viewportFloor.isConnected) {
      const f = rel(cachedRect(p.viewportFloor), L);
      if (f.bottom > f.top && f.top > v.top + 40 && f.top < floor) floor = f.top;
    }
    anchor = { left: x - 1, top: floor - 2, right: x + 1, bottom: floor - 2 };
    away = true;
    edge = 'bottom';
  } else if (p.fallback) {
    anchor = { left: p.fallback.x - 1, top: p.fallback.y, right: p.fallback.x + 1, bottom: p.fallback.y };
  } else {
    return null;
  }
  const obstacles = [];
  for (const o of p.obstacleEls) {
    if (!o.el || !o.el.isConnected) continue;
    let r = rel(cachedRect(o.el), L);
    if (o.clipTo) {
      const c = rel(cachedRect(o.clipTo), L);
      r = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
    }
    if (r.right > r.left && r.bottom > r.top) obstacles.push({ ...r, weight: o.weight });
  }
  const vw = Math.min(L.width, (globalThis.innerWidth || L.width) - L.left);
  return { layer, bubbleEl, anchor, obstacles, seatless: !anchorEl && !!p.viewport,
    bounds: { left: 8, top: 8, right: Math.max(16, vw - 8), bottom: Math.max(16, L.height - 8) },
    home: p.seating ? rel(cachedRect(p.seating), L) : null,
    away, edge, prefer: p.prefer || null };
}

/** @param {any} item */
function mountVenueBubble(item) {
  const { layer, bubbleEl, away, seatless } = item;
  if (bubbleEl.classList.contains('nlsb-bubble--away') !== away) bubbleEl.classList.toggle('nlsb-bubble--away', away);
  if (bubbleEl.classList.contains('nlsb-bubble--seatless') !== seatless) bubbleEl.classList.toggle('nlsb-bubble--seatless', seatless);
  if (!bubbleEl.isConnected) layer.appendChild(bubbleEl);
}

/** @param {any} prepared */
function measureVenueBubble(prepared) {
  return { ...prepared, w: prepared.bubbleEl.offsetWidth || 160, h: prepared.bubbleEl.offsetHeight || 40 };
}

/** @param {any} measured @param {any[]} otherBubbles */
function commitVenueBubble(measured, otherBubbles) {
  const { bubbleEl, w, h, anchor, obstacles, bounds, home, away, edge, prefer } = measured;
  for (const r of otherBubbles) obstacles.push({ ...r, weight: VENUE_BUBBLE_OBSTACLE_WEIGHTS.bubble });
  const pl = chooseBubblePlacement({
    anchor,
    size: { w, h },
    bounds,
    obstacles,
    home,
    outsideWeight: 0.5,
    gap: away ? 4 : 10,
    sides: edge === 'bottom' ? ['top'] : edge === 'top' ? ['bottom'] : undefined,
    prefer
  });
  // 同じ位置の再追従では属性も触らない。MutationObserver とスタイルの再計算を起こさない。
  if (bubbleEl.dataset.side !== pl.side) bubbleEl.dataset.side = pl.side;
  const tail = `${pl.tail}px`;
  if (bubbleEl.style.getPropertyValue('--nlsb-bubble-tail') !== tail) bubbleEl.style.setProperty('--nlsb-bubble-tail', tail);
  const left = `${pl.left}px`;
  if (bubbleEl.style.left !== left) bubbleEl.style.left = left;
  // 吹き出しは translateY(-100%)(既存のアニメと共通)=top には下端を書く。
  const top = `${pl.top + h}px`;
  if (bubbleEl.style.top !== top) bubbleEl.style.top = top;
  return { box: { left: pl.left, top: pl.top, right: pl.left + w, bottom: pl.top + h }, side: pl.side };
}

/** @type {WeakMap<Element, { width: number, height: number }>} */
const _layerSizeCache = new WeakMap();
/** @type {ResizeObserver | null} */
let _layerSizeObserver = null;
/** @type {WeakSet<Element>} 見張り始めた層(observe を2回呼ぶと最初の知らせがまた来るので1回だけ) */
const _layerSizeObserved = new WeakSet();
/** @type {WeakMap<Element, boolean>} 見張りの最初の知らせ(今の大きさを伝えるだけ)は捨てない */
const _layerSizeFirstSeen = new WeakMap();

/**
 * 吹き出しの層の幅・高さ(位置は要らない所用)。2026-12-05 遅い PC で会場が重い件:
 *   席の無い人の吹き出しのたびに層の getBoundingClientRect を読み、直前の DOM 変更のレイアウトを
 *   その場でやらせていた(1x で30秒 約0.35秒)。大きさは変わったときだけ測り直す(ResizeObserver で捨てる)。
 * @param {Element} el
 * @returns {{ width: number, height: number }}
 */
export function layerSizeCached(el) {
  const hit = _layerSizeCache.get(el);
  if (hit) return hit;
  const r = el.getBoundingClientRect();
  const v = { width: r.width, height: r.height };
  if (v.width > 0 && v.height > 0 && typeof ResizeObserver === 'function') {
    try {
      if (!_layerSizeObserver) {
        _layerSizeObserver = new ResizeObserver((entries) => {
          for (const e of entries) {
            if (!_layerSizeFirstSeen.get(e.target)) {
              _layerSizeFirstSeen.set(e.target, true);
              continue;
            }
            _layerSizeCache.delete(e.target);
          }
        });
      }
      if (!_layerSizeObserved.has(el)) {
        _layerSizeObserved.add(el);
        _layerSizeObserver.observe(el);
      }
      _layerSizeCache.set(el, v);
    } catch {
      /* 見張れなければ毎回測る(今までどおり) */
    }
  }
  return v;
}
