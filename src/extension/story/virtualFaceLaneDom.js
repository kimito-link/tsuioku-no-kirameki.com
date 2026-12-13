/**
 * 顔グリッド仮想化の DOM 取り付け（スクロール枠の計測・余白・聞き取り）。
 * 計算そのものは src/lib/virtualFaceGrid.js（純粋）。MutationObserver は使わない。
 */
import {
  VIRTUAL_FACE_CELL_W,
  VIRTUAL_FACE_ROW_H,
  VIRTUAL_FACE_GAP,
} from '../../lib/virtualFaceGrid.js';

/**
 * 視聴ページの document / body は、コメント欄の自動スクロールで頻繁に動く。
 * それを顔レーンのスクロール枠にすると、配信のたびに描き直しが走る。
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
export function isPageRootScrollParent(el) {
  if (!el) return true;
  const doc = el.ownerDocument;
  if (!doc) return false;
  return el === doc.documentElement || el === doc.body || el === doc.scrollingElement;
}

/**
 * 会場モードの段の器の中にあるか。席番号が無い名簿でも、会場の中では仮想化しない。
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
export function laneElLooksLikeVenue(el) {
  if (!el || typeof el.closest !== 'function') return false;
  return !!(el.closest('.nlsb-venue-lane-stack') || el.closest('#nlsb-venue-root') || el.closest('.nlsb-root'));
}


/**
 * @param {Element | null | undefined} el
 * @returns {Element | null}
 */
export function findScrollParent(el) {
  if (!el) return null;
  // 横の欄のスクロールは .nl-main が正本（popup / yt-sidepanel）。ここを優先する。
  if (typeof el.closest === 'function') {
    const main = el.closest('.nl-main');
    if (main && !isPageRootScrollParent(main)) return main;
  }
  if (!el.parentElement) return null;
  let p = el.parentElement;
  const doc = el.ownerDocument;
  while (p && p !== doc.documentElement) {
    if (isPageRootScrollParent(p)) break;
    let oy = '';
    try {
      oy = (doc.defaultView && doc.defaultView.getComputedStyle(p).overflowY) || '';
    } catch {
      oy = '';
    }
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return p;
    p = p.parentElement;
  }
  // ページ根には付けない。測れなければ呼び出し側が fallback を使う。
  return null;
}

/** @type {WeakMap<HTMLElement, { width: number, viewHeight: number, scrollParent: Element | null, rowH: number, dirty: boolean }>} */
const _virtualLaneGeoCache = new WeakMap();

/**
 * 寸法が変わったときだけ再計測させるためにキャッシュを無効化する。
 * @param {HTMLElement | null | undefined} el
 */
export function invalidateVirtualLaneGeometry(el) {
  if (!el) return;
  const cached = _virtualLaneGeoCache.get(el);
  if (cached) cached.dirty = true;
}

/**
 * 幅と視野の高さが測れないときは fallbackVirtualLaneGeometry を使う（人数が多くても全員を DOM に置かない）。
 * 寸法が変わっていないときは getComputedStyle / セル高の再計測を省き、スクロール位置だけ更新する。
 * @param {HTMLElement | null | undefined} el
 * @returns {{ width: number, viewHeight: number, scrollTop: number, scrollParent: Element | null, rowH: number } | null}
 */
