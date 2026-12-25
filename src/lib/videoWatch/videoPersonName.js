/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画・録画にコメントした人の、画面に出す名前を決めること(全サービス)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 本人のページの住所(videoPersonPage.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】名前の先頭の @ を外すのはこのファイルだけ。ページの行を読む側と、人の一覧(viewerBehavior.js)が呼ぶ
 *
 * 2026-12-25: 読む場所ごとに外していたので、開いた直後の席だけ「@名前」、続きを読むと「名前」に変わっていた。
 */

/**
 * @param {unknown} raw ページに出ている名前。「@ハンドル」のこともある
 * @param {unknown} [handle] 名前が空のときに代わりに使うハンドル
 * @returns {string} どちらも無ければ ''
 */
export function videoPersonName(raw, handle = '') {
  const clean = (/** @type {unknown} */ v) => {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim();
    return t.replace(/^@/, '').trim() || t;
  };
  return clean(raw) || clean(handle);
}
