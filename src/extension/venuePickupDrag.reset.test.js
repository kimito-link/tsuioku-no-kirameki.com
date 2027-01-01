// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_VENUE_PICKUP_SCALE } from '../lib/storageKeys.js';
import { attachVenuePickupDrag } from './venuePickupDrag.js';

afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

/** @param {HTMLElement} el @param {() => {x:number,y:number,width:number,height:number}} box */
const fakeBox = (el, box) => {
  el.getBoundingClientRect = () => { const b = box(); return /** @type {DOMRect} */ ({ ...b, left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }); };
};

describe('PICK UP のダブルクリック(映像が見つからず、大きくしている時)', () => {
  it('動かした位置から、上の真ん中へ戻る', async () => {
    const bag = { [KEY_VENUE_PICKUP_SCALE]: 1.5 };
    vi.stubGlobal('chrome', { runtime: { id: 'x' }, storage: { local: { get: async () => bag, set: async () => {} }, onChanged: { addListener() {} } } });
    const layout = document.createElement('div');
    const root = document.createElement('div');
    layout.append(root);
    document.body.append(layout);
    for (const [k, v] of [['clientWidth', 1000], ['clientHeight', 700]]) Object.defineProperty(document.documentElement, k, { value: v, configurable: true });
    fakeBox(layout, () => ({ x: 0, y: 0, width: 1000, height: 700 }));
    fakeBox(root, () => ({ x: parseFloat(root.style.left || '500') - 200, y: parseFloat(root.style.top || '20'), width: 400, height: 114 }));
    /** @type {ReturnType<typeof attachVenuePickupDrag>} */
    const drag = attachVenuePickupDrag(root, layout, () => drag.place(null), () => {});
    await new Promise((r) => setTimeout(r, 20));
    drag.place(null);
    root.style.left = '700px'; // つかんで動かしたあと
    root.style.top = '300px';
    root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(root.style.left).toBe('500px');
    expect(root.style.top).toBe('20px');
  });
});
