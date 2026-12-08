// videoComeviewRoute.js — 動画・録画の横の欄から、その動画に固定したコメビュを開く経路。
// @layer L0 — URL 文字列の組み立てだけ（DOM / chrome.* なし）

/**
 * 横の欄が動画・録画を表示中なら、その動画の保存キーを明示したコメビュへ送る。
 * ライブは従来どおり、最後に見た配信へ追従するニコ生版コメビュを使う。
 * @param {{ key?: unknown } | null | undefined} identity
 * @returns {string}
 */
export function comeviewPathForPanelIdentity(identity) {
  const key = String(identity?.key || '').trim();
  return key ? `yt-comeview.html?video=${encodeURIComponent(key)}` : 'comeview.html';
}

/**
 * yt-comeview の起動 URL から、明示された動画・録画の保存キーを読む。
 * @param {unknown} search
 * @returns {string}
 */
export function explicitVideoKeyFromComeviewSearch(search) {
  try {
    return String(new URLSearchParams(String(search || '')).get('video') || '').trim();
  } catch {
    return '';
  }
}
