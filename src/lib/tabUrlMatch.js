/**
 * タブが「その行き先のタブか」を見分けるときの、共通の決まり(純関数)。
 *
 * 2026-12-27: chrome.tabs.create が返った直後のタブはまだ読み込み中で、url が空や about:blank、
 *   行き先は pendingUrl にだけある。url だけを見ていると、開いたばかりのタブを「無い」と見て
 *   もう一度押したときに 2 枚目を開いていた(マーケ分析タブ・会場の「元のタブへ」)。
 *   url と pendingUrl の両方を見る。
 *
 * @module tabUrlMatch
 */

/**
 * url → pendingUrl の順に試し、matches が通った方の URL を返す。どちらも通らなければ ''。
 * @param {{ url?: string, pendingUrl?: string } | null | undefined} tab
 * @param {(url: string) => boolean} matches
 * @returns {string}
 */
export function matchedTabUrl(tab, matches) {
  if (!tab) return '';
  for (const u of [tab.url, tab.pendingUrl]) {
    if (u && matches(u)) return u;
  }
  return '';
}
