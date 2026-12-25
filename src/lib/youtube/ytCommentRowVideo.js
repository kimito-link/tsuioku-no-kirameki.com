/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube のコメントの行が、どの動画のものかを読むこと
 * 【この箱に入らないもの】storage / fetch / chrome.* / 見張り・タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】コメントの行→動画の番号はこのファイルだけ。画面を読む側も、ページのデータを写す側も同じ判断を使う
 */

/**
 * コメントの時刻のリンク(/watch?v=<動画>&lc=<コメント>)が指す動画。
 * @param {any} el コメントの行
 * @returns {string} リンクが無ければ ''
 */
export function ytCommentRowVideoId(el) {
  if (typeof el?.querySelectorAll !== 'function') return '';
  for (const a of el.querySelectorAll('a[href*="lc="]')) {
    const m = String(a.getAttribute('href') || '').match(/[?&]v=([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
  }
  return '';
}
