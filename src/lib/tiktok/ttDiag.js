// ttDiag.js — TikTok の計器(yt_diag_tt_chat)のうち「配信ごと」の数を、配信が変わったときに0へ戻す(純関数)
// @layer L0 — 純粋計算
//
// 2026-12-05 の通し確認で、ページ内で配信を移ると前の配信の件数に足し続けていた(コメント・ギフトの数が今の配信と合わない)。
// ソケットの様子(wsOpens・frames・otherRoom*・reusedSocketMsgs)はページのソケットを配信をまたいで使い回すので、
// 移動の診断に使うため残す。

/** 配信ごとに数え直す数 */
export const TT_STREAM_DIAG_COUNTS = /** @type {const} */ ([
  'comments',
  'follows',
  'gifts',
  'giftCoin',
  'comboTimeouts',
  'unknownGiftNames',
  'items',
  'dropped',
  'boardRows',
  'ownSent',
  'ownAccepted',
  'ownAdded',
  'ownEchoed',
  'ownFromPage',
  'ownNoViewer',
]);
/** 配信ごとに数え直す内訳 */
export const TT_STREAM_DIAG_MAPS = /** @type {const} */ (['types', 'dropReasons', 'chatLikeSkipped']);

/**
 * 配信ごとの数を0に戻す(その場で書き換える)。
 * @param {Record<string, any>} diag
 */
export function resetStreamDiag(diag) {
  if (!diag || typeof diag !== 'object') return diag;
  for (const k of TT_STREAM_DIAG_COUNTS) diag[k] = 0;
  for (const k of TT_STREAM_DIAG_MAPS) diag[k] = {};
  return diag;
}
