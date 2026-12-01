/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyVenueToggleClearance,
  collectAdjacentUpperRects,
  measureVenueToggleBottomPx,
  pickChatInputContainer,
  shouldClearVenueToggle,
  venueToggleBottomFromRects,
  VENUE_TOGGLE_CLEARANCE_CSS,
  VENUE_TOGGLE_CLEARANCE_CSS_VAR,
  VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX,
  VENUE_TOGGLE_CLEARANCE_STYLE_ID,
} from './venueToggleClearance.js';

afterEach(() => {
  document.documentElement.removeAttribute('data-nlsb-platform');
  document.documentElement.style.removeProperty(VENUE_TOGGLE_CLEARANCE_CSS_VAR);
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
    expect(style && style.textContent).toContain(VENUE_TOGGLE_CLEARANCE_CSS_VAR);
    expect(style && style.textContent).toContain(`${VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX}px`);
    expect(VENUE_TOGGLE_CLEARANCE_CSS).toContain('html[data-nlsb-platform="twitch"] .nlsb-toggle');
    expect(VENUE_TOGGLE_CLEARANCE_CSS).toContain('html[data-nlsb-platform="kick"] .nlsb-toggle');
    expect(VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX).toBeGreaterThan(76);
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

describe('venueToggleBottomFromRects', () => {
  it('測れなければ従来の 132px のまま', () => {
    expect(venueToggleBottomFromRects(960, [])).toBe(132);
    expect(venueToggleBottomFromRects(960, [null, { top: 0 }])).toBe(132);
    expect(venueToggleBottomFromRects(0, [{ top: 800 }])).toBe(132);
  });

  it('入力欄の上端より上へ上げ、スタンプ案内で入力が下に押し下げられても被らない', () => {
    // バナー無し相当: 入力 top=815 / vh=960 → 960-815+8=153
    expect(venueToggleBottomFromRects(960, [{ top: 815, height: 41 }])).toBe(153);
    // スタンプ案内あり: 入力が下へ（top=860）→ より大きく上げる
    expect(venueToggleBottomFromRects(960, [{ top: 860, height: 41 }, { top: 800, height: 56 }])).toBe(168);
    // 下限は 132
    expect(venueToggleBottomFromRects(960, [{ top: 900, height: 10 }])).toBeGreaterThanOrEqual(132);
  });
});

describe('applyVenueToggleClearance の実測', () => {
  function stubRect(el, rect) {
    el.getBoundingClientRect = () => rect;
  }

  it('Twitch の入力欄コンテナと送信ボタンを測って CSS 変数を書く', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 960 });
    const banner = document.createElement('div');
    banner.setAttribute('data-test', 'stamp-banner');
    const input = document.createElement('div');
    input.setAttribute('data-a-target', 'chat-input');
    const send = document.createElement('button');
    send.setAttribute('data-a-target', 'chat-send-button');
    const composer = document.createElement('div');
    composer.append(banner, input, send);
    document.body.append(composer);
    stubRect(banner, { top: 760, left: 1119, right: 1420, bottom: 812, width: 301, height: 52 });
    stubRect(input, { top: 815, left: 1119, right: 1368, bottom: 856, width: 249, height: 41 });
    stubRect(send, { top: 864, left: 1349, right: 1433, bottom: 896, width: 84, height: 32 });
    stubRect(composer, { top: 760, left: 1119, right: 1433, bottom: 920, width: 314, height: 160 });
    expect(pickChatInputContainer(input, 960)).toBe(composer);
    expect(applyVenueToggleClearance(document, 'twitch')).toBe(true);
    expect(measureVenueToggleBottomPx(document, 'twitch')).toBe(208);
    expect(document.documentElement.style.getPropertyValue(VENUE_TOGGLE_CLEARANCE_CSS_VAR)).toBe('208px');
  });

  it('Kick の入力欄でも同じように上げる', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    const input = document.createElement('div');
    input.setAttribute('data-testid', 'chat-input');
    document.body.append(input);
    stubRect(input, { top: 780, left: 1000, right: 1300, bottom: 820, width: 300, height: 40 });
    expect(applyVenueToggleClearance(document, 'kick')).toBe(true);
    // 900-780+8=128 は下限 132 を下回るので、送信ボタン用の下限を維持する
    expect(measureVenueToggleBottomPx(document, 'kick')).toBe(132);
    expect(document.documentElement.style.getPropertyValue(VENUE_TOGGLE_CLEARANCE_CSS_VAR)).toBe('132px');
  });
});

  it('入力の直前のスタンプ案内の上端まで上げる', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 960 });
    const column = document.createElement('div');
    const banner = document.createElement('div');
    banner.setAttribute('data-a-target', 'chat-input-tray');
    const input = document.createElement('div');
    input.setAttribute('data-a-target', 'chat-input');
    column.append(banner, input);
    document.body.append(column);
    const stub = (el, rect) => { el.getBoundingClientRect = () => rect; };
    stub(column, { top: 700, left: 1119, right: 1433, bottom: 930, width: 314, height: 400 });
    stub(banner, { top: 760, left: 1119, right: 1420, bottom: 812, width: 301, height: 52 });
    stub(input, { top: 815, left: 1119, right: 1368, bottom: 856, width: 249, height: 41 });
    // 列が高すぎて親コンテナには上がらない。直前の案内は収集する。
    expect(pickChatInputContainer(input, 960)).toBe(input);
    expect(collectAdjacentUpperRects(input, 960).some((r) => r.top === 760)).toBe(true);
    expect(applyVenueToggleClearance(document, 'twitch')).toBe(true);
    expect(measureVenueToggleBottomPx(document, 'twitch')).toBe(208);
    expect(document.documentElement.style.getPropertyValue(VENUE_TOGGLE_CLEARANCE_CSS_VAR)).toBe('208px');
  });
