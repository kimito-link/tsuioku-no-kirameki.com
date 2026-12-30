// venueWindowRemember.js — 別ウィンドウの会場が、置かれた場所と大きさを覚える配線。判定は lib の venueWindowGeometry.js。
import { KEY_VENUE_WINDOW_GEOMETRY, readVenueWindowGeometry, VENUE_WINDOW_SHAPE } from '../lib/venueWindowGeometry.js';

/**
 * @param {string} [storageKey]
 * @param {{ minWidth: number, minHeight: number }} [shape]
 */
export function rememberVenueWindowGeometry(storageKey = KEY_VENUE_WINDOW_GEOMETRY, shape = VENUE_WINDOW_SHAPE) {
  const storage = globalThis.chrome?.storage?.local;
  if (!storage) return;
  let last = '';
  /** 覚えた大きさ。表示倍率150%の画面では開くたびに1px違って読めるので、1pxの差は同じとみなす(開くたびに大きくならない)。 @type {{ width: number, height: number } | undefined} */
  let size;
  storage.get(storageKey).then((bag) => { size = /** @type {typeof size} */ (bag[storageKey]); }).catch(() => {});
  const save = () => {
    const g = readVenueWindowGeometry(window, shape);
    if (!g) return;
    if (size && Math.abs(g.width - size.width) <= 1 && Math.abs(g.height - size.height) <= 1) Object.assign(g, { width: size.width, height: size.height });
    size = g;
    const key = JSON.stringify(g);
    if (key === last) return;
    last = key;
    try { storage.set({ [storageKey]: g }).catch(() => {}); } catch { /* 覚えられなくても次は既定の大きさで開く */ }
  };
  window.addEventListener('resize', save);
  window.addEventListener('pagehide', save);
  // 窓を動かしただけでは知らせが来ないので、2秒おきに見て変わったときだけ書く
  setInterval(save, 2000);
}
