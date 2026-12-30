// venueEntryBoot.js — 視聴ページの入口が、会場の本体を待たずに「🏟 会場モード」を出す(ニコ生・ニコ動・他サービス共通)。
//   ボタンの正本は src/lib/venueToggleButton.js。出た時刻と会場が届いた時刻を yt_diag_venue_entry に残す(遅いと言われたとき、どちらが遅いか分かる)。
import { applyVenueToggleClearance } from '../lib/venueToggleClearance.js';
import { installVenuePopToggleMessage } from './venuePopToggleMessage.js';
import { platformOfHostname } from '../lib/platform/streamPlatform.js';
import { isVenueButtonVisible } from '../lib/storageKeys.js';
import { isExtensionContextAlive } from '../lib/reportSilentError.js';
import { isTypingInPage } from '../lib/orphanTabAutoReload.js';
import {
  VENUE_TOGGLE_ADOPTED_EVENT, earlyVenueToggle, explainEarlyVenueToggle, removeEarlyVenueToggle, resetEarlyVenueToggle, showEarlyVenueToggle, takeVenueToggle,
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
 * @typedef {{ here: () => boolean, open: () => boolean, takeOpened: () => boolean, empty: string }} VenueList
 *   here=一覧のページか / open=いま見ている1本を開く(無ければ false) / takeOpened=一覧で押して開いたページか(1回だけ true) / empty=開くものが無いときの文
 */

/**
 * @param {{ wanted: () => boolean, settingKey: string, ignoresSetting?: () => boolean, askEngine: () => void, list?: VenueList }} o
 *   wanted=このページで会場を出すか / settingKey=「ボタンを出す」設定の保存キー / ignoresSetting=その設定が効かないページか / askEngine=会場の本体を頼む / list=会場は無いが、いま見ている1本を開ける一覧のページ
 * @returns {() => void} ページの中で移ったときにも呼ぶ
 */
export function createVenueEntryBoot({ wanted, settingKey, ignoresSetting = () => false, askEngine, list }) {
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

  /** 会場がもう載っているページ: 一覧で出していたボタンを片づけ、一覧で押されていれば会場を開く */
  const handBack = (/** @type {HTMLElement} */ mounted, /** @type {boolean} */ openedFromList) => {
    const pressed = Boolean(earlyVenueToggle(document)) && takeVenueToggle(document).pressed;
    if ((pressed || openedFromList) && !document.documentElement.classList.contains('nlsb-venue-open')) mounted.click();
  };
  const press = () => {
    if (seen) seen.pressedMs = sinceMove();
    waitForEngine();
    if (!list?.here()) askEngine();
    else if (!list.open()) explainEarlyVenueToggle(document, list.empty);
  };

  const paint = () => {
    const onList = Boolean(list?.here());
    if (!(onList || wanted()) || (!allowed && !ignoresSetting())) {
      removeEarlyVenueToggle(document);
      clearTimeout(giveUp);
      seen = null;
      return;
    }
    if (!settled && !ignoresSetting()) return;
    applyVenueToggleClearance(document, platformOfHostname(location.hostname)?.id);
    if (onList) {
      // 一覧でだけ先に受ける。視聴ページで先に受けると、記録の本体が届く前の頼み(送信など)が「相手がいない」でなく空の返事になり、頼む側が待ち直さない
      installVenuePopToggleMessage();
      showEarlyVenueToggle(document, press, { besideVenue: true });
      return;
    }
    const openedFromList = Boolean(list?.takeOpened());
    // 会場の本体が、設定を読むより先に載ることもある
    const mounted = /** @type {HTMLElement | null} */ (document.querySelector('#nlsb-venue-root .nlsb-toggle'));
    if (mounted) {
      handBack(mounted, openedFromList);
      return;
    }
    if (!showEarlyVenueToggle(document, press)) return;
    seen = { shownMs: sinceMove() };
    waitForEngine();
    if (openedFromList) earlyVenueToggle(document)?.click();
  };

  const settle = () => { settled = true; paint(); };
  const timer = setTimeout(settle, SETTING_WAIT_MS);
  chrome.storage.local.get(settingKey).then((bag) => { allowed = isVenueButtonVisible(bag?.[settingKey]); }, () => {}).then(() => {
    clearTimeout(timer);
    settle();
  });
  paint();

  return () => {
    // 拡張が入れ替わる前から開いていたページ: 会場も横の欄も動かせない。視聴ページへ移ったところで読み込み直す(一覧で押した控えは残るので、そのまま会場が開く)
    if (wanted() && !isExtensionContextAlive() && !isTypingInPage(document)) {
      location.reload();
      return;
    }
    if (!earlyVenueToggle(document)) movedAt = performance.now();
    paint();
  };
}
