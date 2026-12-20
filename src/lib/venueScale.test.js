/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  VENUE_SCALE_CSS,
  VENUE_SCALE_STEPS,
  createVenueScaleControl,
  stepVenueScaleIndex,
  venueScaleIndex
} from './venueScale.js';

describe('会場の大きさ', () => {
  it('段階は4つ。既定は普通で、端より先には進まない', () => {
    expect(VENUE_SCALE_STEPS.map((s) => s.zoom)).toEqual([0.85, 1, 1.2, 1.4]);
    expect(venueScaleIndex(undefined)).toBe(1);
    expect(venueScaleIndex('nope')).toBe(1);
    expect(stepVenueScaleIndex(3, 1)).toBe(3);
    expect(stepVenueScaleIndex(0, -1)).toBe(0);
    expect(VENUE_SCALE_CSS).toContain('zoom: var(--nlsb-venue-user-zoom, 1)');
    expect(VENUE_SCALE_CSS).toContain('width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)))');
  });

  it('ボタンは文字だけ。押すと段が進み、Ctrl+ホイールは端で止まる。Ctrl が無ければ動かない', () => {
    const seating = document.createElement('div');
    /** @type {string[]} */
    const saved = [];
    const ctl = createVenueScaleControl(seating, { doc: document, onChange: (id) => saved.push(id) });
    expect(ctl.button.textContent).toBe('大きさ 普通');
    expect(seating.style.getPropertyValue('--nlsb-venue-user-zoom')).toBe('1');
    ctl.button.click();
    expect(ctl.button.textContent).toBe('大きさ 大');
    expect(seating.style.getPropertyValue('--nlsb-venue-user-zoom')).toBe('1.2');
    expect(saved).toEqual(['l']);
    const wheel = (deltaY, ctrlKey) => {
      const ev = new WheelEvent('wheel', { deltaY, cancelable: true });
      if (ctrlKey) Object.defineProperty(ev, 'ctrlKey', { value: true });
      seating.dispatchEvent(ev);
    };
    wheel(-10, true);
    expect(ctl.button.textContent).toBe('大きさ 特大');
    wheel(-10, true);
    expect(ctl.button.textContent).toBe('大きさ 特大');
    wheel(10, false);
    expect(ctl.button.textContent).toBe('大きさ 特大');
    ctl.setId('s');
    expect(ctl.button.textContent).toBe('大きさ 特大');
  });

  it('Ctrl+ホイールの連打は1段だけ進み、少し待てば次の段へ進む', async () => {
    const seating = document.createElement('div');
    const ctl = createVenueScaleControl(seating, { doc: document });
    const wheel = (deltaY) => {
      const ev = new WheelEvent('wheel', { deltaY, cancelable: true });
      Object.defineProperty(ev, 'ctrlKey', { value: true });
      seating.dispatchEvent(ev);
    };
    wheel(-10);
    expect(ctl.button.textContent).toBe('大きさ 大');
    wheel(-10);
    expect(ctl.button.textContent).toBe('大きさ 大');
    await new Promise((r) => setTimeout(r, 200));
    wheel(-10);
    expect(ctl.button.textContent).toBe('大きさ 特大');
  });

  it('保存の読み戻しは、まだ触っていなければ大きさに反映する', () => {
    const seating = document.createElement('div');
    const ctl = createVenueScaleControl(seating, { doc: document });
    ctl.setId('s');
    expect(ctl.button.textContent).toBe('大きさ 小');
    expect(seating.style.getPropertyValue('--nlsb-venue-user-zoom')).toBe('0.85');
  });

  it('保存キーの文字列は storageKeys だけ。会場は CSS 変数を足す', () => {
    const src = readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
    const mount = readFileSync(path.resolve('src/extension/venueUserScale.js'), 'utf8');
    expect(mount).toContain('createVenueScaleControl');
    expect(src).toContain('mountVenueUserScale');
    expect(src).toContain('VENUE_SCALE_CSS');
    expect(mount).toContain('KEY_VENUE_USER_SCALE');
    expect(src).not.toContain('nls_venue_user_scale_v1');
    expect(mount).not.toContain('nls_venue_user_scale_v1');
    expect(src).toContain('VENUE_KEY_SCROLL_CSS + VENUE_SCALE_CSS + VENUE_FIT_CSS');
  });
});
