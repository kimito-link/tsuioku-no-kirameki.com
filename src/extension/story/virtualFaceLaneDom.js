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

/**
 * 幅と視野の高さが測れないときは fallbackVirtualLaneGeometry を使う（人数が多くても全員を DOM に置かない）。
 * @param {HTMLElement | null | undefined} el
 * @returns {{ width: number, viewHeight: number, scrollTop: number, scrollParent: Element | null, rowH: number } | null}
 */
export function measureVirtualLaneGeometry(el) {
  if (!el) return null;
  const width = Math.floor(el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0);
  if (width < VIRTUAL_FACE_CELL_W) return null;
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
          const g = Number.parseFloat(w.getComputedStyle(el).rowGap || w.getComputedStyle(el).gap || '');
          if (Number.isFinite(g) && g >= 0) gap = g;
        }
        rowH = h + gap;
      }
    }
  } catch { /* 測れなければ既定 */ }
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
  el.style.paddingTop = padTop ? `${padTop}px` : '';
  el.style.paddingBottom = padBottom ? `${padBottom}px` : '';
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
  el.setAttribute('data-lane-count', String(n));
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
  if (win) win.addEventListener('resize', kick);
  /** @type {ResizeObserver | null} */
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    try {
      ro = new ResizeObserver(() => kick());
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
    if (win) win.removeEventListener('resize', kick);
    if (ro) {
      try { ro.disconnect(); } catch { /* 解除失敗は握る */ }
    }
  };
}
