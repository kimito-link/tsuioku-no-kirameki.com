// venueButtonSetting.js — 設定「視聴ページに『会場モード』ボタンを出す」を、会場を作る前に読む(ニコ生・ほかのサービス共通)。
import { isVenueButtonVisible } from './storageKeys.js';

/**
 * 設定が読めるのを待つ上限。混んだ PC では保存の返事に 2〜17 秒かかり(2026-12-27 会社PC・YouTube で実測)、
 *   待ち続けると、押した会場がいつまでも開かない。
 */
export const VENUE_BUTTON_SETTING_WAIT_MS = 300;

/**
 * @param {() => Promise<unknown>} read 設定の値を読む
 * @param {() => void} onLateOff 待つのをやめたあとで「出さない」と分かった
 * @param {number} [waitMs]
 * @returns {Promise<boolean>} 会場のボタンを出してよいか。間に合わない・読めないときは出す(機能が黙って消えるのを避ける)
 */
export function readVenueButtonSetting(read, onLateOff, waitMs = VENUE_BUTTON_SETTING_WAIT_MS) {
  return new Promise((resolve) => {
    let waiting = true;
    const answer = (/** @type {boolean} */ allowed) => {
      if (waiting) {
        waiting = false;
        clearTimeout(timer);
        resolve(allowed);
      } else if (!allowed) onLateOff();
    };
    const timer = setTimeout(() => answer(true), waitMs);
    Promise.resolve().then(read).then((v) => answer(isVenueButtonVisible(v)), () => answer(true));
  });
}
