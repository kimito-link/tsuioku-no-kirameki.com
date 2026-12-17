/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { popStepPx, POP_HELPERS_CSS } from './wirePopHelpers.js';

describe('横の欄の補助ボタン', () => {
  it('ゆっくり上へ/下への1回分は見えている高さの半分(最小 40px)', () => {
    expect(popStepPx(/** @type {any} */ ({ clientHeight: 700 }))).toBe(350);
    expect(popStepPx(/** @type {any} */ ({ clientHeight: 20 }))).toBe(40);
  });
  it('大きさは中身にだけ zoom を掛け、スクロールする .nl-main には掛けない', () => {
    expect(POP_HELPERS_CSS).toMatch(/#nlPopupPrimary \{\s*zoom:/);
    expect(POP_HELPERS_CSS).not.toMatch(/\.nl-main\s*\{[^}]*zoom/);
  });
});
