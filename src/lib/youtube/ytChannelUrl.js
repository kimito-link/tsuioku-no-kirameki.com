/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube の人の番号(UC…)・@ハンドルから、チャンネルのページの住所を作ること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】YouTube のチャンネルの住所はこのファイルだけで作る(scripts/lib/single-source-rules.mjs の yt-channel-url)
 *
 * 画面ごとに書いていたころは、通すハンドルの文字がばらばらで、日本語のハンドルの人だけ飛べない画面が残っていた。
 */

/**
 * @param {unknown} idOrHandle UC… / @ハンドル / handle:@ハンドル
 * @returns {string} 作れなければ ''
 */
export function buildYtChannelUrl(idOrHandle) {
  const id = String(idOrHandle || '').trim().replace(/^handle:(?=@)/, '');
  if (/^UC[A-Za-z0-9_-]{16,32}$/.test(id)) return `https://www.youtube.com/channel/${id}`;
  if (!id.startsWith('@')) return '';
  let handle = id.slice(1);
  try { handle = decodeURIComponent(handle); } catch { /* ページのリンクから読んだ形でなければそのまま */ }
  return /^[\p{L}\p{M}\p{N}._·-]{1,100}$/u.test(handle) ? `https://www.youtube.com/@${encodeURIComponent(handle)}` : '';
}