export function measureVirtualLaneGeometry(el) {
  if (!el) return null;
  const width = Math.floor(el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0);
  if (width < VIRTUAL_FACE_CELL_W) return null;
  const cached = _virtualLaneGeoCache.get(el);
  if (
    cached &&
    !cached.dirty &&
    cached.width === width &&
    cached.scrollParent &&
    cached.scrollParent.isConnected !== false
  ) {
    const vh = Math.floor(/** @type {any} */ (cached.scrollParent).clientHeight || 0);
    if (vh === cached.viewHeight && vh >= VIRTUAL_FACE_ROW_H / 2) {
      const scrollTop = laneScrollOffset(el, cached.scrollParent);
      return { width, viewHeight: vh, scrollTop, scrollParent: cached.scrollParent, rowH: cached.rowH };
    }
  }
  // 段に max-height 付きの CSS 窓があるときだけ、段自身をスクロール枠にする（たぬ姉段）。
  // max-height 無しの overflow:auto だと clientHeight が中身と同じになり、全員が「見えている」と誤る。
  const { overflowY, maxHeight } = (() => {
    try {
      const w = el.ownerDocument && el.ownerDocument.defaultView;
      const cs = w ? w.getComputedStyle(el) : null;
      return { overflowY: (cs && cs.overflowY) || '', maxHeight: (cs && cs.maxHeight) || '' };
    } catch {
      return { overflowY: '', maxHeight: '' };
    }
  })();
  const laneIsCssWindow = (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay')
    && !!maxHeight && maxHeight !== 'none' && maxHeight !== '0px';
  const scrollParent = laneIsCssWindow ? el : findScrollParent(el);
  let viewHeight = 0;
  let scrollTop = 0;
  if (scrollParent) {
    viewHeight = Math.floor(/** @type {any} */ (scrollParent).clientHeight || 0);
    scrollTop = laneScrollOffset(el, scrollParent);
  }
  if (viewHeight < VIRTUAL_FACE_ROW_H / 2) return null;
  let rowH = VIRTUAL_FACE_ROW_H;
  try {
    const cell = el.querySelector && el.querySelector('.nl-story-userlane-cell');
    if (cell && typeof cell.getBoundingClientRect === 'function') {
      const h = cell.getBoundingClientRect().height;
      if (h > 0) {
        let gap = VIRTUAL_FACE_GAP;
        const w = el.ownerDocument && el.ownerDocument.defaultView;
        if (w) {
          const cs = w.getComputedStyle(el);
          const g = Number.parseFloat(cs.rowGap || cs.gap || '');
          if (Number.isFinite(g) && g >= 0) gap = g;
        }
        rowH = h + gap;
      }
    }
  } catch { /* 測れなければ既定 */ }
  _virtualLaneGeoCache.set(el, { width, viewHeight, scrollParent, rowH, dirty: false });
  return { width, viewHeight, scrollTop, scrollParent, rowH };
}

/**
 * まだレイアウトされていないとき用の仮の寸法。2 万枚を DOM に置く代わりに、この寸法で窓を切る。
 * @param {HTMLElement | null | undefined} el
 * @returns {{ width: number, viewHeight: number, scrollTop: number, scrollParent: Element | null, rowH: number }}
 */
export function fallbackVirtualLaneGeometry(el) {
  const rawW = el && (el.clientWidth || (el.parentElement && el.parentElement.clientWidth));
  const width = Math.max(VIRTUAL_FACE_CELL_W, Math.floor(Number(rawW) || 360));
  const scrollParent = (el && typeof el.closest === 'function' && el.closest('.nl-main')) || el || null;
  const rawH = scrollParent && /** @type {any} */ (scrollParent).clientHeight;
  const viewHeight = Math.max(VIRTUAL_FACE_ROW_H, Math.floor(Number(rawH) || 900));
  return { width, viewHeight, scrollTop: 0, scrollParent, rowH: VIRTUAL_FACE_ROW_H };
}

/**
 * 親が段の上にあるときの、段先頭からのスクロールオフセット。
 * @param {HTMLElement} el
 * @param {Element} scrollParent
 * @returns {number}
 */
export function laneScrollOffset(el, scrollParent) {
  if (!el || !scrollParent) return 0;
  if (scrollParent === el) return el.scrollTop || 0;
  const parentBox = typeof scrollParent.getBoundingClientRect === 'function'
    ? scrollParent.getBoundingClientRect()
    : { top: 0 };
  const elBox = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { top: 0 };
  return Math.max(0, parentBox.top - elBox.top);
}

/**
 * @param {HTMLElement} el
 * @param {number} padTop
 * @param {number} padBottom
 */
export function applyLaneWindowPadding(el, padTop, padBottom) {
  if (!el || !el.style) return;
  const nextTop = padTop ? `${padTop}px` : '';
  const nextBottom = padBottom ? `${padBottom}px` : '';
  // 段そのものがスクロールの窓(たぬ姉段の max-height)のときは padding を使わない。
  //   border-box の箱は padding を縮められないので、上下の余白が max-height(380px)を超えると箱ごと伸び、
  //   伸びた高さを「見える高さ」と測って窓を広げ、余白が減ると縮む、の往復になった
  //   (2026-12-13 実配信: 380→434→1032→1864px と伸び縮みし、60秒で約500枚の顔を捨てて作り直し=ちかちか・上下の揺れ)。
  //   窓のときは CSS 変数に渡し、段の ::before / ::after(並び順にも nth-child にも数えない)を余白にする。
  const inWindow = !!el.classList && el.classList.contains(LANE_SELF_WINDOW_CLASS);
  const padT = inWindow ? '' : nextTop;
  const padB = inWindow ? '' : nextBottom;
  if (el.style.paddingTop !== padT) el.style.paddingTop = padT;
  if (el.style.paddingBottom !== padB) el.style.paddingBottom = padB;
  setLaneVar(el, '--nl-vpad-top', inWindow ? nextTop : '');
  setLaneVar(el, '--nl-vpad-bottom', inWindow ? nextBottom : '');
}

/** 段が自分でスクロールする窓になっている印(CSS の max-height と同じ条件)。 */
export const LANE_SELF_WINDOW_CLASS = 'nl-story-userlane--windowed';

/** @param {HTMLElement} el @param {string} name @param {string} value */
function setLaneVar(el, name, value) {
  if (el.style.getPropertyValue(name) === value) return;
  if (value) el.style.setProperty(name, value);
  else el.style.removeProperty(name);
}

/**
 * @param {HTMLElement} el
 */
export function clearLaneWindowPadding(el) {
  applyLaneWindowPadding(el, 0, 0);
}

/**
 * 名簿の人数を段に書いておく（DOM の枚数は窓の分だけでも、届く人数はここを見る）。
 * @param {HTMLElement} el
 * @param {number} count
 */
export function markLaneItemCount(el, count) {
  if (!el || !el.setAttribute) return;
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const next = String(n);
  if (el.getAttribute && el.getAttribute('data-lane-count') === next) return;
  el.setAttribute('data-lane-count', next);
}

/** @param {HTMLElement} el */
export function clearLaneItemCount(el) {
  if (!el || !el.removeAttribute) return;
  try { el.removeAttribute('data-lane-count'); } catch { /* 属性は必須ではない */ }
}

/**
 * スクロールとサイズ変化だけで描き直す（MutationObserver は付けない）。
 * @param {Element | null} scrollParent
 * @param {HTMLElement} el
 * @param {() => void} onChange
 * @returns {() => void} unbind
 */
export function bindVirtualLaneListeners(scrollParent, el, onChange) {
  let raf = 0;
  const kick = () => {
    if (raf) return;
    raf = (el.ownerDocument && el.ownerDocument.defaultView && el.ownerDocument.defaultView.requestAnimationFrame)
      ? el.ownerDocument.defaultView.requestAnimationFrame(() => {
        raf = 0;
        onChange();
      })
      : 0;
    if (!raf) {
      onChange();
    }
  };
  const win = el.ownerDocument && el.ownerDocument.defaultView;
  const listenParent = scrollParent && !isPageRootScrollParent(scrollParent) ? scrollParent : null;
  if (listenParent && typeof listenParent.addEventListener === 'function') {
    listenParent.addEventListener('scroll', kick, { passive: true });
  }
  const onResize = () => {
    invalidateVirtualLaneGeometry(el);
    kick();
  };
  if (win) win.addEventListener('resize', onResize);
  /** @type {ResizeObserver | null} */
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    try {
      ro = new ResizeObserver(() => onResize());
      ro.observe(el);
      if (listenParent && listenParent !== el) ro.observe(/** @type {Element} */ (listenParent));
    } catch {
      ro = null;
    }
  }
  return () => {
    if (raf && win) win.cancelAnimationFrame(raf);
    raf = 0;
    if (listenParent && typeof listenParent.removeEventListener === 'function') {
      listenParent.removeEventListener('scroll', kick);
    }
    if (win) win.removeEventListener('resize', onResize);
    if (ro) {
      try { ro.disconnect(); } catch { /* 解除失敗は握る */ }
    }
  };
}
