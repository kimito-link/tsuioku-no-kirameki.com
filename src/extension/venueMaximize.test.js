/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from 'vitest';
import { createVenueMaximizeControl } from '../lib/venueMaximize.js';
import { bindVenueMoveDrag, KEY_VENUE_MOVE_POS } from './venueMoveDrag.js';

afterEach(() => vi.unstubAllGlobals());

it('最大化で開き直したときも、つかむまで保存位置を詰めたり上書きしたりしない。戻すと保存位置に出る', async () => {
  const saved = { dx: 0, dy: -90 };
  const set = vi.fn().mockResolvedValue(undefined);
  const get = async () => ({ [KEY_VENUE_MOVE_POS]: saved });
  vi.stubGlobal('chrome', { storage: { local: { get, set } } });
  const root = document.createElement('div');
  root.innerHTML = '<div class="nlsb-seating"><div class="nlsb-bar"></div></div>';
  const seating = root.firstElementChild;
  const control = createVenueMaximizeControl(root, { doc: document });
  control.setMaximized(true);
  seating.getBoundingClientRect = () => control.isMaximized()
    ? new DOMRect(12, 8, 600, window.innerHeight - 16)
    : new DOMRect(12, 200 + (parseFloat(seating.style.translate.split(' ')[1]) || 0), 600, 300);
  bindVenueMoveDrag(seating, control);
  await Promise.resolve();
  window.dispatchEvent(new Event('resize'));
  expect(set).not.toHaveBeenCalled();
  control.button.click();
  expect(seating.style.translate).toBe('0px -90px');
  expect(seating.getBoundingClientRect().top).toBe(110);
});

it('最大化したままでも、つかんで動かすと元の高さに戻って、つかんだ点についてくる', async () => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: vi.fn().mockResolvedValue(undefined) } } });
  const root = document.createElement('div');
  root.innerHTML = '<div class="nlsb-seating"><div class="nlsb-bar"></div></div>';
  const seating = root.firstElementChild;
  const bar = seating.firstElementChild;
  const control = createVenueMaximizeControl(root, { doc: document });
  control.setMaximized(true);
  // happy-dom には animate が無い。運んでいる間の位置は、アニメーションの値が style より優先される
  let carried = '';
  seating.animate = () => ({ effect: { setKeyframes: ([at]) => { carried = at.translate; } }, cancel: () => { carried = ''; } });
  const top = () => (control.isMaximized() ? 8 : 400 + (parseFloat((carried || seating.style.translate).split(' ')[1]) || 0));
  seating.getBoundingClientRect = () => new DOMRect(12, top(), 600, 300);
  bar.getBoundingClientRect = () => new DOMRect(12, top(), 600, 30);
  bindVenueMoveDrag(seating, control);
  await Promise.resolve();
  bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 20 }));
  bar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 100, clientY: 120 }));
  expect(control.isMaximized()).toBe(false);
  expect(bar.getBoundingClientRect().top + 15).toBe(120);
  // 離しても、離した所に残る
  bar.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 100, clientY: 120 }));
  expect(carried).toBe('');
  expect(bar.getBoundingClientRect().top + 15).toBe(120);
});
