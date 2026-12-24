/**
 * 会場の席の箱(.nlsb-seating)のうち、下が映像でない所だけ濃い面を敷く(判定は src/lib/venueSeatingBackdrop.js)。
 *   venueBar.js は行数の上限があるので、DOM を読む部分はここに置く。
 */
import { seatingBackdropPlan } from '../lib/venueSeatingBackdrop.js';

export const SEATING_BACKDROP_CSS = `
  .nlsb-seating.nlsb-seating--solid {
    isolation: isolate;
  }
  .nlsb-seating.nlsb-seating--solid::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: rgb(9 13 19 / 92%);
    pointer-events: none;
    clip-path: polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0,
      var(--nlsb-hole-l, 0px) var(--nlsb-hole-t, 0px), var(--nlsb-hole-r, 0px) var(--nlsb-hole-t, 0px),
      var(--nlsb-hole-r, 0px) var(--nlsb-hole-b, 0px), var(--nlsb-hole-l, 0px) var(--nlsb-hole-b, 0px), var(--nlsb-hole-l, 0px) var(--nlsb-hole-t, 0px));
  }`;

/**
 * 画面に見えている一番大きい映像。
 * @param {Element[]} [nodes] 候補(別窓は中央の埋め込み)。省略時はページの video 全部
 * @returns {Element | null}
 */
export function largestVisibleVideo(nodes) {
  const list = nodes || Array.from(document.querySelectorAll('video'));
  const area = (/** @type {Element} */ v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  return list.filter((v) => { const r = v.getBoundingClientRect(); return r.width > 0 && r.bottom > 0; }).sort((a, b) => area(b) - area(a))[0] || null;
}

/** 席の箱ごとに、見張っている映像と ResizeObserver(映像が後から伸びる・シアターモード等で大きさが変わったら測り直す)。 */
const watched = new WeakMap();

/**
 * 席の箱のうち映像に重なっていない所だけ濃い面を敷く(ページの文字が透けて残像に見えるのを防ぐ)。映像に重なる所は薄いまま。
 * @param {HTMLElement} seating
 * @param {boolean} active 会場が開いていて、放送ページの中に出ているとき
 */
export function syncSeatingBackdrop(seating, active) {
  let w = watched.get(seating);
  if (!active) {
    if (w) { w.ro.disconnect(); w.video = null; cancelAnimationFrame(w.frame); w.frame = 0; }
    return;
  }
  const videoEl = largestVisibleVideo();
  if (!w) {
    w = { video: /** @type {Element | null} */ (null), frame: 0, ro: new ResizeObserver(() => syncSeatingBackdropSoon(seating, true)) };
    watched.set(seating, w);
  }
  if (w.video !== videoEl) {
    w.ro.disconnect();
    w.ro.observe(seating);
    if (videoEl) w.ro.observe(videoEl);
    w.video = videoEl;
  }
  const { solid, hole } = seatingBackdropPlan(seating.getBoundingClientRect(), videoEl ? videoEl.getBoundingClientRect() : null);
  seating.classList.toggle('nlsb-seating--solid', solid);
  const px = { l: hole ? hole.left : 0, t: hole ? hole.top : 0, r: hole ? hole.right : 0, b: hole ? hole.bottom : 0 };
  for (const [k, v] of Object.entries(px)) {
    const next = `${v}px`;
    if (seating.style.getPropertyValue(`--nlsb-hole-${k}`) !== next) seating.style.setProperty(`--nlsb-hole-${k}`, next);
  }
}

/**
 * 次に描く直前に1回だけ合わせ直す。席を書いた直後にその場で測ると、会場全体の並べ直しを待つことになる(遅いPC)。
 * @param {HTMLElement} seating
 * @param {boolean} active
 */
export function syncSeatingBackdropSoon(seating, active) {
  const w = watched.get(seating);
  if (!w || !active) { syncSeatingBackdrop(seating, active); return; }
  if (w.frame) return;
  w.frame = requestAnimationFrame(() => { w.frame = 0; syncSeatingBackdrop(seating, true); });
}
