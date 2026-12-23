/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { paintTopicsHost } from './atmosphereBalanceRender.js';

it('話題だけを描く。届いた文字はタグにならず、中身が同じなら描き直さない', () => {
  const host = document.createElement('div');
  const text = '<img src=x>すごい';
  const source = { rows: Array.from({ length: 6 }, (_, i) => ({ userId: `u${i}`, text, commentNo: i + 1, capturedAt: 1_700_000_000_000 + i })) };
  expect(paintTopicsHost(host, source)).toBe(true);
  expect(host.textContent).toContain('いまの話題');
  expect(host.textContent).toContain(text);
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('.nlsb-atm__thermo')).toBeNull();
  expect(paintTopicsHost(host, source)).toBe(false);
});
