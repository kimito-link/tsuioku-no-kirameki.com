/**
 * 2026-07-17(marketing-export-tab-DESIGN.md・PR2): マーケ分析タブ(marketing-export.html?lv=<lid>)を
 *   開くか、既に同じ liveId で開いている処理中タブがあればそれをフォーカスする。
 *   live-view.html の chrome.tabs.create 前例(background.js非経由)に倣う。
 *   同一liveIdへの多重タブオープンを防ぐ単一インスタンス制御。
 *
 * popup-entry.js から切り出し(行数を増やさないため)。
 *
 * 2026-12-25: 「探す(tabs.query)→無ければ開く(tabs.create)」の間に await があるため、
 *   続けて押すと 2 回目も「タブなし」と見て 2 枚開いていた。同じ URL の処理が走っている間は
 *   2 回目以降は新しく探さず、1 回目の Promise を待つ(1 回目が開いた/前に出したタブがそのまま前に来る)。
 */
import { isMarketingExportTabFinished } from '../lib/marketingExportTabState.js';
import { createInFlightJoinByKey } from '../lib/inFlightJoinByKey.js';
import { matchedTabUrl } from '../lib/tabUrlMatch.js';

/** 開く途中の URL ごとに 1 本だけ走らせる */
const joinByUrl = createInFlightJoinByKey();

/**
 * @param {string} lv
 * @returns {Promise<{ ok: boolean }>} 開けたか・前に出せたか
 */
export function openOrFocusMarketingExportTab(lv) {
  let url = '';
  try {
    url = chrome.runtime.getURL(`marketing-export.html?lv=${encodeURIComponent(lv)}`);
  } catch {
    return Promise.resolve({ ok: false }); // 拡張の更新などで、つながりが切れている
  }
  return joinByUrl(url, () => openOrFocusOnce(lv, url));
}

/**
 * @param {string} lv
 * @param {string} url
 */
async function openOrFocusOnce(lv, url) {
  try {
    const existing = await chrome.tabs.query({
      url: chrome.runtime.getURL('marketing-export.html*')
    });
    const isThisLv = (/** @type {string} */ u) => {
      try {
        return new URL(u).searchParams.get('lv') === lv;
      } catch {
        return false;
      }
    };
    // 開いたばかりで読み込み中のタブは url が空で pendingUrl にだけ行き先がある(2026-12-27)
    let matchUrl = '';
    const match = (existing || []).find((t) => (matchUrl = matchedTabUrl(t, isThisLv)) !== '');
    if (match && match.id != null) {
      await chrome.tabs.update(match.id, isMarketingExportTabFinished(matchUrl) ? { url, active: true } : { active: true }); // v0.1.1858: 終わったタブは作り直す
      if (match.windowId != null) await chrome.windows.update(match.windowId, { focused: true });
      return { ok: true };
    }
    await chrome.tabs.create({ url });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
