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
  const save = () => {
    const g = readVenueWindowGeometry(window, shape);
    const key = JSON.stringify(g);
    if (!g || key === last) return;
    last = key;
    try { storage.set({ [storageKey]: g }).catch(() => {}); } catch { /* 覚えられなくても次は既定の大きさで開く */ }
  };
  window.addEventListener('resize', save);
  window.addEventListener('pagehide', save);
  // 窓を動かしただけでは知らせが来ないので、2秒おきに見て変わったときだけ書く
  setInterval(save, 2000);
}
