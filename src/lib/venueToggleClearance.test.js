/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyVenueToggleClearance,
  shouldClearVenueToggle,
  VENUE_TOGGLE_CLEARANCE_CSS,
  VENUE_TOGGLE_CLEARANCE_STYLE_ID,
} from './venueToggleClearance.js';

afterEach(() => {
  document.documentElement.removeAttribute('data-nlsb-platform');
  document.getElementById(VENUE_TOGGLE_CLEARANCE_STYLE_ID)?.remove();
  document.body.replaceChildren();
});

describe('venueToggleClearance', () => {
  it('Twitch と Kick だけ退避し、YouTube やニコ生では何もしない', () => {
    expect(shouldClearVenueToggle('twitch')).toBe(true);
    expect(shouldClearVenueToggle('kick')).toBe(true);
    expect(shouldClearVenueToggle('youtube')).toBe(false);
    expect(shouldClearVenueToggle('niconico')).toBe(false);
    expect(applyVenueToggleClearance(document, 'youtube')).toBe(false);
    expect(document.documentElement.hasAttribute('data-nlsb-platform')).toBe(false);
    expect(document.getElementById(VENUE_TOGGLE_CLEARANCE_STYLE_ID)).toBeNull();
  });

  it('Twitch では html に印を付け、右下 FAB を公式送信ボタンより上へ上げる CSS を1回だけ入れる', () => {
    expect(applyVenueToggleClearance(document, 'twitch')).toBe(true);
    expect(document.documentElement.getAttribute('data-nlsb-platform')).toBe('twitch');
    const style = document.getElementById(VENUE_TOGGLE_CLEARANCE_STYLE_ID);
    expect(style).toBeTruthy();
    expect(style && style.textContent).toContain('bottom: 132px');
    expect(VENUE_TOGGLE_CLEARANCE_CSS).toContain('html[data-nlsb-platform="twitch"] .nlsb-toggle');
    expect(VENUE_TOGGLE_CLEARANCE_CSS).toContain('html[data-nlsb-platform="kick"] .nlsb-toggle');
    const bottom = Number((VENUE_TOGGLE_CLEARANCE_CSS.match(/bottom:\s*(\d+)px/) || [])[1] || 0);
    expect(bottom).toBeGreaterThan(76);
    // 会場オープン中の非表示契約は上書きしない
    expect(VENUE_TOGGLE_CLEARANCE_CSS).not.toMatch(/display\s*:/);
    expect(applyVenueToggleClearance(document, 'twitch')).toBe(true);
    expect(document.querySelectorAll(`#${VENUE_TOGGLE_CLEARANCE_STYLE_ID}`).length).toBe(1);
  });

  it('会場を開いているときは、既存の html.nlsb-venue-open 規則でトグルが隠れたまま', () => {
    document.documentElement.classList.add('nlsb-venue-open');
    applyVenueToggleClearance(document, 'kick');
    const toggle = document.createElement('button');
    toggle.className = 'nlsb-toggle';
    toggle.textContent = '会場モード';
    const hide = document.createElement('style');
    hide.textContent = 'html.nlsb-venue-open .nlsb-toggle { display: none; }';
    document.head.appendChild(hide);
    document.body.appendChild(toggle);
    expect(getComputedStyle(toggle).display).toBe('none');
    document.documentElement.classList.remove('nlsb-venue-open');
    hide.remove();
  });
});
