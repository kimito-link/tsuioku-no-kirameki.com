// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { createCharaDockCarry } from './charaDockCarry.js';

// ブラウザは、指定の値が前と変わらない限り前に立った側(箱の下)を覚えている。画面での動きは tests/e2e/instagram-post.spec.js
test('会場を離すたびに、顔の立つ側の指定が前と違う値になる', () => {
  const root = document.createElement('div');
  root.dataset.over = 'dock';
  document.body.append(root);
  Object.defineProperty(root, 'offsetParent', { value: document.body });
  root.animate = () => /** @type {any} */ ({ effect: { setKeyframes() {} }, cancel() {} });
  const carry = createCharaDockCarry(root, document.createElement('div'));
  /** 空は「CSS の指定のまま」 */
  const release = () => {
    carry.follow({ dx: 0, dy: 10 });
    expect(root.style.positionTryFallbacks).toBe('none');
    carry.follow(null);
    return root.style.positionTryFallbacks || '';
  };
  const seen = ['', release(), release(), release()];
  for (let i = 1; i < seen.length; i += 1) expect(seen[i]).not.toBe(seen[i - 1]);
  expect(seen).not.toContain('none');
});
