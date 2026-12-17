/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { nextPopScrollTopForKey, popKeyScrollAllowedTarget } from './wirePopKeyboardScroll.js';

describe('横の欄のキーボードスクロール', () => {
  const m = { scrollTop: 500, scrollHeight: 3000, clientHeight: 700 };
  it('PageDown / PageUp は見えている高さの 9 割ずつ', () => {
    expect(nextPopScrollTopForKey('PageDown', m)).toBe(1130);
    expect(nextPopScrollTopForKey('PageUp', m)).toBe(0);
  });
  it('Home は先頭、End は末尾、上下の矢印は 40px', () => {
    expect(nextPopScrollTopForKey('Home', m)).toBe(0);
    expect(nextPopScrollTopForKey('End', m)).toBe(2300);
    expect(nextPopScrollTopForKey('ArrowDown', m)).toBe(540);
    expect(nextPopScrollTopForKey('ArrowUp', m)).toBe(460);
  });
  it('端を越えない・扱わないキーは null', () => {
    expect(nextPopScrollTopForKey('PageDown', { scrollTop: 2200, scrollHeight: 3000, clientHeight: 700 })).toBe(2300);
    expect(nextPopScrollTopForKey('a', m)).toBeNull();
  });
  it('入力欄の上では横取りしない', () => {
    document.body.innerHTML = '<textarea id="t"></textarea><div id="d"></div>';
    expect(popKeyScrollAllowedTarget(document.getElementById('t'))).toBe(false);
    expect(popKeyScrollAllowedTarget(document.getElementById('d'))).toBe(true);
    expect(popKeyScrollAllowedTarget(document.body)).toBe(true);
  });
});
