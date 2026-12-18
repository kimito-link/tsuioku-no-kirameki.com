/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from 'vitest';
import { createVenueMaximizeControl } from '../lib/venueMaximize.js';
import { bindVenueMoveDrag, KEY_VENUE_MOVE_POS } from './venueMoveDrag.js';

afterEach(() => vi.unstubAllGlobals());

it('最大化で開き直したときも、通常表示に戻すまで保存位置を詰めたり上書きしたりしない', async () => {
  const saved = { dx: 0, dy: -90 };
  const set = vi.fn().mockResolvedValue(undefined);
  const get = async () => ({ [KEY_VENUE_MOVE_POS]: saved });
  vi.stubGlobal('chrome', { storage: { local: { get, set } } });
  const root = document.createElement('div');
  root.innerHTML = '<div class="nlsb-seating"><div class="nlsb-toprow"></div></div>';
  const seating = root.firstElementChild;
  const row = seating.firstElementChild;
  const control = createVenueMaximizeControl(root, { doc: document });
  control.setMaximized(true);
  seating.getBoundingClientRect = () => control.isMaximized()
    ? new DOMRect(12, 8, 600, window.innerHeight - 16)
    : new DOMRect(12, 200 + (parseFloat(seating.style.translate.split(' ')[1]) || 0), 600, 300);
  bindVenueMoveDrag(seating, control);
  await Promise.resolve();
  window.dispatchEvent(new Event('resize'));
  row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 50 }));
  row.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: 80 }));
  row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: 80 }));
  expect(set).not.toHaveBeenCalled();
  control.button.click();
  expect(seating.style.translate).toBe('0px -90px');
  expect(seating.getBoundingClientRect().top).toBe(110);
});
