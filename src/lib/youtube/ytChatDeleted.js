// ytChatDeleted.js — YouTube のチャットで消されたコメント(本人の取り消し・モデレーターの削除・投稿者の非表示)の扱い。
// @layer L0 — 純粋計算（渡された要素・行だけを読む）
//
// 消されたコメントは、チャット欄の行の要素に is-deleted が付き、本文(#message)は隠れて
//   #deleted-state に「[メッセージが削除されました]」などが出る(要素は残る)。
//   根拠: YouTube の CSS を写した xfgryujk/blivechat の yt-live-chat-text-message-renderer.css と、
//   steveseguin/social_stream の sources/youtube.js(is-deleted が付いたら消す)。
// 決まり(100年後も安心できるように、記録は消さない):
//   - 消された行は新しいコメントとして記録しない。
//   - もう記録した行は消さずに印(deletedAt = 消されたのを見た時刻)を付ける。本文などはそのまま残す。
//   - 印の付いた行は、数・ランキング・レポート・書き出しの読み出しから外す。
//     ただしスパチャ・ステッカーなど受け取ったお金のある行は、お金は受け取り済みなので残す。
//   - 印の無い古い行は今までどおり。

/**
 * チャット欄の行の要素が「消された」状態か。
 * @param {any} el
 * @returns {boolean}
 */
export function ytChatElementIsDeleted(el) {
  try {
    return Boolean(el && typeof el.hasAttribute === 'function' && el.hasAttribute('is-deleted'));
  } catch {
    return false;
  }
}

/**
 * 記録の行に「消された」印があるか。
 * @param {any} row
 * @returns {boolean}
 */
export function ytIsDeletedRow(row) {
  return Number(row?.deletedAt) > 0;
}

/**
 * 読み出しから印の付いた行を外す(お金のある行は残す)。外す行が無ければ同じ配列を返す。
 * @param {any[]} rows
 * @returns {any[]}
 */
export function ytRowsWithoutDeleted(rows) {
  if (!Array.isArray(rows)) return [];
  if (!rows.some((r) => ytIsDeletedRow(r) && !(Number(r?.amount) > 0))) return rows;
  return rows.filter((r) => !ytIsDeletedRow(r) || Number(r?.amount) > 0);
}

/**
 * 行に印を付けた写しを返す。もう印がある行は null(最初に見た時刻を残す)。
 * @param {any} row
 * @param {number} at
 * @returns {any | null}
 */
export function ytMarkRowDeleted(row, at) {
  if (!row || ytIsDeletedRow(row)) return null;
  const when = Number(at) > 0 ? Number(at) : 1;
  return { ...row, deletedAt: when };
}
