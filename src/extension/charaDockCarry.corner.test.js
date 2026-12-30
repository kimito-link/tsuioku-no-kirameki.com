// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { createCharaDockCarry } from './charaDockCarry.js';

afterEach(() => vi.useRealTimers());

// 画面での重なりは tests/e2e/venue-move-anywhere.spec.js
test('ニコ生の3人の顔は、会場の箱が右上まで上がってきた間だけ箱に付く', () => {
  vi.useFakeTimers();
  document.elementsFromPoint = () => [];
  const [root, box] = [document.createElement('div'), document.createElement('div')];
  Object.defineProperties(root, { offsetWidth: { value: 212 }, offsetHeight: { value: 64 } });
  const carry = createCharaDockCarry(root, box, { corner: true });
  const releaseAt = (/** @type {number} */ top, right = innerWidth - 38) => {
    box.getBoundingClientRect = () => new DOMRect(38, top, right - 38, 330);
    carry.follow(null);
    vi.advanceTimersByTime(1);
    return root.dataset.over;
  };
  expect(releaseAt(200)).toBeUndefined();
  expect(releaseAt(10)).toBe('dock');
  expect(releaseAt(200)).toBeUndefined();
  expect(releaseAt(10, 300)).toBeUndefined(); // 右上まで届かない細い箱なら重ならない
});
