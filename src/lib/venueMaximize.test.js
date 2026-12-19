/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  VENUE_MAXIMIZE_CLASS,
  VENUE_MAXIMIZE_CSS,
  createVenueMaximizeControl,
  normalizeVenueMaximized,
  venueMaximizeButtonState
} from './venueMaximize.js';

describe('会場の最大化（高さ全部・リスナー最優先）', () => {
  it('保存値の正規化は true のみ最大化、未保存や不正値は通常高さ', () => {
    expect(normalizeVenueMaximized(true)).toBe(true);
    expect(normalizeVenueMaximized(false)).toBe(false);
    expect(normalizeVenueMaximized(undefined)).toBe(false);
    expect(normalizeVenueMaximized(null)).toBe(false);
    expect(normalizeVenueMaximized('true')).toBe(false);
    expect(normalizeVenueMaximized(1)).toBe(false);
  });

  it('ボタン文言と aria-pressed は最大化と元に戻すを正しく切り替える', () => {
    expect(venueMaximizeButtonState(false)).toEqual({
      label: '最大化',
      title: '会場を高さ全部に広げてリスナーを最優先表示する',
      ariaPressed: 'false'
    });
    expect(venueMaximizeButtonState(true)).toEqual({
      label: '元に戻す',
      title: '会場を元の高さに戻す',
      ariaPressed: 'true'
    });
  });

  it('クリックで最大化クラスを切り替え、保存読み戻しは利用者操作後には上書きしない', () => {
    const root = document.createElement('div');
    /** @type {boolean[]} */
    const saved = [];
    const ctl = createVenueMaximizeControl(root, {
      doc: document,
      onChange: (v) => saved.push(v)
    });

    expect(ctl.button.textContent).toBe('最大化');
    expect(ctl.button.getAttribute('aria-pressed')).toBe('false');
    expect(root.classList.contains(VENUE_MAXIMIZE_CLASS)).toBe(false);
    expect(ctl.isMaximized()).toBe(false);

    ctl.button.click();
    expect(ctl.button.textContent).toBe('元に戻す');
    expect(ctl.button.getAttribute('aria-pressed')).toBe('true');
    expect(root.classList.contains(VENUE_MAXIMIZE_CLASS)).toBe(true);
    expect(ctl.isMaximized()).toBe(true);
    expect(saved).toEqual([true]);

    // 利用者操作あとの遅延復元は無視される
    ctl.setMaximized(false);
    expect(ctl.isMaximized()).toBe(true);
    expect(root.classList.contains(VENUE_MAXIMIZE_CLASS)).toBe(true);

    // もう一度クリックで元に戻る
    ctl.button.click();
    expect(ctl.button.textContent).toBe('最大化');
    expect(ctl.button.getAttribute('aria-pressed')).toBe('false');
    expect(root.classList.contains(VENUE_MAXIMIZE_CLASS)).toBe(false);
    expect(saved).toEqual([true, false]);
  });

  it('未操作のときだけ保存値から最大化を復元できる', () => {
    const root = document.createElement('div');
    const ctl = createVenueMaximizeControl(root, { doc: document });
    ctl.setMaximized(true);
    expect(ctl.isMaximized()).toBe(true);
    expect(ctl.button.textContent).toBe('元に戻す');
    expect(root.classList.contains(VENUE_MAXIMIZE_CLASS)).toBe(true);
  });

  it('CSS は最大化時だけセーフエリア・装飾を畳み、会場を高さ全部に広げ、ドラッグ位置と倍率に破綻しない', () => {
    expect(VENUE_MAXIMIZE_CSS).toContain(`.nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-stage-layout`);
    expect(VENUE_MAXIMIZE_CSS).toContain('grid-template-rows: 0 minmax(0, 1fr);');
    expect(VENUE_MAXIMIZE_CSS).toContain(`.nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-safe-area`);
    expect(VENUE_MAXIMIZE_CSS).toContain(`.nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-residents`);
    expect(VENUE_MAXIMIZE_CSS).toContain(`.nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-charframe`);
    expect(VENUE_MAXIMIZE_CSS).toContain('align-self: stretch;');
    expect(VENUE_MAXIMIZE_CSS).toContain('translate: none !important;');
    expect(VENUE_MAXIMIZE_CSS).toContain(`.nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header .nlsb-note`);
  });

  it('保存キーの正本は storageKeys のみ。venueBar が共通1本で配線し、既存 CSS の並びも壊さない', () => {
    const venueBar = readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
    const mount = readFileSync(path.resolve('src/extension/venueMaximize.js'), 'utf8');
    expect(mount).toContain('createVenueMaximizeControl');
    expect(mount).toContain('KEY_VENUE_MAXIMIZED');
    expect(venueBar).toContain('mountVenueMaximize');
    expect(venueBar).toContain('VENUE_MAXIMIZE_CSS');
    expect(venueBar).toContain('VENUE_KEY_SCROLL_CSS + VENUE_SCALE_CSS + VENUE_FIT_CSS + VENUE_MAXIMIZE_CSS');
    expect(venueBar).not.toContain('nls_venue_maximized_v1');
    expect(mount).not.toContain('nls_venue_maximized_v1');
  });
});
