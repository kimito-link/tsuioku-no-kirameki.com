// venueEntryBoot.js — 視聴ページの入口が、会場の本体を待たずに「🏟 会場モード」を出す(ニコ生・ニコ動・他サービス共通)。
//   ボタンの正本は src/lib/venueToggleButton.js。出た時刻と会場が届いた時刻を yt_diag_venue_entry に残す(遅いと言われたとき、どちらが遅いか分かる)。
import { applyVenueToggleClearance } from '../lib/venueToggleClearance.js';
import { platformOfHostname } from '../lib/platform/streamPlatform.js';
import { isVenueButtonVisible } from '../lib/storageKeys.js';
import {
  VENUE_TOGGLE_ADOPTED_EVENT, earlyVenueToggle, removeEarlyVenueToggle, resetEarlyVenueToggle, showEarlyVenueToggle,
} from '../lib/venueToggleButton.js';

export const VENUE_ENTRY_DIAG_KEY = 'yt_diag_venue_entry';
const DIAG_MAX = 40;
/** 設定が読めるのを待つ上限。保存が混んで読めないときは出す(出さない設定と分かったら消す) */
const SETTING_WAIT_MS = 300;
const GIVE_UP_MS = 20_000;

/** @param {Record<string, unknown>} row */
async function saveDiag(row) {
  try {
    const old = (await chrome.storage.local.get(VENUE_ENTRY_DIAG_KEY))[VENUE_ENTRY_DIAG_KEY];
    await chrome.storage.local.set({ [VENUE_ENTRY_DIAG_KEY]: [...(Array.isArray(old) ? old : []), row].slice(-DIAG_MAX) });
  } catch { /* 計器の失敗でページを止めない */ }
}

/**
 * @param {{ wanted: () => boolean, settingKey: string, ignoresSetting?: () => boolean, askEngine: () => void }} o
 *   wanted=このページで会場を出すか / settingKey=「ボタンを出す」設定の保存キー / ignoresSetting=その設定が効かないページか / askEngine=会場の本体を頼む
 * @returns {() => void} ページの中で移ったときにも呼ぶ
 */
export function createVenueEntryBoot({ wanted, settingKey, ignoresSetting = () => false, askEngine }) {
  let allowed = true;
  let settled = false;
  let movedAt = 0;
  /** @type {{ shownMs: number, pressedMs?: number } | null} */
  let seen = null;
  let giveUp = 0;

  const sinceMove = () => Math.round(performance.now() - movedAt);
  const finish = (/** @type {number | null} */ readyMs) => {
    clearTimeout(giveUp);
    if (!seen) return;
    void saveDiag({ at: Date.now(), site: location.hostname, ...seen, readyMs, hidden: document.hidden });
    seen = null;
  };
  document.addEventListener(VENUE_TOGGLE_ADOPTED_EVENT, () => finish(sinceMove()));
  const waitForEngine = () => {
    clearTimeout(giveUp);
    giveUp = window.setTimeout(() => {
      if (!earlyVenueToggle(document)) return;
      resetEarlyVenueToggle(document);
      finish(null);
    }, GIVE_UP_MS);
  };

  const paint = () => {
    if (!wanted() || (!allowed && !ignoresSetting())) {
      removeEarlyVenueToggle(document);
      clearTimeout(giveUp);
      seen = null;
      return;
    }
    if (!settled && !ignoresSetting()) return;
    applyVenueToggleClearance(document, platformOfHostname(location.hostname)?.id);
    const shown = showEarlyVenueToggle(document, () => {
      if (seen) seen.pressedMs = sinceMove();
      waitForEngine();
      askEngine();
    });
    if (!shown) return;
    seen = { shownMs: sinceMove() };
    waitForEngine();
  };

  const settle = () => { settled = true; paint(); };
  const timer = setTimeout(settle, SETTING_WAIT_MS);
  chrome.storage.local.get(settingKey).then((bag) => { allowed = isVenueButtonVisible(bag?.[settingKey]); }, () => {}).then(() => {
    clearTimeout(timer);
    settle();
  });
  paint();

  return () => {
    if (!earlyVenueToggle(document)) movedAt = performance.now();
    paint();
  };
}
