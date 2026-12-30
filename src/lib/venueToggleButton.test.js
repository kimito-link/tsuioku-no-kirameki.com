// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VENUE_TOGGLE_LABEL, VENUE_TOGGLE_OPENING_LABEL, earlyVenueToggle, removeEarlyVenueToggle, resetEarlyVenueToggle, showEarlyVenueToggle, takeVenueToggle,
} from './venueToggleButton.js';
import { KEY_VENUE_BUTTON_VISIBLE, YT_MERGED_KEY_PREFIX } from './storageKeys.js';
import { ytMergedStorageKey } from './youtube/ytMergedIsolation.js';
import { showsVenueButton } from './youtube/ytVenueBoot.js';

const toggles = () => document.querySelectorAll('.nlsb-toggle');

describe('会場モードのボタンを先に出す', () => {
  beforeEach(() => { document.documentElement.innerHTML = '<head></head><body></body>'; removeEarlyVenueToggle(document); });

  it('会場が届いたら同じボタンを引き取り、2つ並ばない', () => {
    showEarlyVenueToggle(document, () => {});
    showEarlyVenueToggle(document, () => {});
    expect(toggles()).toHaveLength(1);
    const early = earlyVenueToggle(document);
    const { toggle, pressed } = takeVenueToggle(document);
    expect(toggle).toBe(early);
    expect(pressed).toBe(false);
    expect(toggles()).toHaveLength(0);
  });

  it('届く前に押したことを会場へ渡し、文字は元に戻す', () => {
    const ask = vi.fn();
    showEarlyVenueToggle(document, ask);
    earlyVenueToggle(document)?.click();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(earlyVenueToggle(document)?.textContent).toBe(VENUE_TOGGLE_OPENING_LABEL);
    const { toggle, pressed } = takeVenueToggle(document);
    expect(pressed).toBe(true);
    expect(toggle.textContent).toBe(VENUE_TOGGLE_LABEL);
    // 引き取ったあとの押下は会場だけが受ける
    document.body.append(toggle);
    toggle.click();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  describe('マウスを押している間に会場が引き取ったとき', () => {
    const down = (/** @type {string} */ pointerType) => earlyVenueToggle(document)?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));
    const up = (/** @type {Element} */ at) => at.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    const adopt = (/** @type {string} */ pointerType) => {
      showEarlyVenueToggle(document, () => {});
      down(pointerType);
      const { toggle } = takeVenueToggle(document);
      const open = vi.fn();
      toggle.addEventListener('click', open);
      document.body.append(toggle);
      return { toggle, open };
    };
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('ボタンの上で離したら1回だけ押したことにする', () => {
      const { toggle, open } = adopt('mouse');
      up(toggle);
      vi.runAllTimers();
      up(toggle);
      vi.runAllTimers();
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('ブラウザが押した合図を出したら、重ねて押さない', () => {
      const { toggle, open } = adopt('mouse');
      up(toggle);
      toggle.click();
      vi.runAllTimers();
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('ボタンの外で離したとき・指のときは押さない', () => {
      const outside = adopt('mouse');
      up(document.body);
      vi.runAllTimers();
      expect(outside.open).not.toHaveBeenCalled();
      outside.toggle.remove();
      const touch = adopt('touch');
      up(touch.toggle);
      vi.runAllTimers();
      expect(touch.open).not.toHaveBeenCalled();
    });
  });

  it('届かないまま時間が過ぎたら、押す前に戻る', () => {
    showEarlyVenueToggle(document, () => {});
    earlyVenueToggle(document)?.click();
    resetEarlyVenueToggle(document);
    expect(earlyVenueToggle(document)?.textContent).toBe(VENUE_TOGGLE_LABEL);
    expect(takeVenueToggle(document).pressed).toBe(false);
  });

  it('設定の保存キーは、横の欄が書くキーと同じ', () => {
    expect(YT_MERGED_KEY_PREFIX + KEY_VENUE_BUTTON_VISIBLE).toBe(ytMergedStorageKey(KEY_VENUE_BUTTON_VISIBLE));
  });

  it.each([
    ['https://www.twitch.tv/maimaittv', true],
    ['https://www.twitch.tv/maimaittv/about', false],
    ['https://twitcasting.tv/testchan', true],
    ['https://twitcasting.tv/', false],
    ['https://www.youtube.com/watch?v=jfKfPfyJRdk', true],
    ['https://www.youtube.com/live/jfKfPfyJRdk', true],
    ['https://www.youtube.com/@ANNnewsCH/live', true],
    ['https://www.youtube.com/channel/UCGCZAYq5Xxojl_tSXcVJhiQ/live', true],
    ['https://www.youtube.com/c/ANNnewsCH/live', true],
    ['https://www.youtube.com/user/ANNnewsCH/live', true],
    ['https://www.youtube.com/@ANNnewsCH', false],
    ['https://www.youtube.com/watch', false],
    ['https://www.instagram.com/p/DAbcdefghij/', true],
    ['https://mixch.tv/m/HNnBL3fV', true],
    ['https://mixch.tv/m/', false],
    ['', false],
  ])('%s → %s', (url, want) => expect(showsVenueButton(url)).toBe(want));
});
